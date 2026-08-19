<img width="1568" height="669" alt="rastor-demonstracao-plataforma" src="https://github.com/user-attachments/assets/c6cf6c11-e74f-4b26-b3f0-42bd862fb4b4" />


# 🛠️ Documentação Técnica — RASTOR

> **Produto do TrackMax Hub de Soluções**  
> 📅 **Gerado em:** 18 de Agosto de 2026 · 🔖 **Commit:** `8ab369d`  
> 📌 *Os documentos desta pasta são de **somente leitura** e servem para orientação técnica sem necessidade de reinterpretar todo o código-fonte.*

---

## 🧭 Comece por aqui

**[`ORIENTACAO.md`](./ORIENTACAO.md)** — as regras de quem mexe neste projeto:
multi-tenant, segredos, banco, testes, commits e publicação. Cada regra traz o
defeito real que a originou. **Leia antes de escrever a primeira linha.**

**[`ONBOARDING-DEV.md`](./ONBOARDING-DEV.md)** — como rodar o projeto local.

**[`revisao-2026-08/`](./revisao-2026-08/)** — a revisão de 19/08/2026:
arquitetura, segurança, banco, repositório, testes e dependências, com prova em
`arquivo:linha`. É onde está a dívida técnica conhecida.

> ⚠️ O índice mais abaixo tem links quebrados e nomes de arquivo defasados.
> Está registrado na revisão e ainda não foi corrigido — confira a pasta antes
> de concluir que um documento não existe.

---

## 💡 O que é o RASTOR?

O **RASTOR** é um **ERP SaaS Multi-tenant** que gerencia a operação completa de empresas de rastreamento veicular (incluindo CRM, vendas, faturamento recorrente, ordens de serviço, contratos, régua de cobrança, NPS e indicações). 

> ⚠️ **Nota:** O RASTOR **não** recebe posições de GPS nem decodifica protocolos de rastreadores diretamente. Ele se integra via API com as plataformas de rastreamento (Traccar / TrackMax).

---

## ⚡ Stack Tecnológica Atual

| Camada | Tecnologias Utilizadas |
| :--- | :--- |
| **Backend** | ![NodeJS](https://img.shields.io/badge/Node.js_22-339933?style=flat&logo=nodedotjs&logoColor=white) ![Express](https://img.shields.io/badge/Express_5-000000?style=flat&logo=express&logoColor=white) ![Prisma](https://img.shields.io/badge/Prisma_ORM-2D3748?style=flat&logo=prisma&logoColor=white) |
| **Frontend Web** | ![React](https://img.shields.io/badge/React_19-61DAFB?style=flat&logo=react&logoColor=black) ![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat&logo=vite&logoColor=white) |
| **Mobile** | ![React Native](https://img.shields.io/badge/React_Native-61DAFB?style=flat&logo=react&logoColor=black) ![Expo](https://img.shields.io/badge/Expo-000000?style=flat&logo=expo&logoColor=white) |
| **Banco de Dados** | ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat&logo=postgresql&logoColor=white) / ![MySQL](https://img.shields.io/badge/MySQL-4479A1?style=flat&logo=mysql&logoColor=white) *(Gerenciado via Prisma)* |

---

## 🚀 Guia de Início Rápido para Desenvolvedores

Se você é novo na equipe, siga este fluxo de leitura:

1. **`00-INVENTARIO.md`** — Entenda a escala do sistema (módulos, volume de código e rotas).
2. **`01-ARQUITETURA.md`** — Visão geral da arquitetura e fluxos de dados:
   - *Cliente → Painel React (Vite) → API Express 5 → Prisma ORM → Banco de Dados*
   - *RASTOR ↔ Plataforma de Rastreamento (Traccar/TrackMax)*
3. **Navegue até a camada de sua tarefa:**
   - ⚙️ **Regras de Negócio e API:** [`02-BACKEND-NODE.md`](./02-BACKEND-NODE.md)
   - 🗄️ **Modelagem de Dados e Schema:** [`03-BANCO-DE-DADOS.md`](./03-BANCO-DE-DADOS.md)
   - 📡 **Endpoints e Contratos:** [`04-API-ENDPOINTS.md`](./04-API-ENDPOINTS.md)
   - 💻 **Interface Web (UI/UX):** [`05-FRONTEND-WEB.md`](./05-FRONTEND-WEB.md)
   - 📱 **Aplicativo Mobile:** [`06-MOBILE.md`](./06-MOBILE.md)
   - 🔌 **Integrações de Terceiros:** [`07-INTEGRACOES.md`](./07-INTEGRACOES.md)
   - 🐳 **Deploy e Infraestrutura:** [`08-INFRAESTRUTURA-DEPLOY.md`](./08-INFRAESTRUTURA-DEPLOY.md)

---

## 📚 Índice de Documentos

| Documento | Descrição |
| :--- | :--- |
| [`00-INVENTARIO.md`](./00-INVENTARIO.md) | Mapeamento numérico, inventário de rotas, componentes e metodologias. |
| [`01-ARQUITETURA.md`](./01-ARQUITETURA.md) | Visão geral, topologia do sistema e diagramas Mermaid. |
| [`02-BACKEND-NODE.md`](./02-BACKEND-NODE.md) | Estrutura da API (`backend/`), Node 22, Express 5, Middlewares, Services e Controllers. |
| [`03-BANCO-DE-DADOS.md`](./03-BANCO-DE-DADOS.md) | `schema.prisma`, relacionamentos, migrations, seeders e regras de integridade. |
| [`04-API-ENDPOINTS.md`](./04-API-ENDPOINTS.md) | Catálogo de endpoints REST, métodos HTTP, autenticação JWT, DTOs e validações. |
| [`05-FRONTEND-WEB.md`](./05-FRONTEND-WEB.md) | Aplicação `frontend/` em React 19 + Vite, hooks, gerenciamento de estado e PWA. |
| [`06-MOBILE.md`](./06-MOBILE.md) | Aplicação React Native / Expo para Android e iOS. |
| [`07-INTEGRACOES.md`](./07-INTEGRACOES.md) | Traccar, TrackMax, Asaas, MercadoPago, WhatsApp API, SMTP, ViaCEP e BrasilAPI. |
| [`08-INFRAESTRUTURA-DEPLOY.md`](./08-INFRAESTRUTURA-DEPLOY.md) | Containers Docker, Nginx, CI/CD, variáveis de ambiente e runtime Node 22. |
| [`09-COMPATIBILIDADES.md`](./09-COMPATIBILIDADES.md) | Requisitos de versão, navegadores homologados e suporte mobile. |
| [`10-MODULOS.md`](./10-MODULOS.md) | Detalhamento dos módulos funcionais e roadmap v6.3. |

### 🎨 Recursos Visuais
- 🗺️ [`arquitetura-rastor.html`](./arquitetura-rastor.html) — Mapa interativo de arquitetura.
- 📊 [`arquitetura-rastor.json`](./arquitetura-rastor.json) — Dados estruturados da arquitetura.

---

## 📐 Convenções da Documentação

- **`[EXPRESS-ROUTER]`** — Define arquivos de roteamento e middlewares do Express 5 em `backend/src/routes/`.
- **`[PRISMA-SERVICE]`** — Indica uso de modelos, schemas e consultas via Prisma Client em `prisma/schema.prisma`.
- **`[REACT-HOOK]`** — Refere-se a hooks customizados ou novidades do React 19 no frontend.
- **Referências de Código:** Utilizam sempre a notação `caminho/arquivo:linha` (ex: `backend/src/services/auth.ts:42`).
- **Segurança:** Credenciais são tratadas como referências de variáveis de ambiente (`process.env.VAR`), nunca como valores legíveis.
- **`NÃO DETERMINADO`:** Utilizado para indicar trechos sem evidência explícita no código.
