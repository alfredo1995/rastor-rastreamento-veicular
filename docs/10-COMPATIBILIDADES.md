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

# 10 — Compatibilidades

Versões, plataformas suportadas, limites de hospedagem e riscos. Toda afirmação referencia `arquivo:linha`. Visão geral em `01-ARQUITETURA.md`.

## Versões por camada

| Camada | Tecnologia | Versão | Onde consta |
|---|---|---|---|
| Backend Node | Node.js | `>=22.0.0` | `backend-node/package.json:51` |
| Backend Node | TypeScript | `^5.7.2` | `backend-node/package.json:47` |
| Backend Node | Express | `^5.0.0` | `backend-node/package.json:24` |
| Backend Node | Prisma / `@prisma/client` | `^5.22.0` | `backend-node/package.json:45`, `:19` |
| Backend Node | Zod | `^3.23.8` | `backend-node/package.json:32` |
| Backend Node | jose (JWT) | `^5.9.6` | `backend-node/package.json:26` |
| Backend Node | bcrypt | `^5.1.1` | `backend-node/package.json:21` |
| Backend Node | nodemailer | `^8.0.7` | `backend-node/package.json:28` |
| Backend Node | undici (HTTP client) | `^6.21.0` | `backend-node/package.json:31` |
| Backend PHP (legado) | PHP | 8.1.33 (LiteSpeed SAPI) | `CLAUDE.md`, `memory/MEMORY.md` |
| Banco | MariaDB | 10.11 | `docker-compose.yml:9`; `memory/MEMORY.md` (10.11.14) |
| Frontend | React / react-dom | `^19.2.0` | `frontend/package.json:14`-`:15` |
| Frontend | Vite | `^7.3.1` | `frontend/package.json:27` |
| Frontend | react-router-dom | `^7.13.1` | `frontend/package.json:16` |
| Frontend | axios | `^1.13.6` | `frontend/package.json:13` |
| Mobile | Expo SDK | `~54.0.33` | `mobile/package.json:17` |
| Mobile | React Native | `0.81.5` | `mobile/package.json:23` |
| Mobile | React | `19.1.0` | `mobile/package.json:20` |
| Mobile | React Navigation (native/drawer/stack) | `^7.x` | `mobile/package.json:13`-`:15` |
| Mobile | TypeScript | `~5.9.2` | `mobile/package.json:29` |

Observação: o React do mobile (`19.1.0`) e o do web (`^19.2.0`) são famílias 19, mas fixados em versões diferentes por projeto; isso é esperado porque o RN 0.81 casa com sua própria versão de React.

## Requisitos de runtime (backend Node)

O boot falha duro se o ambiente estiver mal configurado. `APP_KEY` precisa começar com `base64:` (`backend-node/src/config/env.ts:11`); `DATABASE_URL` e `JWT_SECRET` (mínimo 16 chars) são obrigatórios; o schema Zod valida tudo e faz `process.exit(1)` em falha (`backend-node/src/config/env.ts:20`-`:65`). Valores sensíveis com prefixo `ENC:` (ex.: `JWT_SECRET`, `PLATE_API_TOKEN`) são decifrados com `APP_KEY` no carregamento (`backend-node/src/config/env.ts:52`, `:57`).

Defaults relevantes: `JWT_TTL_MINUTES=60`, `JWT_REFRESH_TTL_MINUTES=2880` (48h), `HTTP_TLS_VERIFY_DEFAULT=true` (`backend-node/src/config/env.ts:29`-`:40`).

## Compatibilidade entre os dois backends

Node e PHP compartilham banco, URLs `/api`, JWT e credenciais cifradas. A camada crypto do Node é AES-256-CBC compatível bit-a-bit com o PHP (golden test citado em `memory/SESSAO.md`), e o `env.ts` decifra os mesmos valores `ENC:` que o PHP gravou. Consequência prática: ao trocar o backend ativo, usuários não precisam logar de novo e credenciais de integração continuam legíveis, desde que a `APP_KEY` seja a mesma. Atenção: `memory/SESSAO.md` registra que **APP_KEY de produção e de dev são diferentes** desde a v5.5.3; valores cifrados para produção precisam ser cifrados com a chave de produção.

## Limitações da hospedagem cPanel (backend PHP legado)

Registradas em `memory/MEMORY.md` (seção "Servidor de Producao"):

- **PHP 8.1.33**, não suporta 8.2+. A escolha de "PHP puro sem framework" veio disso (Laravel 12 foi descartado por incompatibilidade).
- **Funções desabilitadas** (`disable_functions`): `symlink, shell_exec, exec, popen, system, dl, passthru, escapeshellarg, escapeshellcmd`. Não há como disparar processos externos a partir do PHP.
- **Extensões faltando**: `intl` e `sodium` (marcadas como não críticas). Presentes: `pdo_mysql, mbstring, openssl, json, curl, fileinfo, tokenizer, xml, gd, redis, bcmath, zip`.
- **ModSecurity / OWASP CRS** bloqueia nomes de arquivo tipo `*update.php` com parâmetros (403 sem log). Por isso o sistema de migrations foi renomeado para `api/migrations.php` (`memory/SESSAO.md`).

### Impactos de projeto derivados da hospedagem

- **Rate limiting em banco, não em Redis**: sem processo persistente garantido em shared hosting, o rate limit do login e do portal usa tabela no MariaDB (`Core\Security` no PHP; no Node `backend-node/src/core/security.ts`, usado em `client-portal.routes.ts:28`, `:39`).
- **Sem workers nativos**: crons e workers (WhatsApp queue, régua diária) dependem de agendamento externo (host/VPS), não do PHP. Ver pendências em `11-MODULOS.md`.
- **Deploy PHP por ZIP no cPanel File Manager**, enquanto o Node roda em Docker na VPS (`09-INFRAESTRUTURA-DEPLOY.md`).

## Plataformas de rastreamento suportadas via API

O RASTOR integra com **Traccar** (v5 e v6) e **TrackMax**, definidos no catálogo de plataformas do módulo de migração (`backend-node/src/modules/migration/migration.routes.ts:19`, endpoint `GET /migration/platforms` em `:189`). O rastreamento em si é feito por essas plataformas; o RASTOR só consome posições/comandos e envia bloqueio (`disabled: true`) via `TraccarService.safeUpdateDeviceAttrs` (`backend-node/src/modules/dunning/dunning.routes.ts:236`).

### Como o tenant configura

- **Modo de operação**: `tenants.modo_operacao` = `'api'` ou `'manual'`. Em `'manual'`, a sincronização é desabilitada (`backend-node/src/modules/sync/sync.routes.ts:29`).
- **Credenciais**: o `TraccarClientFactory.forTenant(tenantId)` monta um cliente único por tenant, buscando config em ordem de prioridade `tenants.api_*` → `tenant_integrations` → `tracking_accounts` (documentado em `memory/MEMORY.md`, seção integração; uso em `backend-node/src/modules/dunning/dunning.routes.ts:226` e `sync.routes.ts:38`). Credenciais são cifradas em repouso (`ENC:`) e decifradas ao montar o service.
- **TLS**: default `HTTP_TLS_VERIFY_DEFAULT=true`; override por tenant via `tenants.api_verify_tls` para Traccar com certificado self-signed (`memory/MEMORY.md`).

Outras integrações externas (Asaas, MercadoPago, WhatsApp, SMTP, wdapi2 para placas, BrasilAPI/ViaCEP) estão detalhadas em `08-INTEGRACOES.md`. O SMTP por tenant é configurado em `tenant_integrations` tipo `'smtp'` (`backend-node/src/services/email/email-service.ts:2`-`:7`).

## Browsers, mobile e PWA

- **PWA standalone**: manifest, service worker offline (cache-first para assets versionados, network-first para o shell, `/api/*` sempre rede), apple-touch-icon e safe-area insets para iPhone com notch (`CLAUDE.md` seção Frontend; `memory/SESSAO.md` sessão 2026-05-09). Cache de assets depende do hash do Vite.
- **Mobile ready no web**: drawer com overlay+blur em telas `<=768px`, touch targets `>=44pt`, tabelas com scroll horizontal e primeira coluna sticky, modais como sheet fullscreen (`CLAUDE.md`).
- **App nativo**: iOS/Android via Expo, bundle id `com.trackmax.rastor` (`CLAUDE.md`; `mobile/package.json`). Requests sem `Origin` (server-to-server, mobile) passam no CORS por design (`backend-node/src/app.ts:68`).
- **CORS**: allowlist explícita via `CORS_ALLOWED_ORIGINS`; origens fora da lista são rejeitadas (`backend-node/src/app.ts:65`-`:76`, `backend-node/src/config/env.ts:32`). Headers custom aceitos incluem `X-Tenant-Token`, `X-Client-Doc`, `X-DB-Token` (`backend-node/src/app.ts:74`).

## Dependências e riscos

- **Lockfiles**: os três projetos principais têm `package-lock.json` presente (`backend-node/package-lock.json`, `frontend/package-lock.json`, `mobile/package-lock.json`), o que dá builds reproduzíveis. O `tools/package-lock.json` aparece como não versionado no `git status` inicial; **NÃO DETERMINADO** se os locks principais estão de fato commitados ou apenas presentes no working tree (o `git status` inicial não os listava como modificados, o que sugere versionados).
- **Versões em faixa aberta**: quase todas as deps usam `^`/`~`, então patches e minors podem variar entre instalações. Relevante para React 19 (recente) e Vite 7.
- **APP_KEY no repositório**: `memory/SESSAO.md` e `memory/MEMORY.md` registram que a APP_KEY mestra (que decifra todas as credenciais de integração) esteve versionada; rotação e separação da chave do repo são pendências de hardening. Este documento cita a existência, não o valor.
- **PLATE_API_TOKEN**: registrado como vazio no `.env` da VPS e pendente de rotação no wdapi2 (`memory/SESSAO.md`, seção PENDENTE). Consulta de placa fica off até setar.
- **Compatibilidade PHP↔Node**: depende de `APP_KEY` e `JWT_SECRET` idênticos entre os dois backends. Divergência quebra login cruzado e leitura de credenciais cifradas.
- **Dois React 19**: web e mobile em versões 19.x distintas; alinhar em upgrades para evitar divergência de comportamento de componentes compartilhados conceitualmente (não há código React compartilhado fisicamente entre web e mobile).
