# Checklist para implementar os gateways que faltam

Companheiro de `memory/gateways_de_cobranca_pesquisa_api.md` (a pesquisa) e de
`services/billing/porta.ts` (o contrato). Este arquivo e o **como fazer**, na
ordem, medido contra o unico adaptador que existe e roda: o do Asaas.

## Estado em 23/08/2026

**Feito** — o que era declaracao ja esta correto no codigo, conferido contra a
documentacao e protegido por guarda:

- `registro.ts`: capacidades de cada gateway declaradas uma a uma (o
  `PLANEJADO` compartilhado, que apagava a diferenca entre os quatro, foi
  eliminado);
- campos de credencial de cada um, nas colunas cifradas que ja existem;
- os quatro motivos reescritos — cada um diz o que REALMENTE falta;
- guardas: registro x adaptador nao podem divergir, e dois gateways nao podem
  dar o mesmo motivo.

**Falta** — tudo que exige conta aberta ou codigo novo. Nada abaixo pode ser
feito so lendo documentacao, e e por isso que continua em aberto.

O que se aprendeu ate aqui, e vale mais que qualquer item: **o que nao e
exercitado nao esta certo, esta apenas nao contestado.** Os quatro motivos
pareciam informacao e eram deducao; a guarda de portabilidade passava verde
sem enxergar. Cada item abaixo termina em "provar", nao em "escrever".

## O que a existencia do Asaas ja provou

`asaas/asaas.adaptador.ts` tem 314 linhas e nenhum cliente HTTP proprio — ele
reusa `AsaasService`, que ja existia. **Um adaptador e traducao, nao transporte.**
Anatomia dele, que os proximos repetem:

1. `CAPACIDADES` — o que declara saber fazer
2. tabelas de traducao — `MEIO_PARA_X`, `X_PARA_MEIO`, `STATUS_PARA_RASTOR`, `CICLO_PARA_X`
3. formatacao — data em `AAAA-MM-DD` (ISO completo faz nascer com dia errado por fuso), documento so digitos, `undefined` em vez de `""` nos opcionais
4. os 7 metodos de `GatewayDeCobranca`
5. carga de credencial do tenant, cifrada, com `maybeDecrypt`

---

## BLOCO 0 — Antes de escrever qualquer adaptador

Estes tres itens **valem para todos** e resolvidos uma vez servem aos quatro.
Fazer isto antes evita descobrir o problema no terceiro adaptador.

- [x] ~~**Decidir onde mora certificado/chave.**~~ **RESOLVIDO em 23/08** — e a
      primeira versao desta linha estava errada. Ela dizia "nao cabe em campo
      nomeado sem gambiarra" e propunha JSON em `config_extra`. Cabe:
      `integrations.routes.ts` cifra **quatro** colunas
      (`ENCRYPTED_FIELDS = ['api_key','api_secret','senha','token']`), e sao
      exatamente as necessarias — Cora usa tres (client_id, cert, key), Inter
      usa quatro (client_id, secret, cert, key). Ja declarado em `registro.ts`.
      A conclusao errada veio de olhar so os nomes das colunas: `senha` nao
      parece campo de chave privada, mas e cifrado igual. **Nada de arquivo em
      disco** — o PEM vive no banco, cifrado, e `undici` aceita o conteudo em
      string.
- [ ] **Cliente HTTP com mTLS.** `undici` (ja e a dependencia do projeto)
      aceita `Agent({ connect: { cert, key } })` com o PEM **em string** — nao
      exige caminho de arquivo. Vale escrever uma vez, fora dos adaptadores.
- [ ] **Cache de token por tenant.** Asaas nao tem token (usa a chave direto).
      Os outros tem, e com validades muito diferentes: **Efi 600s**, **Cora
      86400s**, Inter por sessao. Um token por processo vaza entre empresas em
      multi-tenant; a chave do cache e `(tenantId, gateway)`.

---

## GATEWAY 1 — Efí (fazer primeiro)

Escolhido por atrito, nao por preferencia: homologacao abre sozinha, nao pede
certificado, e devolve linha digitavel + PDF + QR Code PIX **numa chamada so**.

### Credencial
- [ ] Criar conta Efi e, no painel, **API > nova aplicacao**
- [ ] Habilitar a **API de Emissoes** e escolher o escopo
- [ ] Guardar o par de **homologacao** (cada aplicacao nasce com dois pares)
- [ ] Gravar em `tenant_integrations` tipo `efi`: `api_key` = Client_Id,
      `api_secret` = Client_Secret, `url` contendo `-h` para homologacao
      (mesmo criterio do Asaas, que usa `url.includes('sandbox')`) — os campos
      ja estao declarados em `registro.ts`

### Adaptador `services/billing/efi/efi.adaptador.ts`
- [ ] Cliente HTTP com base `https://cobrancas-h.api.efipay.com.br` (homolog.)
      e `https://cobrancas.api.efipay.com.br` (producao)
- [ ] `POST /v1/authorize` — Basic Auth `client_id:client_secret`, corpo
      `{"grant_type":"client_credentials"}`. **Cachear com margem: 600s expira
      no meio de um lote de faturas.**
- [ ] `STATUS_PARA_RASTOR`: `new`/`waiting` → pendente · `paid`/`settled` → pago
      · `unpaid` → atrasado · `canceled`/`expired` → cancelado ·
      **`refunded`/`contested` → estornado** (a porta separa dos dois de
      proposito — somar esconde chargeback)
- [ ] `garantirPagador` — a Efi **nao tem cadastro de cliente separado**; o
      pagador vai no corpo da cobranca. Devolver o proprio CPF/CNPJ como id,
      e **comentar isso no codigo**, senao parece esquecimento
- [ ] `criarCobranca` → `POST /v1/charge/one-step`
- [ ] `consultarCobranca` → `GET /v1/charge/:id`
- [ ] `cancelarCobranca` → `PUT /v1/charge/:id/cancel`
- [ ] carne → `POST /v1/carnet` (`items`, `customer`, `expire_at`, `repeats`,
      `configurations` com multa/juros). **Conferir se a Efi ja emite todas as
      parcelas de uma vez** — a regra do RASTOR e emitir so a primeira (doze
      boletos enchem a caixa do cliente e criam doze cobrancas vivas)
- [ ] assinatura → plano + subscription
- [x] ~~`capacidades`: tudo `true`~~ — **ja declarado em `registro.ts`**. O
      adaptador declara as suas tambem, e a guarda exige que sejam iguais.

### O ponto que trava
- [ ] **`interpretarWebhook` nao serve.** A Efi manda um POST com um **token**;
      o conteudo sai em `GET /v1/notification/:token`. A funcao e sincrona e
      sem I/O de proposito. Resolver **aqui**, com um adaptador escrito na
      frente — nao antes, contra documentacao
- [ ] Nao ha assinatura HMAC: a autenticidade depende do token ser secreto

### Prova
- [ ] Testes sobre cliente HTTP falso (padrao ja usado nos 24 testes do Asaas)
- [ ] **Emitir uma cobranca real em homologacao** — o objetivo declarado em
      `registro.ts` era nao ter codigo que nunca rodou uma vez
- [ ] Virar `implementado: true` e apagar a `observacao`

---

## GATEWAY 2 — Mercado Pago

O webhook **ja e recebido e autenticado** em `modules/webhooks`. Falta emitir.

### Credencial
- [ ] Criar aplicacao no painel — **credencial de teste nao precisa ativacao**
- [ ] Gerar o **segredo do webhook** no painel — o campo `api_secret` ja esta
      declarado em `registro.ts`, com a ajuda dizendo para que serve
- [ ] Base unica `https://api.mercadopago.com` — **nao ha host de sandbox**; o
      que separa teste de producao e a credencial. **Cuidado: `url.includes()`
      nao distingue ambiente aqui**, ao contrario de Asaas e Efi

### Adaptador
- [ ] Auth: `Authorization: Bearer <access_token>`. Sem token endpoint, sem
      expiracao a gerir — o mais simples dos quatro
- [ ] `X-Idempotency-Key` obrigatorio na criacao
- [ ] `garantirPagador` → `GET /v1/customers/search` e `POST /v1/customers`
      (busca por email/documento atende a idempotencia que a porta exige)
- [ ] `criarCobranca` → `POST /v1/orders` (Orders API atual, nao `/v1/payments`)
- [ ] PIX: `payment_method: {id:"pix", type:"bank_transfer"}` → `qr_code`,
      **`qr_code_base64`** (o unico que entrega imagem), `ticket_url`
- [ ] Boleto: `payment_method: {id:"boleto", type:"ticket"}` → `ticket_url`,
      `barcode_content`, `digitable_line`
- [ ] **Validar `Pagador` ANTES de chamar.** O MP exige `first_name`,
      `last_name`, `identification` e `address` com CEP — na porta esses campos
      sao opcionais. Recusar cedo dizendo **qual campo falta**, em vez de
      deixar o gateway responder 400 generico
- [ ] `cancelarCobranca` → `POST /v1/orders/{id}/cancel`; estorno em `/refund`
- [ ] assinatura → `POST /v1/preapproval` / `preapproval_plan`
- [x] ~~`capacidades`~~ — **ja declarado**: `carne: false`, porque nao existe.
      Viraria N cobrancas montadas deste lado, e isso e decisao, nao detalhe de
      adaptador

### Webhook (o unico com assinatura de verdade)
- [ ] Conferir `x-signature` (`ts` e `v1`): HMAC-SHA256 sobre
      `id:[data.id];request-id:[x-request-id];ts:[ts];`
- [ ] **`data.id` pode chegar com maiusculas e precisa ir para minusculas**
      antes do calculo — senao a conferencia falha *sempre*, e o sintoma e
      "webhook nunca valida", que parece segredo errado
- [ ] Conferir se o que ja existe em `modules/webhooks` faz isso

---

## GATEWAY 3 — Cora

### Credencial
- [ ] Conta Cora > **Integracoes via APIs** > Integracao Direta
- [ ] Baixar **certificado + chave privada de stage** (sao distintos por ambiente)
- [x] ~~Depende do BLOCO 0~~ — resolvido: `api_key` = Client ID,
      `api_secret` = certificado, `token` = chave privada, os tres cifrados

### Adaptador
- [ ] Base `https://matls-clients.api.stage.cora.com.br/` — o prefixo `matls-`
      e literal, e o host que exige certificado
- [ ] `POST /token`, `x-www-form-urlencoded`,
      `grant_type=client_credentials&client_id=...`, **com cert+key na conexao**.
      `expires_in` 86400
- [ ] **Valores em centavos inteiros.** R$ 10,01 → `1001`. O RASTOR guarda
      reais decimais. **Errar isto cobra 100x** — merece teste proprio
- [ ] `Idempotency-Key` (UUID) obrigatorio na emissao
- [ ] `criarCobranca` → `POST /v2/invoices` (`customer`, `services[]`,
      `payment_terms` com `due_date`/`fine`/`interest`/`discount`,
      `payment_forms` `["BANK_SLIP","PIX"]`)
- [ ] Ler `payment_options.bank_slip.digitable`, `barcode`, `url`, e `pix.emv`
- [ ] **`qrcodeBase64` fica `null`** — a Cora so devolve o `emv`. Gerar a
      imagem do copia-e-cola **fora do adaptador**, uma vez, para todos
- [ ] `consultarCobranca` → `GET /v2/invoices/{id}`
- [ ] `cancelarCobranca` → `DELETE /v2/invoices/{id}` → 204; tratar **422
      `REC-0006`** (ja pago) como mensagem util, nao como falha generica
- [ ] carne → `POST /v2/invoices/installments`, ate 24x. **Timeout de 60s+**:
      a chamada pode levar ~40s e so a 1a parcela e registrada na hora. Um
      timeout curto marca como falha um carne que deu certo
- [x] ~~`capacidades`~~ — **corrigido em 23/08**: `carne: true` (24 parcelas).
      O registro dizia `false`, herdado do `PLANEJADO` compartilhado

### Webhook — o problema estrutural
- [ ] Cadastrar em `POST /endpoints` (`url`, `resource`, `trigger`)
- [ ] **O POST chega SEM CORPO** (`content-length: 0`). Vem em cabecalhos:
      `webhook-event-type` (ex. `invoice.paid`) e `webhook-resource-id`
- [ ] `valorPago` e `pagoEm` **exigem um `GET /v2/invoices/{resource-id}`**
      depois da notificacao
- [ ] **Nao ha assinatura nem HMAC documentados** — a autenticidade depende de
      a URL ser secreta. Decidir se isso e aceitavel *antes* de ligar em
      producao; talvez URL com sufixo aleatorio por tenant

---

## GATEWAY 4 — Banco Inter (por ultimo)

Nao e o mais dificil tecnicamente — e o de maior **custo continuo**.

### Credencial
- [ ] Conta **PJ no Inter** (o impedimento real; nao e "falta homologacao")
- [ ] Internet Banking > Solucoes para sua empresa > **Nova Integracao**
- [ ] Baixar chaves e certificados e ativar
- [ ] Escopos `boleto-cobranca.read` e `boleto-cobranca.write`

### Adaptador
- [ ] Base sandbox `https://cdpj-sandbox.partners.uatinter.co`, producao
      `https://cdpj.partners.bancointer.com.br`
- [ ] `POST /oauth/v2/token` (client_id + client_secret) — **sempre com mTLS**,
      que nao e opcional em nenhuma chamada
- [ ] `/cobranca/v3/cobrancas` — emitir, consultar, detalhe, PDF, cancelar
      (baixa com motivo, ex. `ACERTOS`)
- [ ] `seuNumero` recebe o `referenciaExterna` da porta
- [ ] **Endereco completo do pagador e obrigatorio** — mesma validacao previa
      que o Mercado Pago exige
- [x] ~~`capacidades`~~ — **ja declarado**: so boleto com PIX; sem carne, sem
      assinatura, cartao e produto separado

### O que ninguem lembra e quebra sozinho
- [ ] **O certificado vale 1 ano e nao renova no lugar** — exige gerar **nova
      aplicacao**. A integracao para num dia futuro sem ninguem ter mexido em
      nada
- [ ] **Colocar o vencimento no vigia**, com aviso com antecedencia. Sem isso,
      o sintoma sera "cobranca parou" sem causa aparente — exatamente o tipo de
      silencio que os vigias existem para evitar

---

## Ao fim de cada gateway

- [ ] `implementado: true` e `observacao` apagada em `registro.ts`
- [ ] Suite verde (`npm test`) e lint no teto
- [ ] Conferir a **tela de Cobrancas** (`/cobrancas`): ela le `capacidades` e
      passa a oferecer o que o novo gateway declara. Capacidade declarada a
      mais vira erro na mao do operador
- [ ] `memory/SESSAO.md` com o que se aprendeu — inclusive onde a documentacao
      mentiu, que foi o achado mais util desta pesquisa
