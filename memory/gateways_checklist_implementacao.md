# Checklist para implementar os gateways que faltam

Companheiro de `memory/gateways_de_cobranca_pesquisa_api.md` (a pesquisa) e de
`services/billing/porta.ts` (o contrato). Este arquivo e o **como fazer**, na
ordem, medido contra o unico adaptador que existe e roda: o do Asaas.

## Estado em 23/08/2026 (segunda revisao)

### Feito

**Bloco 0, inteiro** — mTLS em `http-client.ts` e `cache-de-token.ts` por
`(gateway, tenant)`. Os tres gateways que faltam ja tem sobre o que ser
escritos.

**A porta aprendeu webhook incompleto.** `interpretarWebhook` continua
sincrona e sem I/O; passou a poder devolver `ConsultaNecessaria`, e
`resolverWebhook` faz a segunda chamada. Resolvido no momento certo — com um
adaptador escrito na frente, e nao antes, contra documentacao.

**Efi ligada**, com 26 testes. `implementado: true`, `exercitado: false`.

**Declaracoes corrigidas** em `registro.ts`: capacidades uma a uma (o
`PLANEJADO` compartilhado apagava a diferenca entre quatro gateways
diferentes), campos de credencial, e os quatro motivos — cada um dizendo o que
REALMENTE falta.

### Dois defeitos que a lista nao previa, achados fazendo

1. **A guarda de portabilidade estava cega** desde a v6.6.1: o regex tinha o
   byte 0x08 no lugar da ancora `\b`. Passava verde sem nunca ter casado com
   nada.
2. **A assinatura do Mercado Pago nunca foi conferida.** `x-signature` era
   comparado byte a byte com o segredo, o que nunca podia bater: com segredo
   cadastrado, todo webhook legitimo era recusado; sem segredo, qualquer POST
   passava. E o teste que cobria isso **codificava o defeito**.

Os dois tem a mesma forma: algo declarado como protecao que nao protegia, e
cujo sintoma era indistinguivel de sucesso.

### Falta

Tudo que exige **conta aberta**. Nada abaixo pode ser feito so lendo
documentacao — e e por isso que continua em aberto.

O que se aprendeu, e vale mais que qualquer item da lista: **o que nao e
exercitado nao esta certo, esta apenas nao contestado.** Os quatro motivos
pareciam informacao e eram deducao. A guarda passava verde sem enxergar. O
teste do webhook provava a implementacao, e nao o protocolo. Por isso cada
item abaixo termina em "provar", e nao em "escrever" — e por isso `exercitado`
virou campo, e nao comentario.

### O que a primeira homologacao tem de responder

Lista curta, para nao desperdicar o dia em que houver conta:

- [ ] a Efi emite TODAS as parcelas do carne de uma vez? (a regra do RASTOR e
      so a primeira — doze boletos enchem a caixa do cliente e criam doze
      cobrancas vivas no gateway)
- [ ] `charge_id`, `barcode`, `pdf.charge` e `pix.qrcode` sao mesmo os nomes?
- [ ] o `qrcode_image` vem como data URI, como o adaptador supoe?
- [ ] o historico de `/v1/notification/:token` vem mesmo em ordem crescente?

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
- [x] ~~**Cliente HTTP com mTLS.**~~ **FEITO** — `http-client.ts` ganhou
      `options.mtls: { cert, key }`, PEM em string. Nao virou cliente novo: o
      transporte que ja existia e funciona nao foi trocado por um que ainda
      nao. Um `Agent` por certificado, com a chave do cache sendo a impressao
      sha256 do par — o PEM como chave de Map ficaria legivel em qualquer dump
      que percorresse o mapa, e um Agent por requisicao refaria o handshake e
      deixaria pool orfao acumulando socket.
- [x] ~~**Cache de token por tenant.**~~ **FEITO** — `cache-de-token.ts`, 7
      testes. Guarda a PROMESSA em curso, e nao so o resultado: dez emissoes
      simultaneas pediriam dez tokens, e gateway que invalida o anterior
      devolveria 401 em nove — intermitente, so sob carga, some quando se
      investiga uma requisicao por vez. Margem de 60s renova ANTES de falhar.
      `esquecerToken` existe para o 401, senao o cache insiste num token morto
      por ate 24h no caso da Cora.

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
- [x] ~~Cliente HTTP com as duas bases~~ — `efi/efi-cliente.ts`. Homologacao
      reconhecida por `-h.` **ou** "homolog": o marcador e um `-h` discreto no
      meio do nome, e errar a digitacao mandaria cobranca de teste para
      producao, cobrando cliente de verdade.
- [x] ~~`POST /v1/authorize` com cache~~ — feito, sobre `cache-de-token.ts`.
      Sem `expires_in` na resposta, assume os 600s documentados em vez de
      tratar como eterno. Uma retentativa em 401, esquecendo o token antes.
- [x] ~~`STATUS_PARA_RASTOR`~~ — feito, com teste por status. `refunded` e
      `contested` viram **estornado**, nao cancelado; `settled` (baixa manual
      no painel da Efi) vira **pago**, senao a regua persegue quem ja acertou.
- [x] ~~`garantirPagador`~~ — feito e comentado. Valida o documento ANTES de
      chamar a Efi e diz quantos digitos vieram. `cpf` e `cnpj` sao campos
      DIFERENTES la: CNPJ no campo `cpf` volta como erro generico que nao diz
      qual campo errou.
- [x] ~~`criarCobranca` → `POST /v1/charge/one-step`~~ — feito.
- [x] ~~`consultarCobranca` → `GET /v1/charge/:id`~~ — feito.
- [x] ~~`cancelarCobranca` → `PUT /v1/charge/:id/cancel`~~ — feito.
- [x] ~~carne → `POST /v1/carnet`~~ — feito, devolvendo os ids das parcelas.
      **PENDENCIA REAL AQUI:** a Efi parece emitir TODAS as parcelas de uma
      vez, e a regra do RASTOR e emitir so a primeira. So da para confirmar
      contra a API — esta na lista de "o que a homologacao tem de responder".
- [x] ~~assinatura → plano + subscription~~ — feito. Um plano POR assinatura:
      o valor mora na assinatura mas o INTERVALO mora no plano, e reaproveitar
      plano entre periodicidades diferentes faz um cliente ser cobrado no ciclo
      do outro.
- [x] ~~`capacidades`: tudo `true`~~ — **ja declarado em `registro.ts`**. O
      adaptador declara as suas tambem, e a guarda exige que sejam iguais.

### O ponto que trava
- [x] ~~**`interpretarWebhook` nao serve.**~~ **RESOLVIDO, e do jeito certo:**
      com o adaptador escrito na frente, e nao antes contra documentacao. Ela
      continua sincrona e sem I/O; passou a poder devolver `ConsultaNecessaria`,
      e `resolverWebhook` — do adaptador — faz a segunda chamada. Le a ULTIMA
      entrada do historico: a primeira daria o status de quando a cobranca
      nasceu, e uma cobranca paga seria processada como pendente.
- [x] ~~Nao ha assinatura HMAC~~ — registrado no codigo. Continua sendo
      verdade e continua sendo fraco; a mitigacao (URL com sufixo aleatorio por
      empresa) esta em aberto junto com a da Cora.

### Prova
- [x] ~~Testes sobre cliente falso~~ — 26 testes. **Eles provam a TRADUCAO,
      nao os nomes de campo.** Um teste sobre cliente falso nao vira "o gateway
      funciona"; vira "a traducao esta certa SE a resposta for esta".
- [ ] **Emitir uma cobranca real em homologacao** — o objetivo declarado em
      `registro.ts` era nao ter codigo que nunca rodou uma vez
- [~] `implementado: true` **feito**; a `observacao` NAO foi apagada, e nao
      deve ser ainda. Entrou o campo `exercitado` para separar "existe codigo"
      de "esse codigo ja falou com a API" — sem ele, este adaptador ficaria
      indistinguivel do Asaas, que roda em producao ha meses.

---

## GATEWAY 2 — Mercado Pago

O webhook **ja e recebido e autenticado** em `modules/webhooks`. Falta emitir.

### Credencial
- [ ] Criar aplicacao no painel — **credencial de teste nao precisa ativacao**
- [ ] Gerar o **segredo do webhook** no painel. O campo ja existe e a
      conferencia ja funciona — falta so o valor.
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
- [x] ~~Conferir `x-signature`~~ — **FEITO, e nao era conferido antes.**
      `assinaturaMercadoPagoConfere` monta o manifesto e compara o HMAC em
      tempo constante.
- [x] ~~`data.id` em minusculas~~ — feito, com teste proprio.
- [x] ~~Conferir o que ja existe em `modules/webhooks`~~ — **conferido, e
      estava errado.** O `x-signature` era lido como se fosse o segredo e
      comparado byte a byte com ele: com segredo cadastrado, TODO webhook
      legitimo era recusado; sem segredo, e com `WEBHOOK_PAGAMENTO_SEM_TOKEN`,
      qualquer POST passava sem conferencia. Dois sintomas opostos, mesma
      causa, nenhum erro visivel. O teste que cobria isso mandava o segredo cru
      e esperava 200 — **codificava o defeito**. Agora sao 9 testes, um deles
      provando que o caminho antigo esta morto.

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
