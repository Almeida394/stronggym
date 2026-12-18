# Strongym

Strongym — PAP: app de treino (My Plan com treino e alimentação, leitor de comida, evolução, desafios, área de administração, PT/EN, modo claro/escuro).

- **Site online:** <https://almeida394.github.io/stronggym/> (funciona sem servidor; os dados ficam no navegador)
- **No computador:** duplo clique em `Iniciar_StrongGym.bat` (liga o WampServer e abre <http://localhost/stronggym/>)

> O endereço `localhost` só funciona neste computador e **só com o WampServer ligado** (ícone verde).

## Estrutura do projeto

```
stronggym/
├── frontend/                 O site (o que corre no navegador)
│   ├── index.html            Página única: carrega os scripts abaixo
│   ├── config.js             Liga o frontend ao backend (ver "Ligação" mais abaixo)
│   ├── app.js                Aplicação principal: páginas, navegação e pedidos à API
│   ├── myplan.js             My Plan: interpreta o objetivo e cria o plano de treino
│   ├── myplan-food.js        My Plan: pratos, porções, dietas e alergias
│   ├── food.js               Leitor de comida (food-ai.json: reconhecimento pela foto)
│   ├── assistant.js          Assistente de treino e nutrição (conversa com o Claude)
│   ├── demo.js               Modo online: imita a API no navegador (GitHub Pages)
│   ├── i18n.js · i18n-en.js  Tradução para inglês
│   ├── styles.css · icons/   Aspeto do site
│   ├── manifest.json · sw.js App instalável (PWA) e funcionamento offline
│   ├── demo-seed.json        Planos e desafios iniciais
│   ├── download/             stronggym.exe (app para Windows)
│   └── desktop/              Código da app para Windows (Go + WebView2)
├── backend/                  API em PHP + base de dados MySQL
│   ├── api/index.php         Único ficheiro PHP acessível pela web (entrada da API)
│   ├── src/StrongGym.php     Lógica: contas, sessões, aulas, check-in, desafios, administração
│   ├── src/FoodScanner.php   Leitor de comida: envia a fotografia ao Claude e lê os alimentos
│   ├── src/Assistant.php     Assistente de treino e nutrição: valida a conversa e fala com o Claude
│   ├── assistant-ai.json     Instruções e modelo do assistente (só no servidor)
│   ├── src/Database.php      Ligação ao MySQL (PDO) e instalação automática da base de dados
│   ├── src/helpers.php       Validação dos dados e erros
│   ├── database/schema.sql   Tabelas do MySQL
│   └── config.php            Ligação ao MySQL (root sem palavra-passe, como no WampServer)
├── tests/                    Testes automáticos (npm test)
├── Iniciar_StrongGym.bat     Liga o WampServer e abre o site (duplo clique)
├── index.html                Reencaminha para frontend/ (para o GitHub Pages)
└── .htaccess                 Proteções do Apache
```

## Instalar no WampServer

Com o WampServer instalado em `C:\wamp64`, basta o duplo clique em `Iniciar_StrongGym.bat`: cria a ligação em
`www\stronggym` se faltar, liga o WampServer (o Windows pede permissão de administrador) e abre o site.

Para fazer à mão:

1. Liga o **WampServer** (ícone verde na barra de tarefas).
2. Põe o projeto em `C:\wamp64\www\stronggym` — clonando o repositório para lá, ou criando uma ligação
   para a pasta onde ele está (PowerShell):
   ```powershell
   New-Item -ItemType Junction -Path C:\wamp64\www\stronggym -Target "C:\caminho\para\stronggym"
   ```
3. Abre <http://localhost/stronggym/>.

Não é preciso importar nada: no primeiro pedido, o backend cria sozinho a base de dados `stronggym`, as tabelas,
os planos, os desafios e as contas dos donos (**RodrigoAlmeida** e **GuilhermeSantos**, administradores).
A estrutura também está em `backend/database/schema.sql` para ver no phpMyAdmin.

### Segredos: ficheiro `.env`

Nenhuma palavra-passe nem chave está no código (o repositório é público). Os segredos ficam no ficheiro **`.env`**, na
raiz do projeto, que **nunca vai para o GitHub** e que o Apache não serve. Cada computador tem o seu:

1. Copia `.env.example` para `.env`.
2. Preenche `STRONGGYM_OWNER_PASSWORD` (12 ou mais caracteres): é a palavra-passe dos donos. Sem ela, as contas dos
   donos não existem. Para a mudar, altera o `.env` e recarrega o site: as sessões abertas dos donos fecham.
3. Opcional: `ANTHROPIC_API_KEY` (leitor de comida) e, se o MySQL tiver palavra-passe ou outra porta, `STRONGGYM_DB_PASS`
   e `STRONGGYM_DB_PORT`.

As variáveis de ambiente do sistema com os mesmos nomes têm prioridade sobre o `.env`.

O **site online (GitHub Pages)** não tem servidor, por isso não pode guardar segredos: tudo o que lá está é público.
Cada visitante cria a sua conta, guardada só no próprio navegador. Os nomes `RodrigoAlmeida` e `GuilhermeSantos` estão
reservados para administrador, mas **sem palavra-passe no código**: o dono clica em *Registar conta*, escolhe a palavra-passe
(pode ser igual à do `.env`) e fica administrador nesse navegador, com a área de administração. Como os dados online ficam
todos no navegador e nada é partilhado, quem se registar com esse nome só administra a sua própria cópia.

## Leitor de comida com reconhecimento automático

No telemóvel, o cliente tira a foto da refeição e a app identifica os alimentos, estima as quantidades em gramas e
mostra logo calorias, proteína, hidratos, gordura, açúcares, fibra e sal, sem precisar de escrever nada. A lista fica
editável: o cliente pode corrigir quantidades ou acrescentar alimentos e carregar em **Recalcular**.

O reconhecimento usa o Claude (API da Anthropic). O modelo, as instruções e o formato da resposta estão em
`frontend/food-ai.json` (iguais no servidor e no site online). Sem chave, o leitor funciona como antes (ingredientes escritos).

- **WampServer:** põe a chave no `.env` (`ANTHROPIC_API_KEY=sk-ant-...`, não vai para o GitHub) e recarrega a página.
  As fotografias vão para `…/backend/api/index.php/food-scan` e a chave nunca sai do servidor (limite: 30 fotografias por
  membro e por hora). O PHP precisa da extensão `curl` (ligada por defeito no WampServer). Se der erro de certificado HTTPS,
  indica o ficheiro `cacert.pem` em `STRONGGYM_CURL_CA_FILE`, no mesmo `.env`.
- **Site online (GitHub Pages):** não há servidor para guardar a chave. Um administrador (conta de dono criada no
  navegador) pode guardá-la no próprio dispositivo, no leitor de comida, e as fotografias seguem desse dispositivo para a
  Anthropic. Os restantes clientes escrevem os ingredientes.

## My Plan: treinos por semana

No passo do objetivo, cada cliente **diz quantos treinos faz por semana** (2 a 6, obrigatório) e o plano de treino, as calorias
e as refeições ajustam-se a esse número. A escolha vale mais do que o que o cliente escreveu no objetivo. Mais tarde pode
**mudar quando quiser**, no seletor "Treinos por semana" do plano (ou em "Mudar objetivo"), e o plano ajusta-se logo. O
assistente também pode ajustar os dias por cima da escolha, e "Repor o plano original" volta sempre à escolha do cliente.

## Assistente de treino e nutrição

No menu **Assistente** (no computador, no telemóvel e nas apps) o cliente fala com um assistente de fitness e nutrição:

- **Refeições que apetecem:** "tenho vontade de comer pizza" (ou hambúrguer, gelado, bolo, bacalhau à Brás, francesinha, kebab,
  sushi… são 25 vontades) e ele faz uma **versão saudável**, com ingredientes e quantidades ajustadas às calorias e à proteína
  do plano do cliente, e respeitando a dieta e as alergias. "Outra versão" mostra uma alternativa.
- **Melhorar o plano de treino, em casa ou no ginásio:** "melhora o meu plano" analisa o My Plan (dias, séries por músculo,
  duração, nível) e propõe mudanças com **botões que o ajustam** (mais um dia, foco em glúteos, passar para casa, treino mais
  exigente…). Também se pode pedir por escrito ("quero 4 dias por semana", "foco em braços", "treinos de 30 minutos"). O
  My Plan mostra "Ajustado pelo assistente", com o botão "Repor o plano original", e o assistente tem "Desfazer".
- **Dúvidas de ginásio e nutrição:** proteína, calorias, descanso, suplementos, técnica, lesões, perder barriga, ganhar músculo…

Funciona de duas maneiras, sempre sem ficar parado à espera de nada:

- **Modo básico (sem IA):** é o que há por omissão. Responde às vontades, ao plano de treino e às cerca de 40 dúvidas mais
  comuns com o motor do My Plan, em português e inglês, sem chave, sem servidor e sem custos.
- **Com a IA (Claude):** responde a **qualquer pergunta**, e recebe o plano de treino e as refeições do cliente para os
  melhorar. Os pedidos que mudam o plano de treino continuam a fazer-se no My Plan, com ou sem IA.

- **Segurança:** a chave nunca sai de um servidor. O servidor valida tudo o que vem do site (formato, tamanho e só campos
  conhecidos no resumo do cliente, numa linha cada um), fixa o modelo e o tamanho da resposta, e limita a 30 mensagens por
  hora por pessoa. A resposta é mostrada como texto, nunca como HTML. As regras do assistente (só treino e nutrição, sem
  diagnósticos nem dietas extremas, respeita alergias) estão em `backend/assistant-ai.json`.
- **Privacidade:** a conversa fica só na janela do navegador (`sessionStorage`) e apaga-se ao terminar a sessão.
- **Ligar a IA (opcional):**
  - **Com o backend (WampServer):** escreve `ANTHROPIC_API_KEY=sk-ant-...` no `.env` (a mesma chave do leitor de comida) e
    recarrega a página. Para trocar o modelo: `STRONGGYM_ASSISTANT_MODEL=claude-haiku-5-5` (mais barato).
  - **Site online (GitHub Pages), telemóvel e apps:** não há servidor PHP, por isso o site fala com um **servidor intermédio**
    gratuito (Cloudflare Worker, pasta `assistant-proxy/`) que guarda a chave em segredo. Instalação abaixo.

### Assistente online (Cloudflare)

Faz-se uma vez, na pasta do projeto, no PowerShell (precisa do Node.js):

1. Cria uma conta gratuita em <https://dash.cloudflare.com/sign-up> e liga-a: `npx wrangler login`
2. Publica o servidor intermédio: `npx wrangler deploy --config assistant-proxy/wrangler.toml`. No fim aparece o endereço,
   por exemplo `https://stronggym-assistant.o-teu-nome.workers.dev`.
3. Guarda a chave da Anthropic como segredo (cola-a quando for pedida; nunca vai para o código nem para o GitHub):
   `npx wrangler secret put ANTHROPIC_API_KEY --config assistant-proxy/wrangler.toml`
4. Recomendado, para os limites por pessoa e por dia serem exatos: `npx wrangler kv namespace create LIMITS`, tira o `#` das
   3 linhas `[[kv_namespaces]]` em `assistant-proxy/wrangler.toml`, cola lá o `id` que apareceu e repete o passo 2.
5. Escreve o endereço do passo 2 em `STRONGGYM_ASSISTANT_URL`, no ficheiro `frontend/config.js`, e envia para o GitHub.
   O endereço é público e não é segredo: o segredo é a chave, que só existe na Cloudflare.
6. **Põe um limite de gastos** na conta da Anthropic (console.anthropic.com → Limits). O servidor intermédio não consegue
   saber quem é cada cliente do site online, por isso a proteção é: só aceita pedidos vindos do site (`ALLOWED_ORIGINS`),
   30 mensagens por hora por IP e 300 por dia no total (`ASSISTANT_HOURLY_LIMIT` e `ASSISTANT_DAILY_LIMIT` em
   `wrangler.toml`), e o limite de gastos da conta.

Se o site passar para outro endereço, acrescenta-o em `ALLOWED_ORIGINS` (separado por vírgulas). Sem o endereço em
`config.js`, o separador aparece online mas explica que o assistente ainda não está disponível.

## Ligação entre o frontend e o backend

O `frontend/config.js` decide para onde vão os pedidos:

| Onde está o site | Modo | Quem responde | Onde ficam os dados |
|---|---|---|---|
| GitHub Pages (`*.github.io`) | online | `frontend/demo.js`, no navegador | `localStorage` do navegador |
| WampServer ou outro servidor | backend | `backend/api/index.php` (PHP) | MySQL, base de dados `stronggym` |

O `app.js` faz sempre os mesmos pedidos e o `config.js` só muda o destino:

| Pedido | Método | Para quê |
|---|---|---|
| `…/backend/api/index.php/register` | POST | Criar conta (`username`, `password`) |
| `…/backend/api/index.php/login` | POST | Entrar (cookie de sessão HttpOnly + token CSRF) |
| `…/backend/api/index.php/state` | GET | Todos os dados do membro (e da administração) |
| `…/backend/api/index.php/action` | POST | Ações: `class.book`, `checkin.toggle`, `admin.class.add`… |
| `…/backend/api/index.php/food-scan` | POST | Leitor de comida: reconhece a comida da fotografia (`image`, `lang`, `hint`) |
| `…/backend/api/index.php/logout` | POST | Terminar sessão |
| `…/backend/api/index.php/health` | GET | O backend e o MySQL estão ligados? (usado pela app de Windows) |

## Testes

Precisa do [Node.js](https://nodejs.org/) 22 ou superior e do WampServer ligado. Na pasta do projeto:

```powershell
npm test
```

| Comando | O que testa |
|---|---|
| `npm run test:frontend` | Ficheiros do site e da PWA, `config.js`, ligação ao backend, modo online (`demo.js`), My Plan, assistente e o servidor intermédio do assistente |
| `npm run test:backend` | API PHP + MySQL: contas, sessões, segurança, aulas, check-in, desafios, administração e assistente |
| `npm run test:e2e` | O site no Edge/Chrome (sem janela): registo, login, treino, My Plan, inglês, telemóvel, modo app, administração |
| `npm run test:apache` | A instalação no WampServer: o site abre e os ficheiros privados estão protegidos |

Os testes do backend e do navegador usam uma base de dados à parte (`stronggym_test`), criada e apagada pelos
próprios testes, e uma API da Anthropic de mentira (`tests/fake-anthropic.mjs`): o assistente nunca gasta a tua chave. Os testes do Apache só leem: não alteram a base de dados verdadeira.

## App para Windows

`frontend/desktop/` tem o código da app `stronggym.exe` (instruções em `frontend/desktop/COMPILAR.md`). Se o
WampServer estiver ligado, abre <http://127.0.0.1/stronggym/frontend/>; senão abre o site online.
