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

# Onboarding do Desenvolvedor — RASTOR

> Gerado em 2026-08-05 · **RASTOR**, produto do **TrackMax Hub de Soluções e Tecnologias** · Leia isto e a pasta `docs/` antes de tocar no código.

RASTOR é o ERP SaaS multi-tenant de **gestão** para empresas de rastreamento. Ele integra por API com a plataforma de rastreamento (Traccar/TrackMax); **não** recebe GPS nem decodifica protocolo.

## 1. Acesso ao código (GitHub)

- Repositório privado: `github.com/alfredo1995/rastor-rastreamento-veicular`.
- O responsável precisa te adicionar como **colaborador** (Settings → Collaborators).
- `git clone https://github.com/alfredo1995/rastor-rastreamento-veicular.git`
- Branch de trabalho: `master` (trunk). Nada de `push --force` / `reset --hard` sem combinar.

## 2. Rodar localmente

Pré-requisitos: Node 22, Docker (opcional), MariaDB 10.11 (ou via Docker).

**Opção A — Docker (mais simples):**
```
cp .env.docker.example .env   # preencha os segredos (ver deploy/vps/gen-secrets.sh)
docker compose up -d --build  # sobe db + api + web
# app em http://localhost:8080  ·  api em /api
```

**Opção B — sem Docker:**
```
# Backend Node (produção)
cd backend-node && npm install && npx prisma generate
cp .env.example .env          # ajuste DATABASE_URL/segredos
npm run dev                   # http://localhost:3000/api

# Frontend
cd ../frontend && npm install && npm run dev

# Mobile (opcional)
cd ../mobile && npm install && npx expo start
```

**Banco vazio? Este é o caminho completo, do zero até a suíte verde:**

```
cd backend-node
npx prisma generate --schema prisma/schema.prisma
npx prisma db push --schema prisma/schema.prisma --skip-generate   # cria as tabelas
node prisma/seed-base.mjs    # empresa, super admin, admin, planos padrão
node prisma/seed-demo.mjs    # dados de demonstração (dashboard sai do zero)
npm test                     # 331 testes
```

O `seed-base` é obrigatório: sem ele o banco tem tabelas e nenhuma linha, e a
suíte não consegue autenticar. Para PostgreSQL, troque o schema por
`prisma/schema.postgres.prisma` e exporte `DB_PROVIDER=postgres`.

Credenciais criadas: `super@rastor.com.br` / `Super@2025` e
`admin@rastor.com.br` / `Admin@2025`.

> Não use `api/sql/rastor_v2_schema.sql` para bootstrap. Ele grava o **mesmo
> hash** para os dois usuários, e esse hash é de `Super@2025` — apesar de o
> comentário na linha do admin dizer `Admin@2025`. Quem sobe por ali fica com um
> admin cuja senha não é a documentada, e a suíte inteira falha no login sem
> motivo aparente.

O backend PHP legado (`api/`) roda em cPanel/LiteSpeed; para a maioria das tarefas, trabalhe no **backend Node** (`backend-node/`), que é a produção atual.

## 3. Documentação é a fonte de verdade

**Leia `docs/` antes de ler código.** Índice em `docs/README.md`. Destaques:
- `01-ARQUITETURA.md` — visão geral + diagramas.
- `03-BACKEND-NODE.md` / `02-BACKEND-PHP.md` — os dois backends.
- `04-BANCO-DE-DADOS.md` · `05-API-ENDPOINTS.md` · `06-FRONTEND-WEB.md`.
- `08-INTEGRACOES.md` — Traccar/TrackMax, Asaas, WhatsApp, etc.
- `09-INFRAESTRUTURA-DEPLOY.md` — Docker, nginx, VPS.
- `arquitetura-rastor.html` — mapa navegável.

Se a doc divergir do código, **o código vence** — e a doc deve ser corrigida na mesma tarefa.

## 4. Convenções

- Idioma de código, comentários e doc: **português (BR)**.
- Toda afirmação técnica com `arquivo:linha`.
- Dados de negócio no banco: MAIÚSCULO sem acento (nomes, cidades, placas).
- **Nunca** commitar credenciais. Se achar uma, reporte como `<arquivo>:<linha>` sem copiar o valor.
- Visual: **Cupertino claro** (design iOS), não tema escuro. Toda tela nova precisa ser responsiva (celular + tablet).
- Mudança estrutural (novo endpoint/tabela/tela) → atualizar `docs/` na mesma tarefa.
- Alteração com risco em produção → apresentar plano antes de aplicar.

## 5. Produção (VPS)

- Painel: **https://painel.rastor.com.br** (login demo `admin@rastor.com.br` / `Admin@2025` — troque).
- Topologia: um **nginx reverso** (`webserver-chr5`) termina o SSL e faz proxy para o **box do RASTOR** (`tmax-rastor`, IP interno `13.2.0.252`), onde rodam 3 containers Docker (`/opt/rastor`). Detalhe em `docs/09-INFRAESTRUTURA-DEPLOY.md`.
- Acesso SSH ao box: **por chave** (ver seção 6). Porta 4000.
- **Deploy do frontend** (sem rebuild de container, o web serve `./public`):
  ```
  cd frontend && npx vite build
  scp public/index.html rastor-vps:/opt/rastor/public/index.html
  scp public/assets/index-*.js rastor-vps:/opt/rastor/public/assets/
  ```
- **Deploy completo / banco**: `deploy/vps/RUNBOOK.md` e `deploy/vps/deploy.sh`.
- Regra de ouro: alteração não versionada **no VPS** é o pior cenário (some no próximo deploy). Traga tudo para o git.

## 6. Acesso SSH à VPS (chave)

O acesso é por chave ed25519, **sem senha**. A chave dedicada para outro desenvolvedor já está **autorizada** no servidor.

- Chave pública (fingerprint): `SHA256:8BX1vIFHuNtvIbenL4gH5/mcsCNBS92v3hrZrlXauYE`
- Arquivos no ambiente do responsável: `~/.ssh/rastor_vps_pc2` (privada) e `.pub`.

No computador do dev, coloque a chave privada em `~/.ssh/rastor_vps_dev` (`chmod 600`) e configure o `~/.ssh/config`:
```
Host rastor-vps
    HostName 179.127.20.109
    Port 4000
    User root
    IdentityFile ~/.ssh/rastor_vps_dev
    IdentitiesOnly yes
```
Depois: `ssh rastor-vps` conecta direto. A chave é revogável a qualquer momento (remover a linha correspondente de `~/.ssh/authorized_keys` no servidor).

> Melhor prática: o dev gera a própria chave (`ssh-keygen -t ed25519`) e envia só a **pública**, que é autorizada no servidor. A privada nunca deveria trafegar.

## 7. Backlog atual (pendências)

**Operação:** ~~worker consumidor de `whatsapp_queue` + crons~~ — **feito em 19/08/2026**. O agendador (`backend-node/src/workers/agendador.ts`) roda dentro da API com cinco jobs: fila de WhatsApp, sincronização de posições, sincronização de cadastros, régua de cobrança e faturas recorrentes. Estado visível em Gestão → Automações. Falta: nenhuma empresa tem integração de WhatsApp cadastrada, então a fila anda sem entregar.
**Segurança:** trocar senhas demo/root, SSH só por chave, rate limit no login do Node, rotacionar `PLATE_API_TOKEN`, HMAC nos webhooks.
**Bugs:** mapa do Tracking (chave Google Maps vazia), consulta de placa (token vazio no `.env`).
**Produto:** recompensa de indicação vira desconto na fatura, push notifications, empacotar app do instalador.
