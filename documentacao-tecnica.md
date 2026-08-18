# Documentação Técnica — RASTOR

> Gerado em 2026-08-05 · Commit `8ab369d` · **RASTOR**, produto do **TrackMax Hub de Soluções** · Documentos **somente leitura** (não alteram código).

Esta pasta documenta 100% do RASTOR com profundidade para manutenção, correção e evolução **lendo a documentação**, sem reentender o código a cada tarefa. Toda afirmação referencia `arquivo:linha`.

## O que é o RASTOR (em uma frase)

ERP SaaS multi-tenant que **gere a operação de uma empresa de rastreamento veicular** (CRM, vendas, faturamento recorrente, ordens de serviço, contratos, régua de cobrança, NPS, indicação), e que **integra via API** com as plataformas que realmente rastreiam os veículos (Traccar/TrackMax). RASTOR **não** recebe posição de GPS nem decodifica protocolo de rastreador.

## Por onde um dev novo começa

1. **`00-INVENTARIO.md`** — tamanho e forma do sistema (contagens, dois backends).
2. **`01-ARQUITETURA.md`** — visão geral + diagramas de fluxo (cliente → painel → API → banco; e RASTOR ↔ plataforma de rastreamento).
3. Escolha a camada da sua tarefa:
   - Mexer em regra de negócio da API → **`03-BACKEND-NODE.md`** (produção) ou **`02-BACKEND-PHP.md`** (legado).
   - Entender/alterar dados → **`04-BANCO-DE-DADOS.md`**.
   - Consumir/estender endpoints → **`05-API-ENDPOINTS.md`**.
   - Tela do painel → **`06-FRONTEND-WEB.md`** (inclui o mapa tela → endpoint → tabela).
   - App → **`07-MOBILE.md`**.
   - Integração externa (rastreamento, cobrança, WhatsApp) → **`08-INTEGRACOES.md`**.
   - Subir/operar → **`09-INFRAESTRUTURA-DEPLOY.md`**.
   - Compatibilidade e limites de hospedagem → **`10-COMPATIBILIDADES.md`**.
   - Módulos do roadmap (dunning, NPS, indicação, agenda, etc.) → **`11-MODULOS.md`**.

## Índice

| Doc | Conteúdo |
|---|---|
| `00-INVENTARIO.md` | Contagens, metodologia, dois backends |
| `01-ARQUITETURA.md` | Visão geral, topologia, diagramas mermaid |
| `02-BACKEND-PHP.md` | `api/` — micro-framework próprio, controllers, models, rotas |
| `03-BACKEND-NODE.md` | `backend-node/` — módulos, rotas, Prisma, services |
| `04-BANCO-DE-DADOS.md` | Tabelas, relacionamentos, migrations, órfãs |
| `05-API-ENDPOINTS.md` | Todos os endpoints, método, auth, params, consumidor |
| `06-FRONTEND-WEB.md` | Páginas, rotas, componentes, PWA, tela→endpoint→tabela |
| `07-MOBILE.md` | App React Native/Expo |
| `08-INTEGRACOES.md` | Traccar/TrackMax, Asaas, MercadoPago, WhatsApp, SMTP, wdapi2, BrasilAPI, ViaCEP |
| `09-INFRAESTRUTURA-DEPLOY.md` | Docker, nginx, VPS, cPanel, env, deploy |
| `10-COMPATIBILIDADES.md` | Versões, browsers, mobile, plataformas suportadas, limites de hospedagem |
| `11-MODULOS.md` | Fichas dos módulos do roadmap v6.3 |

### Companheiros visuais (já existentes nesta pasta)
- `arquitetura-rastor.html` — mapa de arquitetura navegável (página única).
- `arquitetura-rastor.json` — os mesmos dados, estruturados.

## Convenções desta documentação

- **[FRAMEWORK-PRÓPRIO]** = micro-framework PHP em `api/core/`. **[APLICAÇÃO]** = código de negócio.
- Referências sempre como `caminho/arquivo:linha`.
- Credenciais: citadas apenas como "credencial presente em `<arquivo>:<linha>`", nunca o valor.
- Trechos de código: no máximo assinatura + 3–5 linhas.
- **NÃO DETERMINADO** quando o código não permite concluir.
