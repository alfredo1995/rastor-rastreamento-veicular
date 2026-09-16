---
name: credenciais e contas do RASTOR
description: Todos os usuários (produção e local), IPs, paths e comandos rápidos pra acessar VPS e cada perfil.
type: reference
---

# Credenciais e referências do RASTOR

> **Este arquivo vai para o repositório (não é ignorado).** Por isso ele guarda
> QUAIS contas existem e a que empresa cada uma pertence — nunca uma senha de
> produção. Senha de produção não se escreve aqui: já mentiu antes
> (`Super@2025` documentado depois de trocado, até 21/08/2026). Ver o
> `CLAUDE.md`, seção Credenciais.

## URLs

- **Painel produção:** https://painel.rastor.com.br
- **GitHub:** https://github.com/alfredo1995/rastor-rastreamento-veicular (privado)
- **VPS:** root@169.58.49.81 (`tec.trackmax.com.br`, Ubuntu 24.04) — alias
  `ssh rastor-tec`. Contabo, Lauterbourg/França. 161.97.163.168 NÃO serve mais
  o painel. Detalhes em [[vps_acesso]].

## Todos os usuários — PRODUÇÃO (painel.rastor.com.br)

Censo conferido no banco em 09/09/2026. **As senhas NÃO estão aqui, por
princípio** — a coluna diz apenas onde obtê-las.

| id | e-mail | perfil | empresa | 2FA | senha |
|---|---|---|---|---|---|
| 1  | super@rastor.com.br | super_admin | plataforma | não | **redefinida em 16/09/2026** — está com o dono; não se escreve aqui |
| 2  | admin@rastor.com.br | admin | 1 · RASTOR Demo | não | trocada — idem |
| 3  | apollopneus.2@hotmail.com | admin | 2 · APOLLOSAT | não | do dono (empresa real) |
| 5  | admin@rastreiasul.com.br | admin | 3 · Rastreia Sul | não | `Teste@2026` (empresa fictícia) |
| 6  | admin@guardiaorastreamento.com.br | admin | 4 · Guardião | não | `Teste@2026` (fictícia) |
| 7  | admin@frotasegura.com.br | admin | 5 · Frota Segura | não | `Teste@2026` (fictícia) |
| 8  | tecnico8@frotasegura.com.br | instalador | 5 · Frota Segura | não | `Teste@2026` (fictícia) |
| 20 | sela@rastor.com.br | admin | 61 · REST LTDA | não | do dono |
| 21 | alfredoltda@gmail.com | admin | 62 · ALFREDO TESTER | **sim** | do dono (perdeu o 2FA → código de resgate) |
| 22 | roteiro@teste.local | admin | 62 · ALFREDO TESTER | **sim** | do dono |

- **As 3 senhas `Teste@2026`** ficam escritas de propósito: empresas fictícias,
  feitas para descartar (ver `CLAUDE.md`).
- **A empresa 62 é a de teste** (modo manual) — usar SEMPRE ela para exercícios,
  nunca a 2/APOLLOSAT. Ver [[nunca-testar-com-cliente-real]]. Os dois usuários
  dela têm 2FA: sem o celular do dono, não há login por senha.
- **Quem esqueceu a senha:** o super_admin redefine pela tela de Usuários. Não
  há por que uma senha de produção viver neste arquivo.

- **Medido em 16/09/2026, contra o hash de produção:** `Super@2025`, `Super@2026`,
  `Super@2024`, `Admin@2025`, `Admin@2026`, `Teste@2026`, `Rastor@2025` e
  `Rastor@2026` **NÃO conferem** para o `super@rastor.com.br`. Não vale a pena
  testá-las de novo. `Super@2025` funciona só no banco LOCAL, porque vem do seed.
- **E quando NEM o super_admin entra**, o desbloqueio é por SQL direto: gerar a
  senha e o hash bcrypt **custo 12** dentro do `rastor-api` (o módulo é `bcrypt`,
  não `bcryptjs`) e dar `UPDATE users SET senha = :'h' WHERE id = 1`. Duas
  armadilhas medidas nesse caminho: o psql **não interpola `:'var'` em `-c`**
  (só via stdin), e o Prisma client PADRÃO do container aponta para o schema
  MariaDB `tracktvo_rastor_v1`, que não tem `totp_ativado_em` — quem consultar
  por ele leva `P2022` achando que é coluna faltando. Use `psql` no `rastor-pg`.
- **Redefinir por SQL não entra em `trilha_de_auditoria`**, que só grava o que
  passa pela API. A prova de que deu certo é o `POST /api/auth/login` responder
  200 com `access_token` — o `UPDATE 1` sozinho não prova nada.

## Todos os usuários — BANCO LOCAL de desenvolvimento

Criados por `prisma/seed-base.mjs` + `prisma/seed-demo.mjs`. Estas senhas são
públicas por design (estão no seed, no repositório) e são as que a suite usa.

| e-mail | perfil | empresa | senha |
|---|---|---|---|
| super@rastor.com.br | super_admin | plataforma | `Super@2025` ✔ confere |
| admin@rastor.com.br | admin | 1 | `Admin@2025` ✔ confere |
| vendedor1..4@demo.rastor.local | vendedor | 1 | **desconhecida** — ver aviso |
| instalador1..3@demo.rastor.local | instalador | 1 | **desconhecida** — ver aviso |

- **Aviso medido em 09/09/2026:** o comentário do `seed-demo.mjs` diz que os
  usuários demo têm senha `Demo@2025`, mas o hash gravado **não confere** com
  ela (nem com `Demo@2026`/`Teste@2026`). É documentação errada dentro do
  código — não confie no comentário. Para entrar como um deles no local, use
  `node prisma/seed-base.mjs --redefinir-senhas` ou redefina o hash à mão.
- `NODE_ENV=production` faz o `seed-base` se recusar a rodar com senha padrão —
  em produção ele exige `SEED_SUPER_SENHA`/`SEED_ADMIN_SENHA` de fora.

## SSH

```bash
ssh rastor-tec          # alias em ~/.ssh/config, chave ~/.ssh/rastor_tec_novo
```

Desde 08/09/2026 o SSH aceita **só chave** — senha não entra. Ver [[ssh-so-por-chave]].

## Banco

```bash
# PRODUÇÃO é PostgreSQL desde 19/08/2026 (container rastor-pg):
ssh rastor-tec "docker exec -i rastor-pg psql -U rastor -d rastor"

# LOCAL é o container Docker na porta 55432 (NÃO é túnel — é máquina de teste):
docker exec -i rastor-pg psql -U rastor -d rastor
#   provar que é local: tenants sem coluna 'nome', ids de cliente ~4.500

# MariaDB (rastor-db) segue de pé como plano de volta e NÃO recebe escrita —
# não leia dado de lá achando que é atual:
DBPW=$(ssh rastor-tec 'grep DB_ROOT_PASSWORD /opt/rastor/.env | cut -d= -f2')
ssh rastor-tec "docker exec -i rastor-db mysql -uroot -p$DBPW tracktvo_rastor_v1"
```

⚠️ **Antes de rodar a suite, conferir o destino do `.env`** — ele já apontou
para produção duas vezes e apagou dados. Ver [[suite-aponta-para-producao]].

## Vigia (estado do sistema, sem login)

```bash
ssh rastor-tec 'cd /opt/rastor && T=$(grep -E "^VIGIA_TOKEN=" .env | cut -d= -f2-) \
  && curl -s -H "X-Vigia-Token: $T" https://painel.rastor.com.br/api/health/vigia'
```

## Deploy (código não chega por git pull)

```bash
# backend / código em geral:
git archive HEAD | ssh rastor-tec "tar -x -C /opt/rastor"
ssh rastor-tec "cd /opt/rastor && docker compose up -d --build api"

# recarregar nginx do container (após mexer em public/):
ssh rastor-tec "docker exec rastor-web nginx -s reload"
```

Ver [[deploy-vps-conferir-antes]] — o archive sobrescreve tudo, e outras
pessoas também publicam ali.

## Ambiente local: subir a API para testar o fluxo

- Porta 3000 é de **outro projeto** (sabemi) — usar `PORT=3999`.
- Subir com **todos os workers desligados** por variável de ambiente, senão a
  régua e a fila falam para fora. Ver [[bateria-09-09-prontidao]].

## Token de teste da API (produção, precisa de senha válida)

```bash
TOKEN=$(curl -s -X POST https://painel.rastor.com.br/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@rastor.com.br","senha":"<a-senha-de-producao>"}' \
  | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')
# contas com 2FA (empresa 62) NÃO devolvem token aqui — devolvem um desafio.
```

## Mobile RN

```bash
cd mobile && npm install && npx expo start
```

API base em `mobile/app.json` → `extra.apiBaseUrl` = `https://painel.rastor.com.br/api`.
