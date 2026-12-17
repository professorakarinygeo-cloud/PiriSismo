# PiriSismo Global

Rede colaborativa de estações experimentais. Execute `npm install` e `npm start` dentro de `live` (Node >=20).
No Render, redeploy após a alteração e confirme que GET /api/auth-policy retorna ownerRequired: true.

- Qualquer visitante pode consultar as leituras públicas e buscar estação próxima.
- Cadastro e vínculo exigem token Firebase da conta pirisismo com e-mail confirmado; o servidor valida assinatura, expiração, projeto e identidade com Firebase Admin.
- Cada estação recebe um token aleatório individual; o servidor armazena apenas seu hash e o UID do proprietário. Não envie senha de usuário para o ESP32, não publique tokens ou credenciais no GitHub.
- POST /api/stations (Bearer ID token Firebase) cria uma estação. POST /api/stations/:id/claim (Bearer ID token Firebase, corpo JSON {token}) vincula uma estação anterior à conta, mediante sua chave. POST /api/stations/:id/readings (Bearer token da estação, corpo JSON {value}) transmite valores ADC 0..1023. Estações antigas sem proprietário não podem publicar até serem vinculadas. O endpoint legado POST /api/live foi desativado.
- BLE: grave o firmware de exemplo arduino/PiriSismoBLE/PiriSismoBLE.ino no ESP32-C3, conecte pelo botão Bluetooth no navegador compatível, entre na conta, cadastre a estação e ative a transmissão com a chave da estação. O celular é a ponte internet. O BLE não transporta senha nem token; suas leituras são públicas no alcance do Bluetooth. O exemplo é separado do firmware anterior e não implementa OLED, Wi-Fi ou calibração.
- Para envio autônomo, o firmware Wi-Fi usa HTTPS com validação de certificado e o token individual da estação; não é necessário autenticar um usuário pela tela do ESP32.
- As coordenadas publicadas são arredondadas a 0,1 grau e representam localização regional. Não informe endereço residencial. A pesquisa geográfica utiliza posição aproximada localmente, sem enviá-la ao servidor.
- Configure PIRISISMO_DB_PATH para disco persistente no Render; caso contrário, dados e vínculos podem desaparecer durante redeploys. ALLOWED_ORIGIN limita CORS; não substitui autenticação.
- O Firebase Admin valida ID tokens com as chaves públicas do Google. Se o ambiente exigir credenciais administrativas, configure-as como segredo no Render, nunca no repositório. A verificação padrão não checa revogação imediata.

## Pareamento autônomo ESP32-C3

O firmware em `arduino/PiriSismoBLE` salva a chave individual e Wi-Fi enviados via BLE autenticado; o ESP32 publica por HTTPS com validação de certificado. `GET /api/auth-policy` retorna `pairingVersion: 1`. `POST /api/stations/:id/rekey` exige ID token Firebase de e-mail confirmado do proprietário; gera uma nova chave e revoga a anterior. Não há senha de usuário nem Wi-Fi no servidor. Consulte o README da pasta do firmware.
