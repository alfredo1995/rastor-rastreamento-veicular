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

# 00 — Inventário da Plataforma RASTOR

> Gerado em 2026-08-05 · Commit analisado: `8ab369d` · Plataforma: **RASTOR** (produto do **TrackMax Hub de Soluções**) · Documento **somente leitura**

RASTOR é um **ERP SaaS multi-tenant de gestão para empresas de rastreamento veicular**. Ele **não** faz recepção de GPS nem decodifica protocolos de rastreador; isso é papel das plataformas de rastreamento (Traccar/TrackMax), com as quais o RASTOR **integra via API**. Este inventário mede o que existe neste repositório (`rastor-v1`).

## Metodologia

1. Contagem automatizada de arquivos, linhas, classes e endpoints (este documento).
2. Leitura profunda por área, sempre referenciando `arquivo:linha`.
3. Como RASTOR **não é fork** de nenhum projeto, não há "delta vs upstream". Em vez disso marcamos:
   - **[FRAMEWORK-PRÓPRIO]** — micro-framework PHP em `api/core/` (Router, JWT, ORM, etc.), escrito do zero.
   - **[APLICAÇÃO]** — controllers, models, módulos Node, páginas React (código de negócio).
4. O que não for determinável pelo código é marcado **NÃO DETERMINADO** com o motivo. Nada é inferido/suposto.

## Estado do repositório

- Branch: `master` · Working tree **limpo** (0 arquivos modificados na geração).
- Arquivos versionados: **450**.

## Contagens por camada

### Backend PHP (legado, cPanel) — `api/`
| Item | Qtd |
|---|---|
| Controllers (`api/controllers/*.php`) | 41 |
| Models (`api/models/*.php`) | 16 |
| Classes core [FRAMEWORK-PRÓPRIO] (`api/core/*.php`) | 12 |
| Middlewares (`api/middleware/*.php`) | 3 |
| Services externos (`api/services/**/*.php`) | 5 |
| Arquivos `.php` (total em `api/`) | 85 |
| Linhas `.php` | ~13.443 |
| Arquivos SQL (`api/sql/*.sql`) | 5 |
| Versão declarada | `5.5.4` (`api/index.php`) |

### Backend Node (produção VPS) — `backend-node/`
| Item | Qtd |
|---|---|
| Módulos (`src/modules/*/`) | 48 |
| Arquivos de rota (`*.routes.ts`) | 48 |
| Chamadas de endpoint (`.get/.post/.put/.delete/.patch`) | ~274 |
| Services externos (`src/services/**/*.ts`) | 6 |
| Models Prisma (`prisma/schema.prisma`) | 56 |
| Enums Prisma | 5 |
| Linhas `.ts` (em `src/`) | ~13.104 |
| Versão declarada (`/health`) | `6.0.0-node` |

### Frontend Web (PWA) — `frontend/`
| Item | Qtd |
|---|---|
| Páginas (`src/pages/*.jsx`) | 48 |
| Componentes (`src/components/*.jsx`) | 7 |
| Utils (`src/utils/*`) | 4 |
| Linhas `.jsx`/`.js` | ~14.022 |
| Stack | React 19.2 · Vite 7.3 · react-router-dom 7 |

### Mobile (React Native / Expo) — `mobile/`
| Item | Qtd |
|---|---|
| Arquivos de tela (`src/screens/*.tsx`) | 8 (contendo ~40 telas; várias agrupadas em `listings.tsx`/`placeholders.tsx`) |
| Componentes-base (`src/components/*.tsx`) | 8 |
| Stack | Expo SDK 54 · RN 0.81 · React Navigation 7 |

## Observação sobre os dois backends

O sistema tem **dois backends funcionalmente equivalentes**: o **PHP** (legado, ainda no cPanel em `trackmax.com.br/sistemas/rastor/rastor_v1`) e o **Node** (produção atual em `painel.rastor.com.br`, na VPS). Ambos servem o mesmo frontend, mesmas URLs `/api`, mesmo JWT e mesmo schema de banco. A evolução principal está no Node. Detalhes em `02-BACKEND-PHP.md` e `03-BACKEND-NODE.md`.

## Índice dos documentos

Ver `README.md`.
