> ## ⚠️ Fotografia de 05/08/2026 — o sistema mudou desde então
>
> Este arquivo é um retrato datado, e **não** foi atualizado. Ele descreve o
> RASTOR como ele era no commit `8ab369d`. Entre 13 e 21/08/2026 mudaram coisas
> que contradizem partes do que está escrito aqui:
>
> | Mudou | Onde está a verdade de hoje |
> |---|---|
> | **PostgreSQL virou o banco de produção** (19/08); o MariaDB é plano de volta | `CLAUDE.md`, seção "Banco e infra" |
> | Instalação, atualização, backup, restauração e rollback | `deploy/vps/RUNBOOK.md` |
> | Deltas de banco e o migrador | `docs/ORIENTACAO.md` §2.4 |
> | Variáveis de ambiente | `.env.docker.example` e `backend-node/src/config/env.ts` |
> | Cadastro da empresa, preços e cobranças (módulos novos) | `CLAUDE.md`, histórico de versões |
>
> **Antes de confiar numa afirmação daqui, confira na fonte da linha
> correspondente.** Mantido porque o retrato ainda ajuda a entender COMO o
> sistema chegou onde está — reescrevê-lo a cada mudança faria dele mais uma
> documentação que envelhece em silêncio, que é o defeito que este aviso evita.

> Gerado em 2026-08-05 · Commit 8ab369d · RASTOR (produto TrackMax Hub) · Somente leitura

# Integrações Externas

Este documento cataloga cada integração externa do RASTOR: propósito, onde vive no código (`arquivo:linha`), como autentica (apenas a localização da credencial, nunca o valor), o fluxo de dados e quem dispara a chamada.

Convenção de credenciais: valores sensíveis (tokens, senhas, chaves de API) são gravados no banco ou no `.env` com prefixo `ENC:` e decifrados em runtime via AES-256-CBC com a chave mestra `APP_KEY`. O ponto de decifração é `maybeDecrypt(...)` em `backend-node/src/core/crypto.js`. Onde este documento aponta uma credencial, aponta a origem do dado, não o segredo em si.

Há duas implementações paralelas e compatíveis: o backend Node em produção na VPS (`backend-node/src/`) e o backend PHP legado ainda no cPanel (`api/`). O foco é o Node; o PHP é citado quando espelha a mesma integração.

---

## 1. Traccar / TrackMax (rastreamento via API) — integração central

Esta é a integração que dá sentido ao produto: o RASTOR **gere** (cadastro, cobrança, contratos, ordens de serviço) e a plataforma de rastreamento (Traccar ou o fork TrackMax) **rastreia** de fato. Toda posição, comando e bloqueio de veículo passa por aqui.

### Propósito
Consultar posições e dispositivos, enviar comandos, bloquear/desbloquear rastreadores e sincronizar cadastros entre o RASTOR e a plataforma de rastreamento de cada tenant.

### Onde no código
| Arquivo | Papel |
|---|---|
| `backend-node/src/services/tracking/traccar-service.ts:8` | Classe `TraccarService`: wrapper REST da API Traccar (devices, positions, groups, commands, users). |
| `backend-node/src/services/tracking/traccar-client-factory.ts:19` | `TraccarClientFactory.forTenant(tenantId)`: monta 1 cliente por tenant, cacheado no request. |
| `backend-node/src/services/http-client.ts:40` | `httpRequest(...)`: transporte HTTP (undici), TLS configurável, cookie JSESSIONID, `utcIso8601`. |
| `api/services/tracking/TraccarService.php` | Equivalente PHP legado. |
| `api/services/tracking/TraccarClientFactory.php:29` | `TraccarClientFactory::forTenant(int)` no PHP. |

### Como autentica (lookup de credenciais por tenant)
`forTenant` resolve as credenciais em três fontes, em ordem de prioridade (`traccar-client-factory.ts:23-26`):

1. **`tenants.api_*`** quando `modo_operacao='api'` (`traccar-client-factory.ts:37-67`). Lê `api_url`, `api_porta`, `api_email`, `api_senha`, `api_token`, `api_verify_tls`. `api_email`/`api_senha`/`api_token` passam por `maybeDecrypt` (`:56-58`); e-mail+senha viram Basic Auth base64 (`:59`), token vira Bearer (`:62`).
2. **`tenant_integrations`** com `tipo LIKE 'traccar%'` e `status='ativo'` (`:69-86`). Usa `api_key` decifrado (`:84`).
3. **`tracking_accounts`** (legado), com `auth_basic` decifrado (`:88-101`).

A escolha de versão (`v5` vs `v6`) muda o formato da query de posições (`traccar-service.ts:73-81`). O header de auth é montado em `traccar-service.ts:27-36`: Bearer se houver token, senão Basic. TLS: `setVerifyTls` (`:23-25`) respeita `tenants.api_verify_tls`; default vem de `HTTP_TLS_VERIFY_DEFAULT`.

### Operações
| Operação | Método | Referência |
|---|---|---|
| Ler 1 dispositivo | `getDevice` | `traccar-service.ts:39` |
| Listar dispositivos | `getAllDevices` | `traccar-service.ts:40` |
| Criar/atualizar/apagar device | `createDevice`/`updateDevice`/`deleteDevice` | `traccar-service.ts:41-45` |
| Atualização segura de atributos (GET-merge-PUT) | `safeUpdateDeviceAttrs` | `traccar-service.ts:51-65` |
| Grupos | `getGroups` | `traccar-service.ts:68` |
| Posições (por device, atuais) | `getPositions` | `traccar-service.ts:73-81` |
| Histórico em intervalo (route report) | `getPositionsInRange` | `traccar-service.ts:86-89` |
| Enviar comando | `sendCommand` | `traccar-service.ts:92-99` |
| Usuários (criar/habilitar/desabilitar) | `createUser`/`enableUser`/`disableUser` | `traccar-service.ts:102-104` |

Bloqueio/desbloqueio de veículo usa `safeUpdateDeviceAttrs(deviceId, { disabled: true })`, preservando os demais atributos do device na plataforma.

### Quem chama
| Módulo | Uso | Referência |
|---|---|---|
| `tracking` | Posições e histórico em tempo real | `backend-node/src/modules/tracking/tracking.routes.ts:34,116` |
| `sync` | Sincroniza groups, devices, positions | `backend-node/src/modules/sync/sync.routes.ts:38,66,94` |
| `dunning` (bloqueio por inadimplência) | Marca `disabled:true` nos devices do cliente | `backend-node/src/modules/dunning/dunning.routes.ts:226,236` |
| `migration` | Importa dados de outra plataforma Traccar | módulo `migration` (PHP `MigrationController` equivalente) |
| `vehicles` | Exclusão de veículo com remoção na plataforma (pendência marcada) | `backend-node/src/modules/vehicles/vehicles.service.ts:169` (TODO Lote 6) |

### Fluxo de dados

```mermaid
sequenceDiagram
    participant U as Usuário (painel/app)
    participant R as RASTOR API (Node)
    participant F as TraccarClientFactory
    participant DB as MariaDB (tenants / tenant_integrations / tracking_accounts)
    participant T as Plataforma de rastreamento (Traccar/TrackMax)

    U->>R: GET /tracking/positions  (ou dunning bloqueia)
    R->>F: forTenant(tenantId)
    F->>DB: lookup credenciais (3 fontes, decifra ENC:)
    F-->>R: TraccarService configurado
    R->>T: GET /api/positions  (Bearer ou Basic)
    T-->>R: posições / status
    R-->>U: JSON normalizado
    Note over R,T: bloqueio = safeUpdateDeviceAttrs(disabled:true)
```

```mermaid
flowchart LR
    subgraph RASTOR [RASTOR - gestão]
      A[Cadastro / Cobrança / OS / Contratos]
    end
    subgraph PLAT [Plataforma de rastreamento]
      B[Devices / Positions / Commands]
    end
    A -- cadastra/sincroniza/bloqueia --> B
    B -- posições / eventos --> A
```

---

## 2. Asaas — gate de cobrança

### Propósito
Emitir cobranças (boleto/PIX/cartão), cadastrar o cliente no gateway, consultar saldo e status, e reconciliar faturas quando o webhook se perde.

### Onde no código
- `backend-node/src/services/billing/asaas-service.ts` — cliente HTTP da API v3: clientes, cobranças, PIX (`/pixQrCode`), linha digitável, assinaturas e `/finance/balance`. Produção `https://api.asaas.com/v3`, sandbox `https://api-sandbox.asaas.com/v3`; uma URL base completa cadastrada no tenant é respeitada como está, para não quebrar quem usa o host antigo de sandbox.
- `backend-node/src/services/billing/asaas-gateway.ts` — o gate: `carregarConfigAsaas` (`:41`), `servicoAsaas` (`:86`), `resolverCustomer` (`:114`), `emitirCobranca` (`:208`), `sincronizarCobranca` (`:313`), `registrarPagamento` (`:398`).
- Rotas em `backend-node/src/modules/billing/asaas.routes.ts`. Espelho PHP: `api/services/billing/AsaasService.php` (sem o gate).

### Como autentica
Header `access_token` com a chave do tenant. `carregarConfigAsaas` é a fonte única e aceita duas origens, nesta ordem:

1. `tenant_integrations` (`tipo='asaas'`, `status='ativo'`): `api_key` = chave da API, `api_secret` = token do webhook, `url` = base (contendo `sandbox`, aponta para o ambiente de testes). Ambos os segredos são cifrados.
2. Fallback legado `tenants.integ_billing_token` / `integ_billing_url`, que o portal do cliente já usava.

Antes do gate essas duas origens eram lidas por caminhos diferentes: quem configurava por uma delas não funcionava na outra.

### Cliente no gateway (defeito corrigido)
O Asaas exige em `customer` o **id** do cliente (`cus_...`), não o CPF. A emissão anterior mandava o CPF, então toda cobrança voltava 400 e o erro era engolido — a fatura nascia sem cobrança e ninguém via. `resolverCustomer` procura na coluna local `clients.provider_customer_id`, depois busca no Asaas por CPF/CNPJ e só então cria, guardando o id para as próximas cobranças.

### Operações
Clientes (`createCustomer`, `getCustomer`, `findCustomerByDoc`), cobranças (`createCharge`, `getCharge`, `cancelCharge`), PIX (`getPixQrCode`), boleto (`getBoletoLine`), assinaturas e `balance`. Erros do Asaas (`errors[].description`) são traduzidos por `mensagemDeErro` para não chegarem ao operador como "HTTP 400".

### Fluxo de dados
- **Emissão automática**: ao criar invoice, `tryAsaasCharge` chama `emitirCobranca` e grava `provider`, `provider_id`, `provider_customer_id`, `link_boleto` e `pdf` na fatura. Falha não bloqueia a criação da fatura, mas volta no corpo da resposta e vai para o log — antes sumia em silêncio.
- **Emissão manual, PIX e cancelamento**: rotas `/billing/asaas/invoices/:id/*`.
- **Reconciliação**: `POST /billing/asaas/sync` reconsulta as faturas em aberto que já têm cobrança emitida. É a rede de segurança para webhook perdido: sem ela, uma fatura paga no Asaas continua sendo cobrada pela régua. Teto de 200 por chamada (o Asaas limita requisições) e o que sobra volta em `restantes`.
- **Confirmação de pagamento**: chega por webhook (ver seção 3), com autenticação e idempotência.

### Quem chama
Módulos `invoices`, `billing` (o gate), `client-portal` (segunda via) e `integrations` (teste de conexão, que agora consulta saldo — a consulta anterior à cobrança `test` devolvia 404 mesmo com credencial válida, então não distinguia chave boa de chave ruim).

---

## 3. MercadoPago / PayTrackMax / Asaas (webhooks de pagamento)

### Propósito
Receber notificações de pagamento e atualizar `invoices.status` (pago / atrasado / cancelado).

> **Esta rota move dinheiro.** Um POST aceito marca fatura como paga, o que tira o cliente da régua de cobrança e pode desbloquear rastreador. Leia a seção de autenticação antes de mexer aqui.

### Onde no código
`backend-node/src/modules/webhooks/webhooks.routes.ts` — rota **pública** (sem JWT) `POST /webhooks/payments`. Detecta o provedor pelo formato do payload:
- **Asaas**: `event` começa com `PAYMENT` → `handleAsaas`. Mapa de status em `ASAAS_STATUS_MAP`; eventos que representam dinheiro recebido em `ASAAS_EVENTOS_PAGOS`.
- **MercadoPago**: presença de `action` + `data.id` → `handleMercadoPago`. `payment.updated`/`payment.created` marcam `pago`.
- **PayTrackMax**: `provider==='paytrackmax'` (payload ou header `x-provider`) → `handlePayTrackMax`.

### Como autentica
**Asaas:** o provedor envia no header `asaas-access-token` o valor configurado no painel dele. Quando o tenant tem esse token cadastrado (`tenant_integrations` tipo `asaas`, campo `api_secret`), a notificação só é aceita se o header conferir — comparado em tempo constante (`crypto.timingSafeEqual`), para não permitir descobrir o token byte a byte. Token ausente ou errado devolve 401 e a fatura não é tocada.

Quando o tenant **não** tem o token cadastrado, a notificação ainda é processada — a alternativa seria derrubar a cobrança de quem já está em produção — mas fica registrada como pendência: log `webhook_asaas_sem_token` e `webhook_autenticado: false` em `GET /billing/asaas/status`, que a página de Cobrança Asaas mostra como alerta. **Enquanto isso não for configurado, qualquer um que conheça a URL pode marcar faturas como pagas.**

**MercadoPago e PayTrackMax:** sem verificação de origem. A correlação continua sendo apenas `provider` + `provider_id` já gravados na invoice. Pendência conhecida.

### Idempotência
O Asaas reenvia a notificação até receber 200. O pagamento é gravado em `payments` com chave única `(provider, provider_id)`; a segunda entrega é reconhecida como já registrada em vez de virar um segundo pagamento da mesma fatura. Notificação de fatura desconhecida responde 200 de propósito — devolver erro faria o provedor reenviar para sempre algo que nunca vai casar.

### Fluxo de dados
Provedor → `POST /webhooks/payments` → localiza invoice por `provider`/`provider_id` → valida o token do tenant → `UPDATE invoices.status` → grava em `payments` quando o evento é de dinheiro recebido.

### Quem chama
Chamado pelos provedores externos (Asaas, MercadoPago, PayTrackMax), não por código interno.

---

## 4. WhatsApp (envio de mensagens) — com pendência de worker

### Propósito
Enviar mensagens de texto/mídia via API HTTP de provedores de WhatsApp (padrão WPPConnect/Wuzapi), obter QR Code e status da sessão.

### Onde no código
- `backend-node/src/services/whatsapp/whatsapp-service.ts:10` — classe `WhatsAppService` (`sendText`, `sendMedia`, `getQrCode`, `status`). URL montada por sessão (`:26,31,36,41`).
- Espelho PHP: `api/services/whatsapp/WhatsAppService.php`.

### Como autentica
Header `Authorization: Bearer <api_key>` quando há chave (`whatsapp-service.ts:17-23`). A `api_key` vem de `tenant_integrations` (`tipo='whatsapp'`, `status='ativo'`) e é decifrada; a sessão vem de `config_extra.session` (ex.: `automations.routes.ts:212-226`, `whatsapp.routes.ts:21-36`).

### Ponto crítico: a fila NÃO tem consumidor automático

O envio de mensagens hoje é feito por **enfileiramento** na tabela `whatsapp_queue`, mas **não existe worker, cron ou fila (BullMQ) que consuma essa tabela de forma autônoma**. Confirmação no código:

- Vários módulos apenas **inserem** na fila com `status` pendente:
  - `dunning.routes.ts:334`, `nps.routes.ts:229`, `bot.routes.ts:186`, `automations.routes.ts:146,189,280`, `agenda.routes.ts:382`, `contracts.routes.ts:358`.
- O único ponto que **drena** a fila é um **endpoint HTTP sob demanda**, não um processo de fundo: `POST /automations/process-whatsapp-queue` (`automations.routes.ts:209`), que lê até 50 pendentes e chama `sendText`, marcando `enviado`/`erro` (`automations.routes.ts:228-254`).
- Busca por `bullmq|node-cron|setInterval|worker|cron` em `backend-node/src` retorna apenas `app.ts` (um comentário "jobs cron-like" em `app.ts:135`) e `sync.routes.ts` — **nenhum agendador real**. Não há `setInterval`, cron nem worker registrado no boot.
- O envio direto `POST /whatsapp/send` (`whatsapp.routes.ts:72`) manda na hora e ainda registra na `whatsapp_queue` já como `enviado` (`whatsapp.routes.ts:74-80`).

**Conclusão (pendência):** mensagens enfileiradas por dunning, NPS, bot, agenda, contratos e automações só saem se alguém chamar `POST /automations/process-whatsapp-queue` (manual ou por agendador externo). Não há garantia de entrega automática. Para produção, falta um consumidor (cron/worker) dedicado.

### Quem chama
Produtores: `dunning`, `nps`, `bot`, `automations`, `agenda`, `contracts`, `referrals`, `whatsapp`. Consumidor: apenas `automations` (endpoint sob demanda).

---

## 5. SMTP / E-mail (nodemailer)

### Propósito
Envio de e-mail transacional via SMTP do tenant.

### Onde no código
`backend-node/src/services/email/email-service.ts:9` (`nodemailer`). `loadConfig` (`:29-67`), `getTransporter` com cache (`:71-86`), `sendEmail` (`:88-110`), `isEmailConfigured` (`:112-115`).

### Como autentica
Config por tenant em `tenant_integrations` (`tipo='smtp'`, `status='ativo'`): `url=host:port`, `usuario`, `senha` (decifrada, `email-service.ts:62`), `api_key` = remetente "from" (`:63`), `config_extra` JSON opcional (`secure`, `port`) (`:53-59`). Porta 465 força `secure=true` (`:50`).

### Fluxo de dados / quem chama
Módulo `dunning` usa e-mail como canal de cobrança (import de `sendEmail`/`isEmailConfigured` em `dunning.routes.ts`). Transporter é cacheado por `host:port:user` (`email-service.ts:74`).

---

## 5b. TrackMAX SMS (gateway de SMS)

### Propósito
Envio de SMS transacional (cobrança, avisos operacionais) pelo gateway TrackMAX SMS, com consulta de saldo de créditos e de status de entrega (DLR) junto à operadora. Documentação do gateway: `https://sms.trackmax.com.br/api-docs`.

### Onde no código
`backend-node/src/services/sms/sms-service.ts`: `loadSmsConfig` (`:111`), `isSmsConfigured` (`:139`), classe `SmsService` (`:147`) com `send` (`:166`), `sendBulk` (`:189`), `balance` (`:211`), `history` (`:222`) e `deliveryStatus` (`:239`); `enviarSms` (`:292`) é o ponto de entrada que grava em `sms_queue` antes e depois da chamada. Rotas em `backend-node/src/modules/sms/sms.routes.ts`. Sem equivalente no PHP legado.

### Como autentica
Config por tenant em `tenant_integrations` (`tipo='sms'`, `status='ativo'`): `api_key` **ou** `token` guarda o Bearer `tmx_...` (cifrado, decifrado em `sms-service.ts:124-125`); `url` é a base do gateway e, em branco, cai no padrão `https://sms.trackmax.com.br` (`:136`); `config_extra` JSON opcional com `remetente`. Toda chamada vai com `verify_tls: true`.

### Endpoints do gateway
`POST /api/v1/sms` (unitário e em lote), `GET /api/v1/balance`, `GET /api/v1/history?limit&offset`, `GET /api/v1/status?id=`. Limites: 160 caracteres por mensagem, 1000 destinatários por lote, 60 req/min por token.

### Normalização antes do envio
Número vai só com dígitos e DDI — 10/11 dígitos recebem `55` na frente (`normalizarNumero`, `:73`). Texto perde acento e é truncado em 160 (`normalizarTexto`, `:96`): acento forçaria UCS-2, que corta o limite para 70 e entregaria a mensagem pela metade.

### Fluxo de dados / quem chama
Página **SMS** do painel (`frontend/src/pages/Sms.jsx`) e o módulo `dunning`: passos da régua com `canal='sms'` disparam por aqui (`dunning.worker.ts`, `acaoSms`), registrando `sms_enviado` / `sms_falha` / `sem_integracao_sms` em `dunning_executions`. Ao contrário do WhatsApp, o SMS não passa por fila: a chamada é síncrona e `sms_queue` é registro do que aconteceu, não fila a consumir.

---

## 6. wdapi2 (consulta de placa)

### Propósito
Consultar dados de placa de veículo e o saldo de créditos da conta, com cache para reduzir custo.

### Onde no código
`backend-node/src/modules/plates/plates.routes.ts`: consulta em `:91` (`https://wdapi2.com.br/consulta/{placa}/{token}`); saldo em `:127` (`https://wdapi2.com.br/saldo/{token}`, com `verify_tls:true`). Cache em tabela `plate_cache` (citada no CLAUDE.md do projeto).

### Como autentica
Token `PLATE_API_TOKEN` embutido na URL. Localização da credencial (nunca o valor):
- `backend-node/src/config/env.ts:42,57` (validação + decifração `ENC:`).
- `.env.docker.example:27`, `backend-node/.env.example:28`, `deploy/vps/.env.production.example:42`.
- Injetado no container em `docker-compose.yml:51`.

### Quem chama
Módulo `plates` (usado por `vehicles` na consulta de placa). Se o token estiver vazio, a rota retorna erro 500 explícito (`plates.routes.ts:87-88,126`).

---

## 7. BrasilAPI (CNPJ) e ViaCEP (CEP) — chamados direto do frontend

### Propósito
Autopreenchimento de cadastro: dados de empresa por CNPJ (BrasilAPI) e endereço por CEP (ViaCEP).

### Onde no código
Chamados via `fetch` direto do navegador, sem passar pelo backend:
- BrasilAPI CNPJ: `frontend/src/pages/Clients.jsx:274` (`https://brasilapi.com.br/api/cnpj/v1/{cnpj}`) e `frontend/src/pages/Settings.jsx:126`.
- ViaCEP: `frontend/src/pages/Clients.jsx:309` (`https://viacep.com.br/ws/{cep}/json/`) e `frontend/src/pages/Settings.jsx:108`.

### Como autentica
Sem autenticação (APIs públicas). Nenhuma credencial envolvida.

### Fluxo de dados / quem chama
O próprio frontend, no preenchimento de formulários de cliente e de configurações da empresa. O dado retornado popula os campos localmente antes do submit ao RASTOR.

---

## Tabela-resumo das integrações

| Integração | Propósito | Onde (arquivo:linha) | Auth (localização) | Quem chama |
|---|---|---|---|---|
| **Traccar/TrackMax** | Rastreamento: posições, devices, comandos, bloqueio, sync | `services/tracking/traccar-service.ts:8` · `traccar-client-factory.ts:19` | `tenants.api_*` / `tenant_integrations` / `tracking_accounts` (decifrado, `traccar-client-factory.ts:56-58,84,95`) | tracking, sync, dunning, migration, vehicles |
| **Asaas** | Cobrança (boleto/PIX/cartão), assinaturas | `services/billing/asaas-service.ts:7` | `access_token` de `tenant_integrations tipo='asaas'` (`invoices.service.ts:209-215`) | invoices, client-portal, integrations |
| **Webhooks pagamento** | Atualiza `invoices.status` | `modules/webhooks/webhooks.routes.ts:28` | público; correlação por `provider`+`provider_id` (sem HMAC no código) | Asaas / MercadoPago / PayTrackMax (externos) |
| **WhatsApp** | Envio de mensagens (fila `whatsapp_queue`) | `services/whatsapp/whatsapp-service.ts:10` | `Bearer` de `tenant_integrations tipo='whatsapp'` (`automations.routes.ts:217`) | dunning, nps, bot, automations, agenda, contracts, whatsapp. **Sem worker consumidor** (só `POST /automations/process-whatsapp-queue`, `:209`) |
| **SMTP/e-mail** | E-mail transacional (nodemailer) | `services/email/email-service.ts:9` | `tenant_integrations tipo='smtp'`, senha decifrada (`:62`) | dunning |
| **wdapi2** | Consulta de placa + saldo | `modules/plates/plates.routes.ts:91,127` | `PLATE_API_TOKEN` (`env.ts:42,57`; compose `:51`) | plates, vehicles |
| **BrasilAPI** | Autopreenchimento CNPJ | `frontend/.../Clients.jsx:274` · `Settings.jsx:126` | público (sem auth) | frontend |
| **ViaCEP** | Autopreenchimento CEP | `frontend/.../Clients.jsx:309` · `Settings.jsx:108` | público (sem auth) | frontend |
