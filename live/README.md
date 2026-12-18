# PiriSismo Global

Rede colaborativa de estações experimentais. Execute `npm install` e `npm start` dentro de `live` (Node >=20).
No Render, redeploy após a alteração e confirme que GET /api/auth-policy retorna ownerRequired: true.

- Qualquer visitante pode consultar as leituras públicas e buscar estação próxima.
- Cadastro e vínculo exigem token Firebase da conta pirisismo com e-mail ou WhatsApp confirmado; o servidor valida assinatura, expiração, projeto e identidade com Firebase Admin.
- Cada estação recebe um token aleatório individual; o servidor armazena apenas seu hash e o UID do proprietário. Não envie senha de usuário para o ESP32, não publique tokens ou credenciais no GitHub.
- POST /api/stations (Bearer ID token Firebase) cria uma estação. POST /api/stations/:id/claim (Bearer ID token Firebase, corpo JSON {token}) vincula uma estação anterior à conta, mediante sua chave. POST /api/stations/:id/readings (Bearer token da estação, corpo JSON {value}) transmite valores ADC 0..1023. Estações antigas sem proprietário não podem publicar até serem vinculadas. O endpoint legado POST /api/live foi desativado.
- BLE: grave o firmware de exemplo arduino/PiriSismoBLE/PiriSismoBLE.ino no ESP32-C3, conecte pelo botão Bluetooth no navegador compatível, entre na conta, cadastre a estação e ative a transmissão com a chave da estação. O celular é a ponte internet. O BLE não transporta senha nem token; suas leituras são públicas no alcance do Bluetooth. O exemplo é separado do firmware anterior e não implementa OLED, Wi-Fi ou calibração.
- Para envio autônomo, o firmware Wi-Fi usa HTTPS com validação de certificado e o token individual da estação; não é necessário autenticar um usuário pela tela do ESP32.
- As coordenadas publicadas são arredondadas a 0,1 grau e representam localização regional. Não informe endereço residencial. A pesquisa geográfica utiliza posição aproximada localmente, sem enviá-la ao servidor.
- Configure PIRISISMO_DB_PATH para disco persistente no Render; caso contrário, dados e vínculos podem desaparecer durante redeploys. ALLOWED_ORIGIN limita CORS; não substitui autenticação.
- O Firebase Admin valida ID tokens com as chaves públicas do Google. Se o ambiente exigir credenciais administrativas, configure-as como segredo no Render, nunca no repositório. A verificação padrão não checa revogação imediata.

## Pareamento autônomo ESP32-C3

O firmware em `arduino/PiriSismoBLE` salva a chave individual e Wi-Fi enviados via BLE autenticado; o ESP32 publica por HTTPS com validação de certificado. `GET /api/auth-policy` retorna `pairingVersion: 1`. `POST /api/stations/:id/rekey` exige ID token Firebase do proprietário verificado; gera uma nova chave e revoga a anterior. Não há senha de usuário nem Wi-Fi no servidor. Consulte o README da pasta do firmware.


## Login por WhatsApp com AuthWapp (opcional)
PiriSismo usa o projeto externo de código aberto [HI-techstore/AuthWapp](https://github.com/HI-techstore/AuthWapp) (licença MIT). O AuthWapp gera, envia e verifica os códigos pelo endpoint `POST /api/v1/otp/send` e `POST /api/v1/otp/verify`. O Firebase emite a sessão autenticada. O login por e-mail existente permanece disponível.

### Hospedar o AuthWapp
O AuthWapp não é um serviço pronto na internet. Execute uma instância própria do [repositório original](https://github.com/HI-techstore/AuthWapp) em um servidor Node.js 20.12+ ou Docker que suporte uma conexão contínua. Uma possibilidade é criar um Web Service no Render apontando para o repositório público original, usando Node (build `npm ci`, start `npm start`), ou seu Dockerfile. Isso cria um serviço separado do PiriSismo Live. Revise o código e a documentação do AuthWapp antes de executar. Hospedagem e armazenamento persistente podem ter custos; instâncias gratuitas que suspendem ou reiniciam não garantem disponibilidade nem permanência da sessão. Não prometa entrega ininterrupta.

Configure no ambiente do AuthWapp, sem publicar valores privados:
- `AUTHWAPP_API_KEY`: chave aleatória de pelo menos 32 caracteres, exclusiva.
- `HOST=0.0.0.0`, permitindo o proxy HTTPS do seu host. O host normalmente fornece a variável PORT.
- `APP_NAME=PiriSismo`
- `DRY_RUN=false`, `LINKED_DEVICE=true`, `OTP_LENGTH=6`, `OTP_TTL_SECONDS=300`, `OTP_MAX_ATTEMPTS=5`.
- `DATA_DIR`: diretório privado em volume persistente, com acesso restrito. Sem volume, será necessário parear novamente após reinicializações.
- Use somente um número próprio dedicado e autorizado. O pareamento do AuthWapp é feito pelo proprietário do número conforme a documentação do projeto, a partir de sua sessão privada de servidor. Não publique QR, código de pareamento, chaves ou arquivos de sessão.

O modo linked-device usa Baileys, não a API oficial do WhatsApp, e pode resultar em suspensão por violar termos. O software é gratuito, mas a hospedagem e a disponibilidade não são garantidas. Para produção, considere uma integração oficial; o modo oficial do AuthWapp exige uma configuração Meta distinta e não é utilizado por este adaptador.

### Conectar o PiriSismo Live ao AuthWapp
No ambiente do servidor `live` (Render), configure:
- `AUTHWAPP_URL`: endereço HTTPS da sua instância própria, sem /api/v1.
- `AUTHWAPP_API_KEY`: a mesma chave secreta configurada na instância AuthWapp.
- `PIRI_WHATSAPP_SECRET`: segredo aleatório estável de no mínimo 32 caracteres, distinto da chave do gateway. Não altere sem migrar identidades existentes.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: credencial administrativa segura do projeto Firebase pirisismo, com permissões de criação de contas, claims e assinatura de tokens. Nunca coloque em frontend ou GitHub.
- `PIRI_WHATSAPP_ENABLED=true`: somente após a configuração do serviço.
- `ALLOWED_ORIGIN`: origem HTTPS do site (padrão https://professorakarinygeo-cloud.github.io).

Redeploy do PiriSismo Live. GET /api/auth-policy mostra whatsappEnabled: true quando as variáveis necessárias estiverem configuradas. Isso **não comprova entrega**. Teste primeiro com seu próprio número autorizado. O adaptador exige `dry_run: false` na API de sessão do AuthWapp e, para envio, uma sessão conectada, antes de permitir autenticação real. Não aceita código simulado.

Cada desafio é vinculado ao número e a um propósito aleatório privado, e só emite sessão após verificação positiva do gateway. As contas de e-mail e WhatsApp são independentes; não há vínculo automático de estações. Números podem ser reciclados: implemente recuperação da conta. O número é enviado ao gateway mediante consentimento. Desafios, números temporários e cotas locais ficam em memória e desaparecem com reinícios. Antes de liberar amplamente, adicione CAPTCHA/Turnstile, cotas persistentes e monitoramento de abuso. O AuthWapp começa desativado e falha de forma fechada sem credenciais.
