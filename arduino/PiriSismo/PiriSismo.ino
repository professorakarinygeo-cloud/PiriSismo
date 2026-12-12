// Confira a pinagem e a faixa de tensao do modulo antes de conectar.
void setup(){ Serial.begin(115200); }
void loop(){ Serial.println(analogRead(A0)); delay(20); }
