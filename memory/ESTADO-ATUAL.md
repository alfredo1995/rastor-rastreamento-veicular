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

## O que mudou em 18/09

- **Os tres "parcial" do CRM/estoque cairam:** conversao de lead agora e
  atomica e usa o MESMO cadastro de cliente (antes o convertido nascia sem
  codigo de indicacao, sem historico e sem venda); contrato ganhou
  `POST /contracts/:id/cancelar` (so admin, com motivo — antes o link de
  assinatura ficava vivo para sempre); e `devices.com_chip` deixou de ser
  editavel, porque o vinculo de verdade e `chips.device_id`.
- **Tres telas que nunca tiveram dado passaram a ter:** historico de rota
  (`position_history` nunca foi escrito por nada), comando ao rastreador (lia
  `tracking_devices`, vazia; o vinculo e `vehicles.id_traccar`) e notificacoes
  (a regua passa a registrar o que despachou). Cliente `excluido` saiu da
  listagem padrao.
- **Restricao unica NOVA nao pode ir no schema Prisma:** o `db push` do deploy
  recusa sem `--accept-data-loss`, e o CI nao pega porque la o banco nasce
  vazio. Vai em `prisma/sql/repetiveis/` — ver
  `repetiveis/10-uma-posicao-por-momento.sql`.

- **A automacao foi LIGADA em producao** para a primeira empresa funcionar
  sozinha: faturas recorrentes (06:00), emissao de cobranca (07:30), regua
  (09:00) e sync de posicoes/eventos. `sync-cadastros` ficou DESLIGADO — e o
  unico que escreve por cima do cadastro. Copia do `.env` anterior em
  `/opt/rastor/.env.antes-workers-18-09`; imagem `rastor-api:antes-workers`.
- **A empresa nova nasce com regua LIGADA e modelo de contrato**
  (`modules/tenants/padroes-da-empresa.ts`). Antes nascia muda: nada a gerar em
  Contratos, nenhum aviso ao inadimplente, porque os padroes so existiam em
  seeds rodados a mao.
- **`.env` mudado nao chega ao processo sem RECRIAR a api** (`up -d api`): o
  Compose injeta variavel por variavel. Conferir sempre pelo log do agendador
  (`job registrado`, campo `ligado`), nunca pelo `.env`.

- **O CI voltou a rodar, e fechou VERDE** — o primeiro desde 26/08/2026, com
  2349 testes executados. Ate aqui o X vermelho vinha do Lint, que morre ANTES
  dos Testes: a suite inteira nao rodava havia tres semanas.
- Os 19 commits parados subiram, mais os de conserto. Producao: `35fdb3d` ->
  o HEAD do dia.
- **Defeito de dinheiro achado pelo CI** (anterior aos 19 commits): a geracao
  de faturas gravava a competencia em UTC e a conferia em horario LOCAL, entao
  duplicava a fatura a cada execucao — e a duplicata, vencida, fazia
  `reativarAposPagamento` RECUSAR: quem pagava continuava suspenso. Detalhe em
  `docs/HISTORICO-DE-VERSOES.md`.
- Quatro suites consertadas (indice de montagem unica, tsconfig do Expo em dois
  arquivos, catalogo de pacotes sem seed).

## Antes disso (resumo; detalhe em `docs/HISTORICO-DE-VERSOES.md`)

- **17/09 — a Efi cobra de verdade.** Ciclo fechado EM PRODUCAO pelo sistema
  (fatura 31 da empresa 62, R$ 5,00, PIX, webhook deu a baixa sozinho). Tres
  defeitos que so a cobranca real acha, corrigidos; QR Code do PIX na fatura
  publica. v6.8.55 e `memory/gateways_checklist_implementacao.md`.
- **16/09 — webhook do bot por empresa com token** (`/api/bot/webhook` responde
  410), **isolamento multi-tenant** (29 correcoes +
  `isolamento-tenant.test.ts`) e ajustes de perfil. Relatorios:
  `docs/SEGURANCA-MULTITENANT-2026-09-16.md`,
  `docs/VALIDACAO-DOCUMENTACAO-2026-09-16.md`.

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
- ~~**CI do GitHub do ALFREDO** em `startup_failure`~~ — RESOLVIDO em 18/09: o
  billing foi destravado e a esteira fechou VERDE nos DOIS repositorios. Se o
  sintoma voltar (0s, sem anotacao, API sem motivo), suspeite de fatura
  recusada antes de procurar defeito no `ci.yml`. Execucao em
  `startup_failure` NAO se reexecuta — use `gh workflow run ci.yml`.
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
- ~~**Teste antigo falhando:** `fluxo-de-ponta-a-ponta`~~ — RESOLVIDO em 18/09.
  Nao era teste frouxo: era o defeito do fuso na geracao de faturas, acima.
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
