# RASTOR

Plataforma de gestão para empresas de rastreamento veicular.

## O que é

O RASTOR é um ERP SaaS multi-tenant que reúne em um só lugar tudo o que uma empresa de rastreamento precisa para operar e crescer. Cobre o ciclo inteiro do negócio: do primeiro contato com o lead até a régua de cobrança automatizada, passando por instalação no campo, monitoramento dos veículos, faturamento recorrente, suporte ao cliente e gestão financeira mensal.

A plataforma é entregue em três frentes: um painel web (PWA pronto para uso em celular), um aplicativo nativo iOS/Android com tela dedicada para o técnico instalador, e uma API REST documentada que pode ser consumida por sistemas externos do cliente final.

## Para quem é

Empresas que vendem rastreamento de veículos como serviço recorrente, sejam carros, motos, caminhões, frotas ou bens pessoais (TAGs Bluetooth). É especialmente útil para operações que tenham vários técnicos no campo, vendedores comissionados, ou times pequenos a médios que querem profissionalizar a gestão sem precisar de equipe interna de TI.

A arquitetura multi-tenant também atende provedores que revendem o sistema para várias empresas de rastreamento ao mesmo tempo, com ambientes isolados, planos diferentes e branding personalizado por empresa.

---

## As quatro alavancas do negócio

Toda empresa de rastreamento ganha ou perde dinheiro em quatro pontos: o quanto consegue **adquirir** clientes novos, o quanto consegue **reter** os atuais, o quanto consegue **entregar** o serviço com custo unitário baixo, e o quanto consegue **cobrar** de forma consistente. O RASTOR foi construído em torno dessas quatro alavancas.

### Adquirir clientes

- **Funil de Vendas em kanban** com 6 estágios (novo, qualificado, proposta, negociação, ganho, perdido). Cada lead carrega origem, valor estimado, vendedor responsável e próxima ação. Conversão de lead em cliente acontece em um clique, com dados já preenchidos.
- **Programa de Indicação** ("Indique e Ganhe"): cada cliente recebe um código único e um link personalizado pronto para compartilhar. Quando alguém indicado preenche o formulário, o lead entra automaticamente no funil vinculado ao indicador, que ganha crédito quando a venda fecha.
- **Análise de canais** com taxa de conversão por origem (Google Ads, Instagram, indicação, telefone, etc.) e por vendedor, para o gestor saber onde investir mais e onde cortar.
- **Cadastro de cliente com auto-preenchimento**: BrasilAPI (consulta CNPJ), ViaCEP (endereço por CEP), validação de duplicidade por CPF/CNPJ e e-mail em tempo real, máscaras automáticas de documento e telefone.
- **Cadastro fictício** para testar fluxos sem comprometer dados reais.

### Reter clientes

- **Pesquisa NPS automática** enviada por WhatsApp sempre que uma ordem de serviço é concluída. O cliente recebe um link único, avalia de 0 a 10 e pode deixar comentário.
- **Painel NPS** com pontuação consolidada, distribuição promotores/neutros/detratores, histograma de respostas e tabela com comentários textuais.
- **Indicadores SaaS estratégicos** que mostram saúde real do negócio: MRR (receita recorrente mensal), ARR, ARPU, LTV, CAC, Payback, Churn nos últimos 3, 6 e 12 meses, e Retention Cohort por mês de cadastro.
- **Histórico de status do cliente**: cada inativação, suspensão, cancelamento ou reativação fica registrada com data, usuário responsável e motivo categorizado (inadimplente, serviços cancelados, outros).
- **Suporte com tickets**: clientes podem abrir chamados, técnicos respondem, fica histórico completo da conversa.

### Entregar serviço com eficiência

- **Agenda de Técnicos** com vista de dia e de semana. O gestor vê todas as OS de cada instalador no calendário, com horário, cliente, endereço e status.
- **Otimização de rota**: com um clique, as OS do dia são reordenadas por proximidade de endereço e ganham horários sequenciais a partir das 08:00. Reduz quilometragem e aumenta o número de instalações por dia.
- **Confirmação D-1** automática: o cliente recebe um WhatsApp de lembrete um dia antes da visita técnica, com horário e nome do técnico.
- **App nativo do instalador**: o técnico abre o aplicativo no celular e vê apenas as OS dele para o dia, sem o ERP completo. Tem acesso ao endereço com link para o Maps, telefone do cliente clicável (ligar ou WhatsApp), checklist de instalação com 11 itens marcáveis, campo de observações e assinatura digital. Iniciar e concluir a OS é direto no app, e a conclusão dispara automaticamente a pesquisa NPS.
- **Vehicle Assembly (Montar Veículo)**: operação única que combina dispositivo, chip e veículo em uma transação só, com validação de IMEI, ICCID e placa.
- **Service Orders detalhadas**: items de peças utilizadas, photos antes/depois, checklist por tipo de serviço, technical history vinculado ao veículo.
- **Pontos de Instalação** cadastrados (oficinas parceiras) com cidade, UF, capacidade e horários de atendimento.
- **Sincronização com plataformas de tracking** (Traccar v5/v6 e TrackMax): posições em tempo real, histórico de rotas com cálculo Haversine, geocercas, comandos remotos (bloqueio engineStop, desbloqueio engineStart, reset, status).

### Cobrar com consistência

- **Régua de Cobrança configurável**: o gestor define até 7 passos da régua, do D-3 (lembrete amigável antes do vencimento) até o D+30 (cancelamento automático), passando por D+1 atraso, D+3 e-mail formal, D+5 último aviso, D+10 bloqueio do rastreador.
- **Disparo real**: WhatsApp via integração com WPPConnect ou Wuzapi, e-mail via SMTP do tenant, bloqueio do rastreador via API do Traccar (define o atributo `disabled=true` no veículo), e atualização do status do cliente para cancelado.
- **Mensagens com variáveis dinâmicas**: o texto de cada passo aceita placeholders como `{cliente_nome}`, `{valor}`, `{vencimento}`, `{numero}` e `{link}` que são substituídos no momento do envio.
- **Log de execuções** com auditoria completa: cada ação ficou registrada, com canal usado, data, status (sucesso, falha, simulado, sem integração) e detalhes textuais. Anti-duplicação garante que a mesma ação não rode duas vezes na mesma fatura.
- **Múltiplos provedores de cobrança**: Asaas, MercadoPago e PayTrackMax simultâneos por tenant. Geração automática de boleto e PIX no momento da fatura.
- **Subscriptions e payment links**: assinaturas recorrentes com renovação automática, links públicos de pagamento, segunda via gerada por demanda.

---

## Funções por área

### CRM e vendas
- Funil de Vendas em kanban com 6 estágios
- Programa de Indicação com landing pública e crédito de recompensa
- Cadastro completo de clientes com BrasilAPI, ViaCEP, máscaras automáticas, validação de duplicidade
- Veículos com consulta automática de placa via wdapi2 (com cache para reduzir custo de API)
- Histórico de status com motivos categorizados
- Coluna "Tipo de cadastro" (completo / fictício)
- Filtros por status (ativos, inativos, suspensos, cancelados, inadimplentes, fictícios)

### Operação no campo
- Ordens de serviço completas (instalação, manutenção, retirada, troca, vistoria, suporte técnico)
- Items de OS, photos antes/depois, checklist por tipo, technical history
- Agenda visual com otimização de rota
- Confirmação D-1 automática por WhatsApp
- App nativo do instalador com checklist e assinatura digital
- Pontos de Instalação cadastrados (rede de oficinas parceiras)
- Vehicle Assembly (montagem unificada)

### Dispositivos e equipamentos
- Cadastro de modelos de rastreador (4G, 2G, satelital, TAG Bluetooth)
- Inventário de IMEI, ICCID, com_chip, fornecedor, valor, lote, contingência
- Fornecedores com CNPJ, contato, telefone, e-mail, site
- Operadoras com tipo (móvel/fixa/MVNO), fornecedor vinculado, tecnologias suportadas (pills)
- APN com usuário/senha vinculada à operadora
- Pacotes de dados (MB) com franquia, valor, periodicidade, vinculados à operadora
- Tecnologias com categoria de Conexão/Dados (CELULAR, SATELITAL, IOT, CELULAR + WIFI)
- Linha completa de TAGs Bluetooth (V1 a V6) com autonomia de até 3 anos, certificação IP67, fixação magnética, formato chaveiro ou cabeada para frota

### Rastreamento
- Mapa de posições em tempo real
- Histórico de rotas com cálculo Haversine
- Geocercas (cercas virtuais) com vinculação por veículo
- Comandos remotos: engineStop (bloqueio), engineStart (desbloqueio), reset, status
- Sincronização com Traccar v5/v6 e TrackMax (groups, devices, positions)
- Position history com retenção configurável

### Financeiro
- Faturas com cobrança automática, segunda via, link de pagamento
- Régua de Cobrança configurável com disparo real (WhatsApp + e-mail + bloqueio do rastreador + cancelamento)
- Despesas em 7 categorias (instalação, comissão, marketing, plataforma, operacional, equipamento, outros)
- Fluxo de caixa consolidado
- Fechamento mensal de comissões a vendedores e pagamentos a técnicos
- Upload de comprovantes e notas fiscais (PDF, PNG, JPG, WebP)
- Subscriptions (assinaturas recorrentes) com renovação automática
- Payment links públicos
- Múltiplos provedores: Asaas, MercadoPago, PayTrackMax

### Comunicação
- WhatsApp integrado com fila de envio, histórico, status (pendente/enviado/erro)
- Bot WhatsApp configurável: texto da mensagem, hora de início e fim de disparo, ativação/desativação
- Webhook público para receber respostas automáticas
- NPS pós-OS automático
- Suporte com tickets, mensagens, anexos, prioridade configurável (baixa/média/alta/urgente)
- Central de notificações com unread count e marcação como lida
- E-mail SMTP plugável por tenant (Gmail, SendGrid, Mailgun)

### Gestão estratégica
- Painel "Indicadores Estratégicos" com MRR, ARR, ARPU, LTV, CAC, Payback, Churn rate (3m/6m/12m), Retention Cohort por mês de cadastro
- Série mês a mês com gráfico de barras de novos vs churn vs MRR fim
- Movimentação detalhada de MRR mês a mês
- Relatórios mensais segmentados em Financeiro, Vendedores, Instalações e Clientes
- Dashboard inicial com 8 cards do roadmap completo, todos clicáveis para drill-down
- Tooltips automáticos em todos os termos técnicos (MRR, LTV, Churn, IMEI, ICCID, BLE, IP67, etc.)

### Equipe
- Sete perfis de usuário (super_admin, admin, financeiro, supervisor, vendedor, instalador, suporte)
- Vendedores com comissão percentual e meta mensal
- Ranking de vendedores com vendas, valor, comissão gerada/paga/pendente, % de meta atingida
- Instaladores com agenda vinculada e valor de instalação configurável
- Fechamento mensal de cada pessoa com lista de comissões/OS, status (pendente, parcial, pago, cancelado), forma de pagamento (PIX, transferência, dinheiro, boleto), ciclo (mensal, quinzenal)
- Anexar comprovante e nota fiscal a cada fechamento

### Contratos
- Templates de contrato com variáveis dinâmicas ({cliente_nome}, {placa}, {valor_mensal}, etc.)
- Editor com painel de variáveis (clique para inserir)
- Visualizador com dados de exemplo
- Analisador automático: contagem de cláusulas, variáveis usadas/não usadas, alertas
- Gerador de checklist técnico a partir das cláusulas
- Exportação para PDF e Excel
- Assinatura digital pública: cliente recebe link único, assina via navegador, registra IP e data
- 4 templates pré-cadastrados: Mensal, Anual (12 meses, 10% desconto), Bienal (24 meses, 20% desconto, comodato), Cortesia (período de teste 30 dias)

### Configurações do tenant
- Dados completos da empresa: nome, fantasia, CNPJ, IE, IM, responsável legal, e-mail, e-mail financeiro, telefone, WhatsApp, site
- Endereço completo: CEP, logradouro, número, complemento, bairro, cidade, UF, país
- Logo white-label (upload PNG/JPG/SVG/WebP)
- Configuração financeira: multa de atraso, juros mensais, dias para bloqueio, dias para notificação
- Chave PIX configurada (4 tipos: CPF, CNPJ, e-mail, telefone, aleatória) com beneficiário
- Templates de texto: contrato padrão, fatura padrão, fatura em atraso, mensagem do bot
- Operacional: timezone (default America/Fortaleza), moeda (default BRL)
- Marketing: Google Analytics ID, Google Tag Manager ID, Facebook Pixel ID, link de afiliado, newsletter ativo

### Multi-tenancy e administração da plataforma
- **Painel Master** (super_admin) com 5 KPIs consolidados (tenants ativos, MRR total, novos do mês, churn, etc.)
- **CRUD de Empresas (Tenants)**: criar, editar, suspender, configurar modo de operação (manual ou via API), DNS personalizado
- **Platform Plans**: 12 planos pré-cadastrados (6 TrackMax + 6 Traccar) com limite de veículos (50 a 2000), valor base e valor por veículo
- **Bulk Import**: importação em lote via planilha CSV/TSV (veículos, clientes, dispositivos, chips), com mapeamento de colunas, verificação de duplicatas, relatório de importados/ignorados/erros
- **Migrar API**: wizard de 4 etapas para puxar dados de plataformas externas (Traccar/TrackMax, ERP antigo) com seleção de tenant destino
- **API Portal Cliente**: documentação interativa com endpoints, exemplos em 5 linguagens (cURL, JavaScript, PHP, Python, Java), fluxo de autenticação, geração de token

### Páginas públicas (sem login)
- Avaliação NPS por link único
- Landing de Indicação com formulário simplificado
- Assinatura digital de contrato (registra IP e data)
- Portal do Cliente API: 6 endpoints públicos para apps de cliente (autenticação por X-Tenant-Token + X-Client-Doc, faturas, segunda via, histórico de pagamentos, assinaturas)

### Automações
- Bloqueio automático por inadimplência configurável (D+N dias)
- Geração automática de faturas recorrentes
- Disparos WhatsApp programados (lembretes, parabéns, promoções)
- 12 automações em 4 canais (Sistema, WhatsApp, SMS, E-mail) configuráveis no painel

---

## Diferenciais técnicos

### Construído para produção
Backend em Node 22 com TypeScript estrito e Prisma 5 sobre MariaDB 10.11. Mais de 60 tabelas modeladas. Deploy em containers Docker numa VPS dedicada, sem dependência de infraestrutura de terceiros para a operação core.

Segurança aplicada em camadas:
- HTTPS via Let's Encrypt
- JWT HS256 nos tokens
- bcrypt com custo 12 em todas as senhas
- Criptografia AES-256-CBC com prefixo `ENC:` em credenciais sensíveis no banco
- WAF inline no nginx (bloqueio de SQL injection, XSS, path traversal, null bytes, PHP wrappers, bad bots)
- Rate limiting no login (5 tentativas/IP/5min, 10/email/15min)
- Rate limiting no portal do cliente (60/IP/5min, 200/token/5min)
- Anti-enumeração de CPF
- Token de portal hasheado SHA-256 (texto plano mostrado uma única vez)
- Scanner de injection runtime em toda requisição
- Audit logs e API logs

### Apresentação visual diferenciada
Design system inspirado no iOS (Cupertino) com pills, cards arredondados, modais sheet, transições suaves. PWA standalone instalável no celular, com service worker para shell offline. Tooltips automáticos em todos os termos técnicos com explicação em português ao passar o mouse. Glossary com 40+ definições integradas.

Apresentação responsiva: drawer com overlay+blur em mobile, touch targets >= 44pt, tabelas com scroll horizontal e primeira coluna sticky, modais sheet fullscreen slide-up, suporte a iPhone com notch (safe-area insets), apple-touch-icon, manifest PWA, theme color por modo claro/escuro.

### Mobile nativo de verdade
App em React Native via Expo com mais de 27 telas portadas, drawer customizado com seções coloridas iguais ao painel web. Perfil instalador entra em um stack simplificado (`InstallerStack`), sem o ERP completo, projetado para uso prático no campo. A mesma API e o mesmo JWT funcionam no web e no mobile. Bundle ID `com.trackmax.rastor` para iOS/Android.

### Aberto a integrações
- **WhatsApp**: WPPConnect e Wuzapi
- **E-mail**: SMTP genérico (Gmail, SendGrid, Mailgun, etc.)
- **Tracking**: Traccar v5 e v6, TrackMax (com TraccarClientFactory que carrega configuração de três fontes priorizadas)
- **Pagamento**: Asaas, MercadoPago, PayTrackMax
- **Marketing**: Google Analytics, Google Tag Manager, Facebook Pixel
- **Consulta de placas**: wdapi2 com cache automático
- **API REST documentada** com autenticação JWT, escopo por perfil de usuário e rate limiting

### Operação 24/7 (em desenvolvimento)
- Worker WhatsApp que processa fila de envio em background (planejado)
- Cron diário da régua de cobrança (planejado)
- Cron mensal de geração de faturas recorrentes (planejado)
- Notificações push para web e mobile (planejado)

---

## Em uma frase

O RASTOR é o ERP completo da empresa de rastreamento veicular: capta o lead, fecha a venda, agenda a instalação, monitora o veículo, fatura mensalmente, dispara cobrança e mede satisfação, em um único sistema integrado.
