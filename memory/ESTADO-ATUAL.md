# Estado atual do RASTOR — ler no inicio da sessao

> Substitui a leitura do antigo `SESSAO.md` (7.393 linhas, ~92 mil tokens), que
> esta arquivado em `memory/arquivo/SESSAO-ate-2026-09-16.md` — consulte com
> `grep`, nunca inteiro. **Mantenha este arquivo CURTO (< 100 linhas):** ao fim
> de uma sessao, atualize as secoes abaixo no lugar em vez de acrescentar diario.

Atualizado em: 18/09/2026

## Onde as coisas estao

- **Git:** `alfredo1995/rastor-rastreamento-veicular`, branch `main`.
- **Producao:** `https://painel.rastor.com.br`, VPS `169.58.49.81` (`ssh rastor-tec`),
  stack Docker em `/opt/rastor` (sem `.git`; codigo chega por `git archive`).
  Commit publicado: `codigo.commit` em `/api/health`.
- **Git = producao = copia local** em 18/09: `/api/health` responde `9a67f1b`,
  que e o HEAD do `main` nos DOIS repositorios. Deploy feito com o CI VERDE.
- **Banco ativo:** PostgreSQL 16 (`rastor-pg`). MariaDB `rastor-db` e fallback com
  dados DIFERENTES (voltar para ele troca a base, nao desfaz).
- **Backup:** diario 03:15 (relogio do host) em `/opt/rastor/backups` + copia
  cifrada (GPG) para `rastorbkp@169.58.236.147:/srv/backups-rastor/rastor`
  (so SFTP, chroot). Frase-senha em `/root/.rastor-backup-chave` e num cofre fora
  da VPS. Rollback de imagem: `rastor-api:antes-16-09`.
- **Mapa verificado:** `docs/arquitetura/arquitetura-rastor.{html,json}`.

## O que mudou em 18/09 (detalhe nos relatorios citados)

- **CI voltou e fecha VERDE nos dois repositorios** — o primeiro desde 26/08,
  com ~2.380 testes. Ate aqui o X vinha do Lint, que corre ANTES dos Testes.
- **Producao: `35fdb3d` -> `9c79ae7`**, com a AUTOMACAO LIGADA (faturas
  recorrentes, emissao, regua, sync de posicoes/eventos). So `sync-cadastros`
  segue desligado: e o unico que escreve por cima do cadastro.
- **Empresa nova nasce funcionando**: regua ligada + modelo de contrato
  (`modules/tenants/padroes-da-empresa.ts`). Antes nascia muda.
- **Defeito de dinheiro corrigido** (anterior a estes commits): a competencia
  era gravada em UTC e conferida em horario LOCAL, entao a geracao DUPLICAVA a
  fatura a cada execucao — e a duplicata, vencida, fazia o sistema RECUSAR
  reativar quem pagou. Ver `docs/HISTORICO-DE-VERSOES.md`.
- **Tres telas que nunca tiveram dado passaram a ter**: historico de rota,
  comando ao rastreador e notificacoes. Cliente `excluido` saiu da listagem.
- **Tres "parcial" do CRM/estoque cairam**: conversao de lead atomica pelo
  mesmo cadastro de cliente, `POST /contracts/:id/cancelar`, e `com_chip` com
  uma fonte so.
- **Geocercas saiu do painel e do app** — a cerca e da PLATAFORMA, que dispara
  o alerta. As 7 rotas ficam, em `SEM_TELA_AINDA` com o motivo.
- **Qualidade**: `docs/ANALISE-QUALIDADE-2026-09-18.md`. Complexidade media
  3,31; a catraca de avisos nao via funcao indo de 10 para 49, e agora
  `scripts/teto-de-complexidade.mjs` afirma sobre o PIOR CASO dentro do
  `npm run lint`. O `switch` de `/integrations/:id/test` virou tabela: 49 -> 3.
- **Guardas novas contra documentacao envelhecida**: `mapa-de-arquitetura.test.ts`
  (codigo x mapa, 377 = 377) e o teto por funcao. `.env` mudado NAO chega ao
  processo sem RECRIAR a api — conferir pelo log do agendador, nunca pelo `.env`.
- **Restricao unica nova nao vai no schema Prisma**: o `db push` do deploy
  recusa sem `--accept-data-loss`, e o CI nao pega (la o banco nasce vazio).
  Vai em `prisma/sql/repetiveis/`.

## Antes disso

17/09 a Efi fechou ciclo real de cobranca em producao; 16/09 webhook do bot por
empresa com token e isolamento multi-tenant (29 correcoes). Detalhe em
`docs/HISTORICO-DE-VERSOES.md` e nos relatorios de 16/09 em `docs/`.

## Pendencias abertas

- **Inter: a conta e MEI, e MEI nao tem API.** Medido em 17/09: a conta de
  CNPJ existe (57.076.422), o servico de boletos foi contratado e LIBERADO (a
  tela de cobrancas funciona) e ainda assim nao ha area de API — nem depois de
  logout e login novo. A razao social e "CNPJ + nome do titular", forma de MEI,
  e a integracao por API do Inter e de conta PJ. O adaptador esta pronto desde
  16/09 com roteiro (`scripts/exercicio-inter.mjs`): o que falta e uma empresa
  que nao seja MEI.
- **A credencial de PRODUCAO da Efi esta gravada na empresa 62**, que e de
  TESTE (`ambiente: sandbox`). Enquanto estiver assim, emissao pela tela nessa
  empresa cobra de verdade. A de homologacao esta guardada em
  `/root/efi-homologacao-backup-36.txt` na VPS. Decidir: manter ou voltar.
- **`startup_failure` em 0s, sem anotacao e sem motivo na API, e BILLING** —
  nao defeito do `ci.yml`. E execucao nesse estado nao se reexecuta: use
  `gh workflow run ci.yml`. (Aconteceu de 26/08 a 18/09 no repo do Alfredo.)
- **Os dois repositorios nao tem parentesco de git.** `origin/master` e a linha
  do Alfredo tem raizes diferentes e zero ancestral comum. Push ao `origin` vai
  para a branch `alfredo-main`, nunca para o `master`.
- **Credencial do git nesta maquina:** o helper e o `manager` do Windows, que
  serve token em cache. `gh auth status` mostrar o escopo novo nao basta —
  empurre com `git -c credential.helper='!gh auth git-credential' push ...`.
- **Senhas** de root das duas VPS passaram por chat: trocar (adiado pelo dono).
- **Decisoes de produto** da revisao de seguranca: instalador ve todas as OS;
  OS concluida editavel; financeiro cria regra de regua que bloqueia/cancela;
  cache de placa compartilhado entre empresas; vendedor edita preco/apaga lead.
- **CRITICO — o agendador nao tem lock distribuido.** Escalar a API para 2+
  replicas faz TODO job rodar duplicado, inclusive faturamento e regua. Hoje o
  unico aviso e um comentario em `workers/agendador.ts`.
- **Divida de complexidade, na ordem do relatorio**
  (`docs/ANALISE-QUALIDADE-2026-09-18.md` §3): `gravarDispositivo` (CC 40, 375
  linhas), `emitir` (fiscal), `httpRequest`, `PUT /payouts/:id` (dinheiro, prof
  5) e `processCommand`. Nenhuma tocada em 18/09 de proposito — sao caminhos de
  dinheiro e integracao, e a producao tinha acabado de subir.
- **Um ciclo de import real:** `sync.cadastros` ⇄ `sync.routes` (logica de
  dominio na camada HTTP). Conserto: extrair `gravar*` para `sync.gravacao.ts`.
- **`site/precos-lead`**: 6 commits de 21/08 que so existem nesta maquina.
- **Aviso que chega e nao faz nada e invisivel.** `webhook_gateway_sem_efeito`
  so existe no log: nenhuma tabela, nenhuma verificacao do vigia. Foi por isso
  que a Efi passou horas avisando pagamento sem dar baixa. Vale uma checagem
  nova no vigia.

## Regras de trabalho que economizam contexto

- Testes: `npm run test:resumo -- <caminhos>` durante o trabalho; suite completa
  uma vez antes do deploy. Nunca `npx vitest run` cru (ver `CLAUDE.md`).
- Banco de teste: sempre descartavel (container isolado). Nunca apontar a suite
  para tunel/porta que possa ser producao — ja apagou dados duas vezes.
- Nao escrever diario aqui nem no `CLAUDE.md`: versao nova vai curta no topo de
  `docs/HISTORICO-DE-VERSOES.md`; investigacao longa vai no commit.
