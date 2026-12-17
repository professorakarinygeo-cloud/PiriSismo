/*
  PiriSismo-C3 — pareamento BLE seguro + envio Wi-Fi autônomo.
  Arduino IDE: ESP32C3 Dev Module, Arduino-ESP32 3.x, NimBLE-Arduino 2.x,
  ArduinoJson 7.x e U8g2. OLED SSD1306 72x40: SDA=5, SCL=6.
  Use um circuito de entrada piezo protegido; o GPIO0 não tolera sobretensão.
  Não coloque a senha do Wi-Fi ou da conta neste arquivo.
*/
#include <Arduino.h>
#include <NimBLEDevice.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <U8g2lib.h>
#include <Wire.h>
#include <esp_random.h>
#include <atomic>
#include <time.h>
#include "PiriRoots.h"

static const char* SERVICE_UUID="a1f38e01-6b52-4b14-a837-5e9296d87001";
static const char* ADC_UUID="a1f38e02-6b52-4b14-a837-5e9296d87001";
static const char* CONFIG_UUID="a1f38e03-6b52-4b14-a837-5e9296d87001";
static const char* STATUS_UUID="a1f38e04-6b52-4b14-a837-5e9296d87001";
static const char* API="https://piri-sismo.onrender.com";
static constexpr int PIEZO=0;
static constexpr size_t MAX_CONFIG=512;
static constexpr uint32_t PAIR_WINDOW=300000;
U8G2_SSD1306_72X40_ER_F_HW_I2C oled(U8G2_R0,U8X8_PIN_NONE);
NimBLECharacteristic *reading,*pairStatus;
NimBLEServer* bleServer;
std::atomic<bool> configured(false),restartRequested(false);
std::atomic<uint32_t> restartAt(0),pin(0);
std::atomic<uint16_t> latestAdc(0);
std::atomic<int> netState(0); // 0=sem Wi-Fi, 1=conectando, 2=hora/TLS, 3=online, 4=erro, 5=chave rejeitada
String stationId,stationToken,ssid,wifiPassword;
uint32_t pairingStarted=0;
std::string payload;
uint16_t sender=0xffff;
bool receiving=false;

bool hexToken(const String& s){
  if(s.length()!=48)return false;
  for(size_t i=0;i<s.length();i++)if(!((s[i]>='0'&&s[i]<='9')||(s[i]>='a'&&s[i]<='f')))return false;
  return true;
}
bool validId(const String& s){
  if(!s.startsWith("PS-")||s.length()<9||s.length()>20)return false;
  for(size_t i=3;i<s.length();i++)if(s[i]<'0'||s[i]>'9')return false;
  return true;
}
bool decodeConfig(const char* data,size_t len,bool load){
  JsonDocument doc;
  if(deserializeJson(doc,data,len)||doc["v"].as<int>()!=1)return false;
  String id=doc["id"]|"",token=doc["token"]|"",network=doc["ssid"]|"",pass=doc["wifi"]|"";
  if(!validId(id)||!hexToken(token)||network.length()==0||network.length()>32||
     pass.length()>64||(pass.length()&&pass.length()<8))return false;
  if(load){stationId=id;stationToken=token;ssid=network;wifiPassword=pass;}
  return true;
}
bool loadSaved(){
  Preferences p;if(!p.begin("piri-pair",true))return false;
  String raw=p.getString("config","");p.end();
  return raw.length()&&decodeConfig(raw.c_str(),raw.length(),true);
}
bool storeConfig(const std::string& data){
  Preferences p;if(!p.begin("piri-pair",false))return false;
  size_t saved=p.putString("config",data.c_str());p.end();
  return saved>0;
}
void clearConfig(){
  Preferences p;if(p.begin("piri-pair",false)){p.remove("config");p.end();}
}
void setStatus(const char* value){pairStatus->setValue((const uint8_t*)value,strlen(value));}
bool pairAllowed(){return !configured.load() && (uint32_t)(millis()-pairingStarted)<PAIR_WINDOW;}
void clearTransfer(){payload.clear();sender=0xffff;receiving=false;}
class ServerCallbacks:public NimBLEServerCallbacks{
  uint32_t onPassKeyDisplay() override {
    // A cada tentativa, gere um PIN temporário e apresente-o somente no aparelho.
    uint32_t value=100000+(esp_random()%900000);
    pin.store(value);
    Serial.printf("PIN Bluetooth: %06lu\n",(unsigned long)value);
    return value;
  }
  void onAuthenticationComplete(NimBLEConnInfo& info) override {
    if(!info.isEncrypted()||!info.isAuthenticated())
      bleServer->disconnect(info.getConnHandle());
  }
  void onDisconnect(NimBLEServer*,NimBLEConnInfo& info,int) override {
    if(sender==info.getConnHandle())clearTransfer();
    pin.store(0);
  }
};
class StatusCallbacks:public NimBLECharacteristicCallbacks{
  void onRead(NimBLECharacteristic*,NimBLEConnInfo&) override {
    if(configured.load()&&!restartRequested.load())setStatus("LOCKED");
    else if(!pairAllowed()&&!restartRequested.load())setStatus("EXPIRED");
  }
};
class ConfigCallbacks:public NimBLECharacteristicCallbacks{
  void onWrite(NimBLECharacteristic* characteristic,NimBLEConnInfo& info) override{
    if(!info.isEncrypted()||!info.isAuthenticated()||info.getSecKeySize()<16)return;
    if(!pairAllowed()){setStatus(configured.load()?"LOCKED":"EXPIRED");return;}
    auto data=characteristic->getValue();
    const size_t n=data.size();
    if(n<1||n>20){clearTransfer();setStatus("ERROR");return;}
    const uint8_t command=data[0];const uint16_t handle=info.getConnHandle();
    if(command==0&&n==1){
      if(receiving&&sender!=handle){return;}
      clearTransfer();sender=handle;receiving=true;setStatus("READY");return;
    }
    if(!receiving||sender!=handle)return;
    if(command==1&&n>1&&payload.size()+n-1<=MAX_CONFIG){
      for(size_t i=1;i<n;i++)payload.push_back((char)data[i]);return;
    }
    if(command==2&&n==1&&decodeConfig(payload.data(),payload.size(),false)&&storeConfig(payload)){
      clearTransfer();configured.store(true);
      restartAt.store(millis());restartRequested.store(true);setStatus("SAVED");return;
    }
    clearTransfer();setStatus("ERROR");
  }
};
void startBLE(){
  // O PIN nunca é uma senha da conta. Pareamento LE com MITM e criptografia.
  NimBLEDevice::init("PiriSismo-C3");
  NimBLEDevice::setSecurityIOCap(BLE_HS_IO_DISPLAY_ONLY);
  NimBLEDevice::setSecurityAuth(false,true,true);
  bleServer=NimBLEDevice::createServer();
  bleServer->setCallbacks(new ServerCallbacks());
  bleServer->advertiseOnDisconnect(true);
  NimBLEService* service=bleServer->createService(SERVICE_UUID);
  reading=service->createCharacteristic(ADC_UUID,NIMBLE_PROPERTY::READ|NIMBLE_PROPERTY::NOTIFY);
  const uint8_t zero[]={0,0};reading->setValue(zero,2);
  auto config=service->createCharacteristic(CONFIG_UUID,NIMBLE_PROPERTY::WRITE|NIMBLE_PROPERTY::WRITE_ENC|NIMBLE_PROPERTY::WRITE_AUTHEN,20);
  config->setCallbacks(new ConfigCallbacks());
  pairStatus=service->createCharacteristic(STATUS_UUID,NIMBLE_PROPERTY::READ|NIMBLE_PROPERTY::READ_ENC|NIMBLE_PROPERTY::READ_AUTHEN);
  pairStatus->setCallbacks(new StatusCallbacks());setStatus(configured.load()?"LOCKED":"READY");
  service->start();
  auto adv=NimBLEDevice::getAdvertising();adv->addServiceUUID(SERVICE_UUID);adv->setName("PiriSismo-C3");adv->start();
}
void uploadTask(void*){
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(ssid.c_str(),wifiPassword.c_str());
  bool clockStarted=false;
  for(;;){
    if(WiFi.status()!=WL_CONNECTED){netState.store(1);delay(3000);continue;}
    if(!clockStarted){configTime(0,0,"pool.ntp.org","time.google.com");clockStarted=true;}
    if(time(nullptr)<1700000000){netState.store(2);delay(3000);continue;}
    WiFiClientSecure client;
    client.setCACert(PIRI_ROOTS); // Verificação de certificado e hostname; nunca setInsecure().
    HTTPClient http;http.setConnectTimeout(6000);http.setTimeout(7000);
    String url=String(API)+"/api/stations/"+stationId+"/readings";
    if(!http.begin(client,url)){netState.store(4);delay(5000);continue;}
    http.addHeader("Content-Type","application/json");
    http.addHeader("Authorization",String("Bearer ")+stationToken);
    const String body=String("{\"value\":")+String((unsigned int)latestAdc.load())+"}";
    int result=http.POST(body);http.end();
    netState.store(result==200?3:(result==401||result==403?5:4));
    // Só considera online depois de resposta 200 do servidor.
    delay(result==401||result==403?30000:5000);
  }
}
void drawScreen(){
  oled.clearBuffer();oled.setFont(u8g2_font_5x7_tf);
  oled.drawStr(0,7,"PiriSismo C3");
  if(!configured.load()){
    if(!pairAllowed()){oled.drawStr(0,18,"PIN expirou");oled.drawStr(0,29,"Reinicie");}
    else if(pin.load()){
      char digits[7];snprintf(digits,sizeof(digits),"%06lu",(unsigned long)pin.load());
      oled.drawStr(0,18,"PIN Bluetooth");
      oled.setFont(u8g2_font_9x15_tf);oled.drawStr(4,35,digits);
    }else{oled.drawStr(0,18,"Pareie no");oled.drawStr(0,29,"celular");}
  }else if(restartRequested.load()){oled.drawStr(0,18,"Salvo!");oled.drawStr(0,29,"Reiniciando");}
  else{
    const char* state="Wi-Fi...";
    switch(netState.load()){case 2:state="Hora / TLS";break;case 3:state="ONLINE";break;case 4:state="Rede erro";break;case 5:state="Chave inval.";break;}
    oled.drawStr(0,18,state);
    char adc[16];snprintf(adc,sizeof(adc),"ADC %u",(unsigned)latestAdc.load());oled.drawStr(0,29,adc);
  }
  oled.sendBuffer();
}
void setup(){
  Serial.begin(115200);analogReadResolution(12);
  Wire.begin(5,6);oled.begin();
  configured.store(loadSaved());pairingStarted=millis();
  startBLE();
  if(configured.load())xTaskCreate(uploadTask,"PiriNet",12288,nullptr,1,nullptr);
  Serial.println("PiriSismo iniciado. Para limpar a configuracao por USB, envie RESET CONFIG.");
}
void loop(){
  // Reset local via USB; não há endpoint remoto nem senha de login na placa.
  if(Serial.available()){
    String cmd=Serial.readStringUntil('\n');cmd.trim();
    if(cmd=="RESET CONFIG"){clearConfig();delay(150);ESP.restart();}
  }
  static uint32_t lastSample=0,lastScreen=0;
  const uint32_t now=millis();
  if(now-lastSample>=100){
    lastSample=now;const uint16_t adc=(uint16_t)(analogRead(PIEZO)*1023UL/4095UL);latestAdc.store(adc);
    uint8_t bytes[2]={(uint8_t)(adc&255),(uint8_t)(adc>>8)};reading->setValue(bytes,2);reading->notify();
  }
  if(now-lastScreen>=150){lastScreen=now;drawScreen();}
  if(restartRequested.load()&&(uint32_t)(now-restartAt.load())>5000)ESP.restart();
  delay(10);
}
