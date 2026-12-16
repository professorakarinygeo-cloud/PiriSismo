// PiriSismo BLE — firmware de demonstração para ESP32-C3.
// Não substitui o firmware OLED existente. Use sensor com sinal protegido na faixa ADC do ESP32.
// A leitura é pública via BLE; a transmissão na internet ocorre pelo celular autenticado.
#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

const char* SERVICE_UUID = "a1f38e01-6b52-4b14-a837-5e9296d87001";
const char* ADC_UUID = "a1f38e02-6b52-4b14-a837-5e9296d87001";
const int PIEZO_PIN = 0;
BLECharacteristic* reading;
volatile bool connected = false;
volatile bool restartAdvertising = false;

class ConnectionCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) override { connected = true; }
  void onDisconnect(BLEServer*) override { connected = false; restartAdvertising = true; }
};

void setup() {
  Serial.begin(115200);
  analogReadResolution(12);
  BLEDevice::init("PiriSismo-C3");
  BLEServer* server = BLEDevice::createServer();
  server->setCallbacks(new ConnectionCallbacks());
  BLEService* service = server->createService(SERVICE_UUID);
  reading = service->createCharacteristic(ADC_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  reading->addDescriptor(new BLE2902());
  uint8_t initial[2] = {0,0};
  reading->setValue(initial,2);
  service->start();
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(SERVICE_UUID);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();
}

void loop() {
  uint16_t adc = (uint16_t)(analogRead(PIEZO_PIN) * 1023UL / 4095UL);
  uint8_t bytes[2] = {(uint8_t)(adc & 255), (uint8_t)(adc >> 8)};
  reading->setValue(bytes,2);
  if(connected) reading->notify();
  Serial.println(adc);
  if(restartAdvertising) { restartAdvertising=false; delay(250); BLEDevice::startAdvertising(); }
  delay(100);
}
