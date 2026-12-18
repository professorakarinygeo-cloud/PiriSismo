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


## Login por WhatsApp (opcional)
PiriSismo integra o projeto externo [shopverseweb/otp-system](https://github.com/shopverseweb/otp-system) (MIT). O código de acesso é gerado, enviado e validado pelo próprio gateway via `POST /api/v1/otp/send` e `POST /api/v1/otp/verify`. Não publicamos credenciais nem geramos códigos no navegador. O Firebase continua emitindo a sessão autenticada, e o login por e-mail permanece disponível.

O gateway usa Baileys, uma integração **não oficial**: avalie os termos do WhatsApp e o risco de suspensão. Não conecte um número pessoal ou compartilhado a um serviço não auditado. Software gratuito não garante hospedagem gratuita nem mensagem entregue. Preferencialmente hospede uma instância própria auditada do projeto e configure um número autorizado no painel do gateway. A instância demonstrativa não é pré-configurada no PiriSismo.

No painel Render do servidor `live`, configure as variáveis de ambiente (não faça commits dos valores):
- `OTP_GATEWAY_URL`: URL HTTPS da instância autorizada do WhatsApp OTP Gateway, sem /api/v1.
- `OTP_GATEWAY_API_KEY`: chave específica do projeto PiriSismo criada no dashboard Connected Projects do gateway. Conserve como segredo.
- `PIRI_WHATSAPP_SECRET`: segredo aleatório estável de no mínimo 32 caracteres. Não altere sem migrar identidades existentes: determina o UID estável do número.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: credencial administrativa do projeto Firebase pirisismo, armazenada como segredo no Render. Permissões de criação de contas, claims e assinatura de tokens. Nunca exponha em um frontend ou repositório.
- `PIRI_WHATSAPP_ENABLED=true`: somente após a configuração do serviço.
- `ALLOWED_ORIGIN`: origem HTTPS do site (padrão https://professorakarinygeo-cloud.github.io).

Configure seis dígitos e cinco minutos no projeto do gateway. Depois do redeploy, GET /api/auth-policy mostra whatsappEnabled: true quando as variáveis necessárias estiverem presentes. Isso indica configuração, não confirmação de entrega. Verifique a prontidão do gateway em seu painel. Teste primeiro com um número próprio autorizado, antes de convidar usuários.

O PiriSismo mantém cada desafio privado ligado ao propósito aleatório e ao requestId do gateway. Só emite token Firebase após uma resposta de verificação positiva para o mesmo número e propósito. A troca de método não vincula automaticamente contas: e-mail e WhatsApp são contas independentes. Números podem ser reciclados; implemente recuperação de conta antes de depender desse método para propriedade permanente. O número é compartilhado com o gateway por consentimento e mantido temporariamente na memória do backend; revise a política de privacidade e os logs da instância do gateway.

Os desafios, números temporários e cotas locais ficam em memória por instância e desaparecem com reinicialização. Teste em uma única instância. Antes de divulgar publicamente, adicione proteção antiabuso (CAPTCHA/Turnstile e cotas persistentes), monitoramento, revisão de segurança do gateway e de sua configuração. O WhatsApp começa desativado e falha de forma fechada sem credenciais.
