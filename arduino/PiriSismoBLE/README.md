# PiriSismo ESP32-C3 — Bluetooth e Wi-Fi

Este firmware é experimental e usa GPIO0 para o sensor, OLED SSD1306 72×40 em SDA 5 / SCL 6 (confira a pinagem da sua placa antes de ligar). Não aplique a tensão direta de um piezo sem circuito de proteção adequado. Não calcula magnitudes sísmicas.

## Preparação no Arduino IDE
- Placa ESP32C3 Dev Module, pacote Arduino-ESP32 3.x.
- Instale as bibliotecas NimBLE-Arduino **2.x**, ArduinoJson **7.x**, U8g2.
- Abra PiriSismoBLE.ino junto com PiriRoots.h na mesma pasta e grave por USB.
- Se o compilador informar falta de espaço, use uma partição de aplicativo adequada para sua placa.

## Vincular
1. Confirme o e-mail da conta no PiriSismo e entre.
2. Ligue/reinicie o ESP32. Há uma janela de configuração de 5 minutos.
3. No Chrome Android, abra o site HTTPS e clique em Encontrar e parear por Bluetooth. Selecione PiriSismo-C3. Digite no diálogo do sistema o PIN temporário de seis dígitos exibido no OLED (ou monitor serial). Se o navegador não suportar BLE, use outro navegador/dispositivo compatível.
4. Crie uma estação ou escolha uma estação já pertencente à sua conta. Informe região aproximada e Wi-Fi de 2,4 GHz.
5. Clique em Vincular à minha conta e enviar configuração. O celular envia apenas ID/token específico da estação e Wi-Fi via Bluetooth com autenticação e criptografia. Não envia senha ou token de login do usuário ao ESP32. Depois de confirmação SAVED, o firmware reinicia.
6. Aguarde sincronização de hora e primeira resposta HTTP 200 do servidor. A estação então aparece online no globo, sem o celular.

O servidor Render precisa da versão com pairingVersion: 1 (GET /api/auth-policy). Rota /api/stations/:id/rekey valida o dono e invalida o token anterior.

Para trocar Wi-Fi ou recuperar configuração: conecte USB, Monitor Serial 115200, envie RESET CONFIG e faça o pareamento novamente selecionando a estação existente. Isso substitui a chave anterior. Não mostre o PIN a outras pessoas. O armazenamento NVS local não é necessariamente criptografado em placas padrão; proteja acesso físico ao aparelho. Não use setInsecure para HTTPS; PiriRoots.h inclui raízes públicas ISRG e GTS, verificadas conforme a cadeia TLS do servidor. Se essa cadeia mudar, atualize as raízes confiáveis após verificação.

O firmware também disponibiliza leitura ADC local via BLE (pública), mas o envio à rede requer a chave gravada para estação vinculada a uma conta verificada. A publicação transmite uma leitura relativa periódica, não uma magnitude calibrada.

**Validação pendente:** compilar com a versão instalada do pacote ESP32, testar o pareamento no Android com OLED físico, verificar a cadeia TLS efetiva do Render e confirmar dados reais no globo.
