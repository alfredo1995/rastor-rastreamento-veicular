# RASTOR - Backend Node.js (em migracao do PHP)

Reescrita do backend PHP puro para Node.js + Express 5 + TypeScript.
Em paralelo ao backend PHP existente em `../api/` (que continua atendendo
a producao ate a migracao terminar).

## Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Runtime | Node.js 22 LTS | Suporte ate 2027, desempenho |
| Linguagem | TypeScript 5.7 strict | Type-safety, refactoring seguro |
| Framework HTTP | Express 5 | Padrao da industria, transicao mental do PHP simples |
| ORM | Prisma 5 | Type-safe, introspect do MariaDB existente, migrations |
| Validacao | Zod | Type-safe, integra com Prisma |
| JWT | jose | HS256 nativo, mesma estrutura que PHP `Core\JWT` |
| Hash de senha | bcrypt | Compativel com `password_hash` do PHP |
| Logs | pino + pino-http | JSON estruturado, rapido |
| Testes | Vitest | Rapido, ESM nativo |

## Compatibilidade com o PHP atual

Pontos onde o Node DEVE produzir bytes/saidas identicas ao PHP:

- `core/crypto.ts`: AES-256-CBC com prefixo `ENC:`, mesma derivacao
  de chave a partir de `APP_KEY`. Permite reutilizar `.env` cifrado e
  ler colunas `tenants.api_*` / `tenant_integrations.*` ja gravadas.
- `core/jwt.ts`: HS256, mesmo `JWT_SECRET`, mesmo payload (sub/tenant_id/
  perfil/iat/exp/nbf/jti). Token emitido pelo PHP eh aceito aqui e vice-versa.
- `bcrypt`: PHP usa `$2y$12$...`, lib npm aceita.

Schema do banco eh o mesmo. Nao mexemos em nenhuma tabela. O Prisma so
introspecta com `npm run prisma:pull`.

## Estrutura de pastas

```
backend-node/
├── prisma/
│   └── schema.prisma           # Schema Prisma (introspectado do MariaDB)
├── src/
│   ├── server.ts               # Bootstrap + graceful shutdown
│   ├── app.ts                  # Express setup + middlewares
│   ├── config/
│   │   ├── env.ts              # dotenv + decrypt ENC: + validacao Zod
│   │   ├── database.ts         # PrismaClient singleton
│   ├── core/
│   │   ├── crypto.ts           # AES-256-CBC compat com PHP
│   │   ├── jwt.ts              # HS256 + refresh
│   │   ├── auth-context.ts     # AsyncLocalStorage (Auth::user equiv)
│   │   ├── response.ts         # success/paginated/error helpers
│   ├── middleware/
│   │   ├── auth.ts             # JWT + carrega user
│   │   ├── tenant.ts           # Garantir tenant ativo
│   │   ├── profile.ts          # Permissao por perfil
│   │   ├── error.ts            # Global error handler
│   ├── modules/                # Por dominio
│   │   ├── auth/               # ✓ login/me/logout/refresh
│   │   ├── health/             # ✓ /health, /
│   │   ├── tenants/            # TODO
│   │   ├── clients/            # TODO
│   │   ├── vehicles/           # TODO
│   │   └── ... (37 modulos restantes)
│   ├── services/               # Integracoes externas (Traccar, Asaas, etc)
│   ├── utils/
│   │   └── logger.ts           # pino instance
│   └── types/
│       └── express.d.ts        # Augment Express Request
├── Dockerfile
├── package.json
└── tsconfig.json
```

## Subindo localmente (sem Docker)

```bash
cd backend-node
cp .env.example .env
# Editar .env: DATABASE_URL apontando para o MariaDB
npm install
npm run prisma:generate
npm run dev
```

Acessar: http://localhost:3000/api/

## Subindo via Docker Compose (mais proximo do que vai pra VPS)

Da raiz do projeto:

```bash
cp .env.docker.example .env
docker compose up -d --build
docker compose logs -f api
```

Sobe 3 containers: `rastor-api` (Node), `rastor-db` (MariaDB), `rastor-web` (Nginx
servindo o React + proxy para a API).

Acessar: http://localhost/

## Comandos uteis

```bash
npm run dev               # tsx watch (hot reload)
npm run build             # transpila para dist/
npm run start             # roda dist/server.js
npm run lint              # eslint
npm run format            # prettier
npm run test              # vitest
npm run prisma:pull       # introspeccao do banco para schema.prisma
npm run prisma:generate   # gera o cliente Prisma
```

## Plano de migracao (38 modulos pendentes)

Sessoes futuras vao migrar em lotes tematicos, validando cada um
contra o PHP atual antes de seguir:

| Lote | Modulos | Tamanho est. |
|---|---|---|
| 1 | tenants, users, platform-plans, dashboard | medio |
| 2 | clients (com check-duplicate, history, vehicles, inactivate, reactivate) | grande |
| 3 | vehicles, devices, device-models, vehicle-assembly | medio |
| 4 | service-orders, installation-points, installers, sellers | medio |
| 5 | invoices, expenses, cashflow, plans | medio |
| 6 | tracking, geofences, sync, migration | grande (integracao Traccar) |
| 7 | fornecedores, apns, operadoras, pacotes-mb, tecnologias, chips | pequeno |
| 8 | contracts, support-tickets, notifications, automations | medio |
| 9 | whatsapp, bot, plates | medio (integracoes externas) |
| 10 | client-portal (publico), webhooks, settings, integrations | medio |
| 11 | reports, bulk-import | medio |

Cada lote: criar service + controller + routes + testes basicos +
validar handshake com frontend.

## Decisao sobre dominio (pendente)

Configurado para `mesmo dominio` (`/` + `/api/*`). Quando decidir
por subdominio (api.trackmax.com.br + app.trackmax.com.br), basta
ajustar `docker-compose.yml` e o nginx config.
