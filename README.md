# RASTOR — ERP SaaS para rastreamento veicular
 
Plataforma de gestão multi-tenant para empresas de rastreamento veicular, com API REST, painel web, aplicativo móvel e integrações com serviços externos.

O RASTOR centraliza os processos comerciais, financeiros e operacionais do negócio. **Não é um servidor de telemetria:** a recepção de posições GPS e a interpretação de protocolos de rastreadores são responsabilidades de plataformas externas, como Traccar e TrackMax, integradas via API.
 
## Stack tecnológica 
 
| Camada | Tecnologias |
| --- | --- |
| Backend | Node.js 22, TypeScript 5.7 (strict / ESM), Express 5 |
| Persistência | PostgreSQL 16, Prisma 5.22, migrações SQL versionadas |
| Frontend | React 19, Vite 7, React Router 7, Axios, Leaflet |
| Mobile | React Native 0.81, Expo SDK 54, TypeScript, React Navigation |
| Segurança | JWT (jose), bcrypt, Helmet, CORS, validação Zod |
| Observabilidade | Pino, Pino HTTP, Sentry, health checks e registro de execução dos jobs |
| Qualidade | Vitest, ESLint, análise de complexidade, testes de carga e análise de consultas |
| Infraestrutura | Docker Compose, Nginx, Linux |

## Arquitetura

```mermaid
flowchart LR
    WEB["Painel web<br/>React + Vite"] --> EDGE["Nginx / HTTPS"]
    APP["Aplicativo móvel<br/>React Native + Expo"] --> EDGE
    PORTAL["Portal do cliente"] --> EDGE
    EDGE --> API["API REST<br/>Express + TypeScript"]
    subgraph Backend
        API --> MOD["Módulos de domínio"]
        MOD --> ORM["Prisma"]
        MOD --> INT["Serviços de integração"]
        JOBS["Agendador e workers"] --> MOD
    end
    ORM --> DB[("PostgreSQL 16")]
    INT <--> TRACK["Traccar / TrackMax"]
    INT <--> EXT["Cobrança, fiscal e comunicação"]
```

### Decisões de engenharia

- **Arquitetura modular:** organização da API por domínios de negócio, com routers, serviços e componentes compartilhados. O backend ativo está em `backend-node/`.
- **Multi-tenancy:** dados de negócio associados ao tenant, autenticação e autorização por perfil, com testes específicos de isolamento entre empresas e controle de acesso.
- **Contrato de API:** API REST compartilhada entre painel, aplicativo móvel e portal, validação de entrada e tratamento centralizado de erros.
- **Persistência relacional:** PostgreSQL como banco ativo, modelagem Prisma e deltas SQL para recursos que exigem tratamento específico do banco.
- **Processamento assíncrono:** jobs internos para sincronização, faturamento recorrente, cobranças, notificações e retenção de dados; filas persistidas no banco.
- **Integrações externas:** clientes HTTP e serviços dedicados para plataformas de rastreamento, gateways de pagamento, emissão fiscal e mensageria.
- **Observabilidade:** logs estruturados, monitoramento de erros, indicadores de saúde e registro de resultados das rotinas automatizadas.

## Domínios de negócio

| Domínio | Responsabilidades |
| --- | --- |
| Plataforma e identidade | Empresas, usuários, perfis, permissões e planos SaaS |
| CRM e comercial | Clientes, leads, vendas, fornecedores e indicações |
| Operação veicular | Veículos, rastreadores, chips, instalação, agenda e ordens de serviço |
| Financeiro | Contratos, faturas recorrentes, cobranças, reajustes, despesas e fluxo de caixa |
| Rastreamento | Sincronização de cadastros, posições, eventos e integração com plataformas externas |
| Relacionamento | Portal do cliente, notificações, WhatsApp, suporte e NPS |
| Gestão | Dashboards, relatórios, indicadores, auditoria e automações |

As integrações são configuradas conforme a instalação; a presença de código para um provedor não implica que ele esteja habilitado em produção.

## Estrutura do repositório

```text
backend-node/
├── src/
│   ├── modules/       # Módulos de domínio e rotas
│   ├── config/        # Configuração e persistência
│   ├── middleware/    # Autenticação, autorização e tratamento de erros
│   ├── core/          # Componentes compartilhados
│   ├── services/      # Integrações externas
│   └── workers/       # Agendador e tarefas de negócio
├── prisma/            # Schemas, migrações e seeds
└── tools/             # Ferramentas de análise e testes de carga
frontend/              # Painel web React
mobile/                # Aplicativo React Native / Expo
public/                # Artefatos do build web, versionados
site/                  # Site institucional
docker/                # Configuração de containers e Nginx
deploy/vps/            # Scripts e documentação de implantação
scripts/               # Utilitários operacionais
docs/                  # Documentação técnica
api/                   # Backend PHP legado (referência histórica)
```

## Evolução técnica

- Migração do backend PHP para Node.js, TypeScript, Express e Prisma.
- Migração da persistência de MariaDB para PostgreSQL 16. O PostgreSQL tornou-se o único banco da stack Docker em 28/09/2026.
- Evolução da cobertura de testes, das verificações de segurança, da análise de desempenho e da observabilidade.
- Separação do painel web, aplicativo móvel, API e integrações externas.
- Implantação containerizada, com build do frontend e scripts versionados para atualização e manutenção.

O aplicativo móvel existe no repositório, mas não foi publicado nas lojas segundo a documentação do projeto.

## Desenvolvimento local

**Requisitos:** Git, Node.js >= 22.19.0, npm, Docker com Compose e PostgreSQL 16.

Use exclusivamente dados de desenvolvimento. Configure os arquivos de ambiente a partir dos modelos versionados, com segredos próprios e sem conectar integrações reais.

```bash
git clone https://github.com/alfredo1995/rastor-rastreamento-veicular.git
cd rastor-rastreamento-veicular

cp .env.docker.example .env
# Configure o ambiente local antes de iniciar o banco.
docker compose up -d postgres

cd backend-node
cp .env.example .env
# Configure DB_PROVIDER=postgres, conexão PostgreSQL e segredos locais.
npm install
npx prisma generate --schema prisma/schema.prisma
npx prisma generate --schema prisma/schema.postgres.prisma

npm run db:schema
npm run db:migrar
npm run db:semear
npm run dev
```

Em outro terminal:

```bash
cd frontend
npm install
npm run dev
```

O Vite encaminha as chamadas da API para o backend local. O build de produção do painel é gerado no diretório `public/`, conforme a configuração do Vite.

### Migrações e dados

O bootstrap utiliza o schema PostgreSQL, os deltas SQL versionados e os dados mínimos de desenvolvimento. Preserve a ordem `db:schema → db:migrar → db:semear`: migrações repetíveis reconstroem os recursos que não são representados pelo schema Prisma. O seed de demonstração (`db:semear:demo`) é opcional e destinado a ambientes de teste.

## Qualidade e testes

```bash
cd backend-node

npm run lint
npm run build
npm test
npm run test:coverage
```

A suíte de integração exige um PostgreSQL de teste preparado com schema, migrações e seed. Há testes de autenticação, isolamento de tenant, autorização e fluxos de negócio. O backend também disponibiliza ferramentas de análise de código, carga e consultas SQL. As medições de cobertura e desempenho devem ser obtidas na revisão executada, e não presumidas a partir de números históricos.

## Operação e configuração

- Variáveis de ambiente são validadas com Zod; configuração essencial ausente impede a inicialização.
- A stack Docker utiliza três serviços: API Node.js, servidor web Nginx e PostgreSQL.
- O processo oficial de implantação realiza build, atualização do schema, migrações, seed e verificações.
- O sistema inclui documentação para backup, restauração, atualização e rollback.
- Segredos e dados reais de clientes não devem ser versionados nem utilizados em ambientes de desenvolvimento.

## Documentação técnica

| Referência | Conteúdo |
| --- | --- |
| [Orientação do projeto](docs/ORIENTACAO.md) | Convenções, padrões de implementação e manutenção |
| [Onboarding](docs/ONBOARDING-DEV.md) | Preparação do ambiente de desenvolvimento |
| [Arquitetura](docs/01-ARQUITETURA.md) | Componentes, decisões e evolução da arquitetura |
| [Mapa técnico](docs/arquitetura/arquitetura-rastor.json) | Inventário de dados, endpoints, jobs e integrações |
| [Runbook](deploy/vps/RUNBOOK.md) | Procedimentos operacionais |

Alguns documentos descrevem estados históricos do projeto. Para decisões de implementação, confira sempre os arquivos-fonte e os manifests atuais.

---

**Software proprietário. Todos os direitos reservados.**
