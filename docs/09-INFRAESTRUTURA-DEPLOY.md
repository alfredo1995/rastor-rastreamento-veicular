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

# Infraestrutura e Deploy

Documento da infraestrutura do RASTOR: a stack Docker de 3 serviços, a imagem multi-stage do backend Node, a configuração do nginx interno, a topologia real de produção (VPS Node + cPanel PHP legado), as variáveis de ambiente (nomes, nunca valores) e o kit de deploy em `deploy/vps/`.

Regra de segredos: valores sensíveis usam prefixo `ENC:` (AES-256-CBC, chave mestra `APP_KEY`) e são decifrados em runtime. Aqui listamos apenas nomes de variável e a localização dos moldes, nunca os valores.

---

## 1. Stack Docker (`docker-compose.yml`)

Três serviços numa rede bridge dedicada `rastor` (`docker-compose.yml:85-87`). Subir com `docker compose up -d --build`; logs com `docker compose logs -f api`.

### Serviços

| Serviço | Container | Imagem/Build | Portas (host) | Volumes | Ref. |
|---|---|---|---|---|---|
| **rastor-db** | `rastor-db` | `mariadb:10.11` | `127.0.0.1:3306:3306` (loopback; comentário diz para não expor em prod) | `mariadb_data` → `/var/lib/mysql`; init SQL `./docker/mariadb/init` (ro) | `docker-compose.yml:8-29` |
| **rastor-api** | `rastor-api` | build `./backend-node/Dockerfile` | `expose 3000` (sem porta publicada; só rede interna) | `rastor_uploads` → `/app/storage/uploads` | `docker-compose.yml:31-59` |
| **rastor-web** | `rastor-web` | `nginx:alpine` | `127.0.0.1:8080:80` (host faz 443→8080) | conf `./docker/nginx/conf.d` (ro); build React `./public` (ro); `rastor_uploads` (ro); `nginx_logs` | `docker-compose.yml:61-78` |

Detalhes relevantes:
- `api` só sobe depois do banco `healthy` (`docker-compose.yml:37-39`); healthcheck do MariaDB em `:23-27`.
- `web` depende de `api` (`:65-66`) e serve o build React estático + faz proxy `/api`.
- O SSL **não** termina no container: o nginx do container escuta só HTTP na 80, publicado em `127.0.0.1:8080`; o nginx **do host** faz 443→8080 (comentário em `docker-compose.yml:68-71`).
- Volumes nomeados: `mariadb_data`, `nginx_logs`, `rastor_uploads` (`:80-83`).

### Imagem do backend (`backend-node/Dockerfile`, multi-stage)

- **Builder** (`Dockerfile:5-19`): `node:22-alpine`; instala toolchain para o binding nativo do `bcrypt` (`python3 make g++ openssl`, `:9`); `npm ci`; `npx prisma generate` (`:18`); `npm run build` (`:19`).
- **Runtime** (`Dockerfile:22-53`): `node:22-alpine` enxuto; `tini` como PID 1 (`:26,52`); `npm ci --omit=dev` (`:32`); copia `dist`, `.prisma` e `prisma` do builder (`:34-36`); usuário não-root `rastor` (uid 1001, `:39,45`); pré-cria `/app/storage/uploads/logos` com owner correto (`:43`); `HEALTHCHECK` bate em `/api/health` (`:49-50`); `CMD ["node","dist/server.js"]` (`:53`).

### Nginx interno do container (`docker/nginx/conf.d/rastor.conf`)

- Upstream `rastor_api` → `api:3000` com keepalive (`rastor.conf:4-7`).
- `server` na porta 80 (`:9-12`); `client_max_body_size 10m` (`:15`); gzip (`:18-22`).
- Headers de segurança replicando o `.htaccess` do PHP: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `server_tokens off` (`:25-29`).
- Bloqueio de arquivos sensíveis: dotfiles `.env/.git/.claude/...` (`:35-38`) e extensões perigosas `.env/.sql/.sh/.yml/.md/...` (`:40-43`).
- **Proxy `/api/`** → `http://rastor_api` com headers `X-Real-IP`/`X-Forwarded-*`, `proxy_buffering off`, timeout 60s, upload de logo até 3m (`:46-58`).
- `/uploads/` servidos do volume compartilhado com cache curto de 1h (`:62-68`).
- `/sw.js` sem cache (service worker sempre da rede), antes do bloco de assets (`:73-78`).
- `/assets/*` com cache imutável de 30d (hash no nome invalida) (`:81-86`).
- **SPA fallback**: qualquer rota não casada cai em `index.html` sem cache (`:89-93`).

---

## 2. Topologia de produção

Há dois ambientes vivos, distintos:

- **VPS (Node, produção atual)**: `https://painel.rastor.com.br`, servida pela stack Docker acima em `/opt/rastor`. Nginx do host termina SSL (Let's Encrypt/certbot) e faz proxy reverso para `127.0.0.1:8080` (container web). O container web serve o build React e faz proxy `/api` para o container `rastor-api` (Node), que fala com o `rastor-db` (MariaDB) pela rede interna do compose.
- **cPanel (PHP, legado)**: `https://trackmax.com.br/sistemas/rastor/rastor_v1`, PHP 8.1.33 em LiteSpeed, deploy por ZIP no File Manager. Mesmo domínio de banco lógico (`tracktvo_rastor_v1`), mantido para não quebrar a produção antiga.

```mermaid
flowchart TB
    subgraph CLIENTES [Clientes]
      W[Navegador PWA / App mobile]
    end

    subgraph VPS [VPS Ubuntu 24.04 - painel.rastor.com.br]
      HOST[nginx do HOST\nSSL Lets Encrypt\n443 -> 127.0.0.1:8080]
      subgraph COMPOSE [Docker Compose - rede rastor]
        WEB[rastor-web\nnginx:alpine :80\nSPA + proxy /api]
        API[rastor-api\nNode 22 :3000]
        DB[(rastor-db\nMariaDB 10.11)]
      end
      HOST --> WEB
      WEB -- /api --> API
      API --> DB
    end

    subgraph CPANEL [cPanel LiteSpeed - trackmax.com.br]
      PHP[PHP 8.1.33\napi/ legado]
    end

    W -- HTTPS painel.rastor.com.br --> HOST
    W -. HTTPS trackmax.com.br/sistemas/rastor .-> PHP
    API -- outbound --> EXT[Traccar/TrackMax · Asaas · WhatsApp · SMTP · wdapi2]
```

Notas de coexistência: o mesmo nginx do host também serve `vl01.trackmax.com.br` (sistema pré-existente), por isso a stack RASTOR fica isolada em `127.0.0.1:8080` e não disputa a 443 diretamente (contexto em `docker-compose.yml:68-71` e RUNBOOK).

---

## 3. Variáveis de ambiente

Somente **nomes**. Valores sensíveis podem vir com prefixo `ENC:` (AES-256-CBC, `APP_KEY`), decifrados em runtime por `backend-node/src/config/env.ts` (`decryptIfNeeded`, `:15-18,52,57`). O boot valida o shape com Zod e falha duro se algo crítico faltar (`env.ts:61-65`).

### Molde do compose — `.env.docker.example` (raiz)
`DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `APP_KEY`, `LOG_LEVEL`, `JWT_SECRET`, `JWT_TTL_MINUTES`, `JWT_REFRESH_TTL_MINUTES`, `CORS_ALLOWED_ORIGINS`, `HTTP_TLS_VERIFY_DEFAULT`, `PLATE_API_TOKEN`, `DB_UPDATE_TOKEN` (`.env.docker.example:8-29`).

### Molde do backend — `backend-node/.env.example`
`NODE_ENV`, `PORT`, `LOG_LEVEL`, `APP_KEY`, `DATABASE_URL` (aceita `ENC:` na senha), `JWT_SECRET`, `JWT_TTL_MINUTES`, `JWT_REFRESH_TTL_MINUTES`, `CORS_ALLOWED_ORIGINS`, `HTTP_TLS_VERIFY_DEFAULT`, `PLATE_API_TOKEN`, `DB_UPDATE_TOKEN` (`backend-node/.env.example:5-32`).

### Injetadas nos containers — `docker-compose.yml`
No serviço `api` (`docker-compose.yml:40-53`): `NODE_ENV`, `PORT`, `LOG_LEVEL`, `APP_KEY`, `DATABASE_URL` (montada a partir de `DB_USERNAME`/`DB_PASSWORD`/`DB_DATABASE`), `JWT_SECRET`, `JWT_TTL_MINUTES`, `JWT_REFRESH_TTL_MINUTES`, `CORS_ALLOWED_ORIGINS`, `HTTP_TLS_VERIFY_DEFAULT`, `PLATE_API_TOKEN`, `DB_UPDATE_TOKEN`, `UPLOADS_DIR`. No serviço `mariadb` (`:12-16`): `MARIADB_ROOT_PASSWORD`, `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_PASSWORD`.

### Resumo por variável

| Variável | Função | Sensível / `ENC:` |
|---|---|---|
| `APP_KEY` | Chave mestra AES-256 (decifra `ENC:`); formato `base64:...` | Sim; sem ela, credenciais cifradas no banco ficam irrecuperáveis (`gen-secrets.sh:51-52`) |
| `DATABASE_URL` | Conexão Prisma (MariaDB) | Sim (senha pode ser `ENC:`) |
| `DB_DATABASE` / `DB_USERNAME` / `DB_PASSWORD` / `DB_ROOT_PASSWORD` | Credenciais do MariaDB | Sim |
| `JWT_SECRET` | Assinatura JWT HS256 | Sim (aceita `ENC:`) |
| `JWT_TTL_MINUTES` / `JWT_REFRESH_TTL_MINUTES` | Validade dos tokens | Não |
| `CORS_ALLOWED_ORIGINS` | Allowlist CORS (separada por vírgula) | Não |
| `HTTP_TLS_VERIFY_DEFAULT` | TLS verify default nas chamadas outbound (Traccar etc.) | Não |
| `PLATE_API_TOKEN` | Token wdapi2 (placas) | Sim (aceita `ENC:`) |
| `DB_UPDATE_TOKEN` | Protege rota admin de migrations | Sim |
| `LOG_LEVEL` / `NODE_ENV` / `PORT` / `UPLOADS_DIR` | Operacionais | Não |

Os moldes são versionados e **não** contêm segredos reais; `deploy/vps/gen-secrets.sh` gera um `.env` com valores frescos.

---

## 4. Kit de deploy (`deploy/vps/`)

Kit para provisionar uma VPS nova e subir o RASTOR de forma repetível (showroom, sem dados reais). Passo a passo humano em `deploy/vps/RUNBOOK.md`.

| Arquivo | O que faz |
|---|---|
| `bootstrap.sh` | Provisiona a VPS (rodar como root, idempotente): apt update/upgrade, Docker Engine + compose plugin, nginx do host + certbot, firewall ufw (22/80/443), cria `/opt/rastor` (`bootstrap.sh:13-46`). |
| `gen-secrets.sh` | Gera o `.env` de produção com segredos frescos via `openssl`: `APP_KEY`, `JWT_SECRET`, `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `DB_UPDATE_TOKEN`, e pergunta o `PLATE_API_TOKEN` (`gen-secrets.sh:21-27`). **Não** sobrescreve `.env` existente (`:14-17`); grava com `chmod 600` (`:49`). |
| `deploy.sh` | Sobe a stack do zero em 6 passos: `docker compose up --build`; espera banco `healthy`; aplica schema com `prisma db push` (container node descartável, `:38-49`); carrega login essencial + `platform_plans` (`:51-61`); regenera hashes bcrypt de super/admin para o formato `$2b$` do Node (`:63-69`); roda `run-seeds.sh`; valida `/api/health` e contagem de users (`:74-78`). |
| `run-seeds.sh` | Popula o **showroom** completo em ordem de dependência (cleanup → seed base → cadastros → ajustes → vendas → funil → agenda → instalador → dunning/payouts/nps/referrals → visual), 15 seeds (`run-seeds.sh:34-49`). Idempotente (cleanup antes do seed). |
| `nginx-painel.rastor.com.br.conf` | Vhost do nginx **do host**: server HTTP 80 que faz `proxy_pass` para `127.0.0.1:8080` com headers `X-Forwarded-*` (`:13-32`). O `certbot --nginx` injeta depois o bloco 443 + redirect 80→443 (`:35-37`). |
| `RUNBOOK.md` | Runbook de migração para VPS nova: DNS, bootstrap, envio do código, segredos, subir stack + showroom, SSL/certbot, validação, switchover e rollback; inclui tabela das 8 armadilhas já tratadas (`RUNBOOK.md:83-94`). |

### Fluxo de deploy resumido

```mermaid
flowchart LR
    B[bootstrap.sh\nDocker+nginx+certbot+ufw] --> C[git clone / scp\npara /opt/rastor]
    C --> G[gen-secrets.sh\n.env com segredos frescos]
    G --> D[deploy.sh\nup --build + prisma db push\n+ login + seeds + healthcheck]
    D --> N[vhost host + certbot\nSSL painel.rastor.com.br]
    N --> V[curl /api/health OK]
```

Pontos de atenção documentados no kit:
- Nome do banco é **fixo** `tracktvo_rastor_v1` (os seeds têm `USE`); não alterar `DB_DATABASE` (`RUNBOOK.md:98`).
- Porta do banco exposta só em loopback; considerar remover o mapeamento em produção (`RUNBOOK.md:99`).
- Login demo (`admin@rastor.com.br`, `super@rastor.com.br`) é público no repo; **trocar após validar** (`RUNBOOK.md:65-66`, `deploy.sh:94`).
- Schema vem de `prisma db push` (superset das 56 tabelas), não do init automático do MariaDB (`deploy.sh:38-49`; RUNBOOK "armadilhas").
- Rollback: a VPS antiga (Contabo) fica intacta até o desligamento; reverter = reapontar o DNS (`RUNBOOK.md:77-79`).
