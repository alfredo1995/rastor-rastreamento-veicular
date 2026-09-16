# Estado atual do RASTOR — ler no inicio da sessao

> Substitui a leitura do antigo `SESSAO.md` (7.393 linhas, ~92 mil tokens), que
> esta arquivado em `memory/arquivo/SESSAO-ate-2026-09-16.md` — consulte com
> `grep`, nunca inteiro. **Mantenha este arquivo CURTO (< 100 linhas):** ao fim
> de uma sessao, atualize as secoes abaixo no lugar em vez de acrescentar diario.

Atualizado em: 16/09/2026

## Onde as coisas estao

- **Git:** `alfredo1995/rastor-rastreamento-veicular`, branch `main`.
- **Producao:** `https://painel.rastor.com.br`, VPS `169.58.49.81` (`ssh rastor-tec`),
  stack Docker em `/opt/rastor` (sem `.git`; codigo chega por `git archive`).
  Commit publicado: `codigo.commit` em `/api/health`.
- **Git = producao = copia local** conferido por hash em 16/09 (commit `a478318`;
  a imagem da API e do `4132df9`, o commit seguinte so mudou docs).
- **Banco ativo:** PostgreSQL 16 (`rastor-pg`). MariaDB `rastor-db` e fallback com
  dados DIFERENTES (voltar para ele troca a base, nao desfaz).
- **Backup:** diario 03:15 (relogio do host) em `/opt/rastor/backups` + copia
  cifrada (GPG) para `rastorbkp@169.58.236.147:/srv/backups-rastor/rastor`
  (so SFTP, chroot). Frase-senha em `/root/.rastor-backup-chave` e num cofre fora
  da VPS. Rollback de imagem: `rastor-api:antes-16-09`.
- **Mapa verificado:** `docs/arquitetura/arquitetura-rastor.{html,json}`.

## O que mudou em 16/09 (ver os relatorios)

- Webhook do bot: `/api/bot/webhook` responde 410; `/api/bot/webhook/:tenantId`
  exige token (`api_secret` da integracao whatsapp). Asaas `INVOICE_*` exige token.
- Isolamento multi-tenant: 29 correcoes + `isolamento-tenant.test.ts`
  (`docs/SEGURANCA-MULTITENANT-2026-09-16.md`).
- Perfis: vendedor sem CRUD de vendedores; financeiro sem baixa manual;
  vendedor/supervisor nao mudam status de cliente pela edicao.
- Docs conferidos contra o codigo: `docs/VALIDACAO-DOCUMENTACAO-2026-09-16.md`.
- Historico de versoes saiu do `CLAUDE.md` para `docs/HISTORICO-DE-VERSOES.md`.

## Pendencias abertas

- **CI do GitHub** em `startup_failure` desde 26/08: `ci.yml` valido; bloqueio de
  conta (billing/minutos/politica de Actions) do dono. Issue #2.
- **Alfredo** avisado (issue #2) de que os reverts de 16/09 15:15 foram desfeitos.
- **Senhas** de root das duas VPS passaram por chat: trocar (adiado pelo dono).
- **Decisoes de produto** da revisao de seguranca: instalador ve todas as OS;
  OS concluida editavel; financeiro cria regra de regua que bloqueia/cancela;
  cache de placa compartilhado entre empresas; vendedor edita preco/apaga lead.
- **Teste antigo falhando:** `fluxo-de-ponta-a-ponta` (2 casos: fatura duplicada
  e reativacao apos pagamento) — ja falhava antes de 16/09.

## Regras de trabalho que economizam contexto

- Testes: `npm run test:resumo -- <caminhos>` durante o trabalho; suite completa
  uma vez antes do deploy. Nunca `npx vitest run` cru (ver `CLAUDE.md`).
- Banco de teste: sempre descartavel (container isolado). Nunca apontar a suite
  para tunel/porta que possa ser producao — ja apagou dados duas vezes.
- Nao escrever diario aqui nem no `CLAUDE.md`: versao nova vai curta no topo de
  `docs/HISTORICO-DE-VERSOES.md`; investigacao longa vai no commit.
