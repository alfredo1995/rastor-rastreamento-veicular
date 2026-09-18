// ============================================================================
// FONTE ÚNICA da área "Info / Updates" (catálogo de recursos + changelog).
// Editar AQUI para adicionar/alterar recurso ou publicar versão. O layout
// (pages/InfoUpdates.jsx) não deve conter dados de recurso.
//
// "nome" = linguagem de cliente (comercial). "tec" = descrição curta do
// recurso mostrada no card. "ref"/"falta" só aparecem no modo Interno.
// Cada recurso tem origem rastreável na documentação (docs/) ou no código.
// ============================================================================

// --- Status possíveis (cor, rótulo, ícone) ---
export const STATUS = {
  IMPLEMENTADO:       { label: 'Implementado',       fg: '#34C759', bg: 'rgba(52,199,89,0.14)',  dot: '●', ic: '✓' },
  PARCIAL:            { label: 'Parcial',             fg: '#FF9500', bg: 'rgba(255,149,0,0.14)',  dot: '●', ic: '◐' },
  EM_DESENVOLVIMENTO: { label: 'Em desenvolvimento',  fg: '#007AFF', bg: 'rgba(0,122,255,0.14)',  dot: '●', ic: '⟳' },
  PLANEJADO:          { label: 'Planejado',           fg: '#8E8E93', bg: 'rgba(142,142,147,0.16)', dot: '○', ic: '◇' },
}
export const STATUS_ORDER = ['IMPLEMENTADO', 'PARCIAL', 'EM_DESENVOLVIMENTO', 'PLANEJADO']

// --- Categorias (adaptadas ao RASTOR, que é gestão e integra com a
//     plataforma de rastreamento; não faz recepção de GPS/vídeo/CAN) ---
export const CATEGORIES = [
  { id: 'crm',         nome: 'CRM e Vendas',            icon: 'CV', color: '#34C759' },
  { id: 'financeiro',  nome: 'Financeiro e Cobrança',   icon: 'FI', color: '#FF3B30' },
  { id: 'operacional', nome: 'Operacional de Campo',    icon: 'OP', color: '#FF9500' },
  { id: 'rastreamento',nome: 'Rastreamento',            icon: 'RA', color: '#007AFF' },
  { id: 'retencao',    nome: 'Retenção e Satisfação',   icon: 'RE', color: '#FF2D55' },
  { id: 'cadastros',   nome: 'Cadastros',               icon: 'CA', color: '#5856D6' },
  { id: 'apps',        nome: 'Aplicativos',             icon: 'AP', color: '#30B0C7' },
  { id: 'integracoes', nome: 'Integrações',             icon: 'IN', color: '#32ADE6' },
  { id: 'gestao',      nome: 'Gestão e Infraestrutura', icon: 'GI', color: '#AF52DE' },
]

// Compatibilidade padrão (a maioria das telas de gestão)
const WEB = { plataformas: 'Web (PWA), Android, iOS', navegadores: 'Chrome, Edge, Safari, Firefox', rastreadores: 'N/A (gestão)' }

// --- Catálogo de recursos ---
export const FEATURES = [
  // ===== CRM e Vendas =====
  { id: 'funil', cat: 'crm', nome: 'Funil de Vendas', status: 'IMPLEMENTADO',
    tec: 'Acompanhe cada oportunidade em um quadro visual, do primeiro contato ao fechamento, e converta um interessado em cliente com um clique.',
    compat: WEB, ref: 'backend-node/src/modules/leads · frontend/src/pages/Leads.jsx · tabela client_leads', atualizado: '2026-05-10' },
  { id: 'clientes', cat: 'crm', nome: 'Cadastro de Clientes', status: 'IMPLEMENTADO',
    tec: 'Cadastro ágil com preenchimento automático de dados por CNPJ e endereço por CEP, aviso de cliente duplicado e máscaras automáticas.',
    compat: WEB, ref: 'frontend/src/pages/Clients.jsx · modules/clients (BrasilAPI/ViaCEP) · tabela clients', atualizado: '2026-05-10' },
  { id: 'indicacao', cat: 'crm', nome: 'Indique e Ganhe', status: 'PARCIAL',
    tec: 'Cada cliente recebe um link exclusivo para indicar novos clientes; a indicação cai direto no funil vinculada a quem indicou.',
    falta: 'A recompensa ainda não vira desconto automático na fatura (hoje é crédito registrado manualmente).',
    compat: WEB, ref: 'modules/referrals · pages/{Referrals,ReferralLanding}.jsx · tabela referrals', atualizado: '2026-05-10' },
  { id: 'vendedores', cat: 'crm', nome: 'Vendedores e Comissões', status: 'IMPLEMENTADO',
    tec: 'Ranking de vendedores e controle de comissões pagas e pendentes.',
    compat: WEB, ref: 'modules/sellers · pages/Sellers.jsx · tabelas seller_sales, seller_commissions', atualizado: '2026-05-10' },

  // ===== Financeiro e Cobrança =====
  { id: 'faturas', cat: 'financeiro', nome: 'Faturamento Recorrente', status: 'IMPLEMENTADO',
    tec: 'Geração de faturas com cobrança automática, baixa de pagamento e controle de vencidas.',
    compat: WEB, ref: 'modules/invoices · pages/Invoices.jsx · integração Asaas · tabela invoices', atualizado: '2026-05-10' },
  { id: 'dunning', cat: 'financeiro', nome: 'Cobrança Automática', status: 'IMPLEMENTADO',
    tec: 'Régua de cobrança do lembrete antes do vencimento ao aviso de suspensão, por WhatsApp ou e-mail, sem esforço manual. Sete passos, de D-3 a D+25.',
    falta: 'O passo de SUSPENSÃO (D+25) nasce desligado, por decisão: ligá-lo corta o rastreamento de quem não pagou. Os avisos funcionam sem ele.',
    compat: WEB, ref: 'modules/dunning · workers/agendador (regua-cobranca 09:00, fila-whatsapp 30s) · tabelas dunning_rules/steps/executions', atualizado: '2026-08-30' },
  { id: 'despesas', cat: 'financeiro', nome: 'Contas a Pagar e Fluxo de Caixa', status: 'IMPLEMENTADO',
    tec: 'Controle de despesas por categoria e visão consolidada do caixa.',
    compat: WEB, ref: 'modules/expenses, modules/cashflow · pages/{Expenses,Cashflow}.jsx', atualizado: '2026-05-10' },
  { id: 'fechamentos', cat: 'financeiro', nome: 'Fechamentos Mensais', status: 'IMPLEMENTADO',
    tec: 'Fechamento mensal de vendedores e técnicos com anexo de comprovante e nota fiscal.',
    compat: WEB, ref: 'modules/payouts · pages/Fechamentos.jsx · tabela payouts', atualizado: '2026-05-10' },

  // ===== Operacional de Campo =====
  { id: 'os', cat: 'operacional', nome: 'Ordens de Serviço', status: 'IMPLEMENTADO',
    tec: 'Ordens de serviço com itens, checklist e fotos, do agendamento à conclusão.',
    compat: WEB, ref: 'modules/service-orders · pages/ServiceOrders.jsx · tabela service_orders', atualizado: '2026-05-10' },
  { id: 'agenda', cat: 'operacional', nome: 'Agenda de Técnicos', status: 'PARCIAL',
    tec: 'Agenda por dia e semana com otimização de rota por região e confirmação prévia com o cliente.',
    falta: 'A confirmação prévia por WhatsApp depende de a empresa ter o canal configurado; o envio em si já é automático.',
    compat: WEB, ref: 'modules/agenda · pages/Agenda.jsx', atualizado: '2026-08-30' },
  { id: 'app-instalador', cat: 'operacional', nome: 'App do Instalador', status: 'PARCIAL',
    tec: 'Aplicativo para o técnico ver as ordens do dia, preencher checklist, colher assinatura e concluir a instalação no local.',
    falta: 'Ainda não publicado nas lojas (roda em ambiente de teste); falta o empacotamento iOS/Android.',
    compat: { plataformas: 'Android, iOS', navegadores: 'N/A', rastreadores: 'N/A' },
    ref: 'mobile/src/screens/Installer* · mobile/src/navigation/InstallerStack.tsx (Expo)', atualizado: '2026-05-10' },
  { id: 'pontos', cat: 'operacional', nome: 'Pontos de Instalação', status: 'IMPLEMENTADO',
    tec: 'Cadastro de pontos e locais de instalação.',
    compat: WEB, ref: 'modules/installation-points · pages/InstallationPoints.jsx', atualizado: '2026-05-09' },

  // ===== Rastreamento =====
  { id: 'sync', cat: 'rastreamento', nome: 'Sincronização com o Rastreamento', status: 'IMPLEMENTADO',
    tec: 'Conecta o RASTOR à plataforma de rastreamento e mantém veículos, dispositivos e posições em sincronia, por empresa.',
    compat: { plataformas: 'Web', navegadores: 'Chrome, Edge, Safari', rastreadores: 'Via plataforma de rastreamento' },
    ref: 'services/tracking/traccar-client-factory.ts · modules/sync · pages/Sync.jsx', atualizado: '2026-05-08' },
  { id: 'montar', cat: 'rastreamento', nome: 'Montagem de Veículo', status: 'IMPLEMENTADO',
    tec: 'Vincula rastreador, chip e veículo em uma única operação guiada.',
    compat: WEB, ref: 'modules/vehicle-assembly · pages/VehicleAssembly.jsx', atualizado: '2026-05-09' },
  { id: 'tracking', cat: 'rastreamento', nome: 'Localização no Mapa', status: 'PARCIAL',
    tec: 'Últimas posições dos veículos em lista e no mapa.',
    falta: 'A chave do serviço de mapa está vazia no ambiente; o mapa só renderiza após configurá-la.',
    compat: WEB, ref: 'frontend/src/pages/Tracking.jsx (chave do mapa vazia :201)', atualizado: '2026-05-09' },
  // O nome deste item era "Bloqueio Remoto do Veículo", e isso é uma promessa
  // de venda que o sistema não cumpre: a régua desliga o dispositivo na
  // plataforma — o cliente para de VER o carro. O carro continua andando.
  // Corte de motor existe em `POST /tracking/command`, sem tela, e não é
  // acionado por régua nenhuma.
  { id: 'bloqueio', cat: 'rastreamento', nome: 'Suspensão do Rastreamento', status: 'PARCIAL',
    tec: 'Suspende e reativa o rastreamento pela régua de cobrança quando o cliente fica inadimplente. Suspende o serviço; não imobiliza o veículo.',
    falta: 'A escrita na plataforma foi liberada; o que continua desligado, por decisão, é o passo da régua que dispara a suspensão. Requer o veículo vinculado à plataforma.',
    compat: { plataformas: 'Web', navegadores: '-', rastreadores: 'Via plataforma de rastreamento' },
    ref: 'services/tracking/traccar-service.ts · modules/dunning (blockClientDevices)', atualizado: '2026-08-30' },
  { id: 'placa', cat: 'rastreamento', nome: 'Consulta de Placa', status: 'PARCIAL',
    tec: 'Preenche dados do veículo a partir da placa, com cache para agilizar cadastro e importação.',
    falta: 'Franquia de 100 consultas por mês sem contratar nada; acima disso depende do pacote. O cache evita repetir a mesma placa.',
    compat: WEB, ref: 'modules/plates (wdapi2) · tabela plate_cache', atualizado: '2026-08-30' },
  // A TELA SAIU EM 18/09/2026, e o catálogo precisa dizer isso.
  //
  // Quem dispara o alerta de cerca é a PLATAFORMA (TrackMax/Traccar), que
  // mantém os próprios vínculos aparelho→cerca; os eventos chegam prontos em
  // `tracking_events`. O cadastro daqui nunca chegou até lá — `geofence_vehicles`
  // era lido e escrito só pela própria tela de CRUD, e nenhuma automação,
  // notificação ou regra o consultava (medido em 31/08/2026,
  // `modules/geofences/geofences.espelho.ts`).
  //
  // Uma tela que cadastra cerca sem cercar nada é pior que nenhuma: ela promete
  // vigilância que não existe. Cerca se cadastra na plataforma.
  { id: 'geocercas', cat: 'rastreamento', nome: 'Cercas Virtuais', status: 'NA PLATAFORMA',
    tec: 'Cercas e alertas ficam na plataforma de rastreamento, que é quem dispara. O RASTOR apenas recebe os eventos (tracking_events) e espelha os vínculos para conferência.',
    compat: WEB, ref: 'plataforma TrackMax/Traccar · modules/geofences (API) · geofences.espelho.ts', atualizado: '2026-09-18' },

  // ===== Retenção e Satisfação =====
  { id: 'nps', cat: 'retencao', nome: 'Pesquisa de Satisfação', status: 'PARCIAL',
    tec: 'Ao concluir um serviço, o cliente recebe um link para avaliar de 0 a 10; o painel mostra a nota geral e os comentários.',
    falta: 'O disparo sai pelo gancho da conclusão da ordem de serviço, e não por agendamento próprio — pesquisa sem atendimento não faz sentido.',
    compat: WEB, ref: 'modules/nps · pages/{Nps,NpsRespond}.jsx · tabela nps_responses', atualizado: '2026-08-30' },
  { id: 'indicadores', cat: 'retencao', nome: 'Indicadores do Negócio', status: 'IMPLEMENTADO',
    tec: 'Receita recorrente, ticket médio, valor do cliente, custo de aquisição, churn e retenção, com evolução mês a mês.',
    compat: WEB, ref: 'endpoint /reports/strategic · pages/Strategic.jsx', atualizado: '2026-05-10' },
  { id: 'historico-status', cat: 'retencao', nome: 'Histórico do Cliente', status: 'IMPLEMENTADO',
    tec: 'Registro de cada mudança de situação do cliente com data, responsável e motivo.',
    compat: WEB, ref: 'tabela client_status_history · modules/clients', atualizado: '2026-03-08' },

  // ===== Cadastros =====
  { id: 'cad-rastreadores', cat: 'cadastros', nome: 'Rastreadores, Chips e Modelos', status: 'IMPLEMENTADO',
    tec: 'Cadastro de dispositivos, chips e modelos, inclusive TAGs Bluetooth com bateria e vida útil.',
    compat: WEB, ref: 'modules/{devices,chips,device-models} · tabelas devices, chips, device_models', atualizado: '2026-05-09' },
  { id: 'cad-telecom', cat: 'cadastros', nome: 'Operadoras e Conectividade', status: 'IMPLEMENTADO',
    tec: 'Cadastro de fornecedores, operadoras, APNs, pacotes de dados e tecnologias.',
    compat: WEB, ref: 'modules/{fornecedores,apns,operadoras,pacotes-mb,tecnologias}', atualizado: '2026-05-09' },
  { id: 'planos', cat: 'cadastros', nome: 'Planos e Contratos', status: 'IMPLEMENTADO',
    tec: 'Planos com periodicidade e tempo de contrato, e modelos de contrato com assinatura digital.',
    compat: WEB, ref: 'modules/{plans,contracts} · pages/{Plans,Contracts}.jsx · tabelas plans, contract_templates, contracts', atualizado: '2026-03-07' },

  // ===== Aplicativos =====
  { id: 'painel-pwa', cat: 'apps', nome: 'Painel Web Instalável', status: 'IMPLEMENTADO',
    tec: 'Painel que instala como aplicativo no celular e no computador, com funcionamento offline básico e visual adaptado ao toque.',
    compat: WEB, ref: 'frontend/ · public/manifest.json · public/sw.js', atualizado: '2026-08-05' },
  { id: 'app-mobile', cat: 'apps', nome: 'Aplicativo Android e iOS', status: 'PARCIAL',
    tec: 'Aplicativo nativo com o painel na palma da mão.',
    falta: 'As telas hoje são principalmente de consulta; faltam edição no app, mapa nativo e notificações. Ainda não publicado nas lojas.',
    compat: { plataformas: 'Android, iOS', navegadores: 'N/A', rastreadores: 'N/A' },
    ref: 'mobile/ (Expo · bundle com.trackmax.rastor)', atualizado: '2026-05-10' },
  { id: 'portal-cliente', cat: 'apps', nome: 'Portal do Cliente', status: 'IMPLEMENTADO',
    tec: 'Área onde o cliente acessa faturas, segunda via de boleto/PIX e histórico de pagamentos com login próprio.',
    compat: WEB, ref: 'modules/client-portal (/portal/*) · docs/API_PORTAL_CLIENTE.md', atualizado: '2026-05-08' },
  { id: 'push', cat: 'apps', nome: 'Notificações Push', status: 'PLANEJADO',
    tec: 'Avisos em tempo real no aplicativo e no painel.',
    falta: 'Ainda não implementado (requer serviço de notificações e registro de dispositivos).',
    compat: { plataformas: 'Android, iOS, Web', navegadores: '-', rastreadores: 'N/A' },
    ref: '—', atualizado: '2026-05-10' },

  // ===== Integrações =====
  { id: 'int-rastreamento', cat: 'integracoes', nome: 'Integração com o Rastreamento', status: 'IMPLEMENTADO',
    tec: 'Conexão com a plataforma de rastreamento (Traccar/TrackMax) para posições, dispositivos, comandos e bloqueio, configurável por empresa.',
    compat: { plataformas: 'Web', navegadores: '-', rastreadores: 'Traccar, TrackMax' },
    ref: 'services/tracking/traccar-client-factory.ts', atualizado: '2026-05-08' },
  { id: 'int-asaas', cat: 'integracoes', nome: 'Cobrança Online (Asaas)', status: 'IMPLEMENTADO',
    tec: 'Emite boleto e PIX, manda o link ao cliente e dá baixa sozinho quando ele paga — sem ninguém conferir extrato.',
    falta: 'Provado de ponta a ponta em 30/08/2026, com o Asaas chamando o painel: baixa recebida, fatura quitada, pagamento gravado. Em produção: 29 cobranças emitidas. O PIX exige a conta aprovada e uma chave criada.',
    compat: WEB, ref: 'services/billing/asaas.ts → modules/cobrancas → webhook /webhooks/payments', atualizado: '2026-08-31' },
  { id: 'int-gateways', cat: 'integracoes', nome: 'Outros meios de pagamento', status: 'PARCIAL',
    tec: 'Além do Asaas, o sistema fala com Efí, Mercado Pago, Cora e Banco Inter pela mesma porta: boleto, PIX, carnê e assinatura, com baixa automática.',
    falta: 'Os quatro têm o adaptador escrito e testado, mas NENHUM jamais falou com a API do respectivo banco — a tradução está provada, os nomes de campo não. O primeiro cliente cobrado por eles é também o primeiro teste. Só o Asaas está exercitado em produção.',
    compat: WEB, ref: 'services/billing/registro.ts (campo exercitado) → modules/cobrancas', atualizado: '2026-08-31' },
  { id: 'int-whatsapp', cat: 'integracoes', nome: 'WhatsApp', status: 'PARCIAL',
    tec: 'Envio de mensagens e atendimento automático, usado por cobrança, satisfação, indicação e agenda.',
    falta: 'O provedor confirma o aceite da mensagem, não a entrega ao destinatário — não há endpoint de status. Queda da conexão só aparece na tentativa de envio.',
    compat: WEB, ref: 'services/whatsapp/whatsapp-service.ts · tabela whatsapp_queue', atualizado: '2026-08-30' },
  { id: 'int-email', cat: 'integracoes', nome: 'E-mail Transacional', status: 'PARCIAL',
    tec: 'Envio de e-mails do sistema com o servidor de e-mail da própria empresa.',
    falta: 'Empresa sem servidor próprio usa o da plataforma. Uma verificação diária abre a conexão de verdade e acusa quando o servidor passa a recusar.',
    compat: WEB, ref: 'services/email/email-service.ts · modules/dunning', atualizado: '2026-08-30' },
  { id: 'int-doc', cat: 'integracoes', nome: 'API para Integração', status: 'IMPLEMENTADO',
    tec: 'Documentação pronta para o cliente integrar seus sistemas ao portal.',
    compat: WEB, ref: 'pages/ApiDocs.jsx · docs/API_PORTAL_CLIENTE.md', atualizado: '2026-05-08' },

  // ===== Gestão e Infraestrutura =====
  { id: 'multitenant', cat: 'gestao', nome: 'Multiempresa e Perfis de Acesso', status: 'IMPLEMENTADO',
    tec: 'Uma plataforma para várias empresas com dados isolados e sete perfis de acesso com permissões próprias.',
    compat: WEB, ref: 'middleware tenant/profile · tabela tenants', atualizado: '2026-05-08' },
  { id: 'seguranca', cat: 'gestao', nome: 'Segurança e Criptografia', status: 'IMPLEMENTADO',
    tec: 'Credenciais criptografadas, proteção contra ataques, login com token e senhas com hash forte.',
    falta: 'O limite de login por IP e por e-mail está ativo. Ele depende de o número de proxies estar certo na configuração — com o valor errado, o mundo inteiro conta como um IP só.',
    compat: WEB, ref: 'api/core/{Crypto,Security}.php · backend-node/src/core', atualizado: '2026-08-30' },
  { id: 'relatorios', cat: 'gestao', nome: 'Relatórios', status: 'IMPLEMENTADO',
    tec: 'Relatórios financeiros, de vendedores, de instalações e de clientes.',
    compat: WEB, ref: 'modules/reports · pages/Reports.jsx', atualizado: '2026-05-10' },
  { id: 'automacoes', cat: 'gestao', nome: 'Automações', status: 'PARCIAL',
    tec: 'Automações em quatro canais (sistema, WhatsApp, SMS e e-mail).',
    falta: 'Parte depende do processador de mensagens e da configuração do canal; sem agendamento, não disparam sozinhas.',
    compat: WEB, ref: 'modules/automations · pages/Automations.jsx', atualizado: '2026-05-10' },
  { id: 'suporte', cat: 'gestao', nome: 'Suporte ao Cliente', status: 'IMPLEMENTADO',
    tec: 'Abertura de chamados, respostas e histórico completo da conversa.',
    compat: WEB, ref: 'modules/support-tickets · pages/SupportTickets.jsx', atualizado: '2026-05-08' },
  { id: 'bulk', cat: 'gestao', nome: 'Importação em Massa', status: 'IMPLEMENTADO',
    tec: 'Importação por planilha de veículos, clientes, dispositivos e chips, com detecção de duplicados.',
    compat: WEB, ref: 'modules/bulk-import · pages/BulkImport.jsx', atualizado: '2026-03-07' },
  { id: 'deploy', cat: 'gestao', nome: 'Infraestrutura em Nuvem', status: 'IMPLEMENTADO',
    tec: 'Ambiente em contêineres com banco, API e servidor web, publicação repetível e HTTPS.',
    compat: { plataformas: 'Servidor (VPS)', navegadores: '-', rastreadores: 'N/A' },
    ref: 'docker-compose.yml · deploy/vps/ · docs/09-INFRAESTRUTURA-DEPLOY.md', atualizado: '2026-08-05' },
  { id: 'video', cat: 'gestao', nome: 'Vídeo Embarcado e Telemetria', status: 'PLANEJADO',
    tec: 'Câmeras embarcadas e telemetria avançada (CAN) são recursos da plataforma de rastreamento; no RASTOR entrariam como visão integrada.',
    falta: 'Sem tela dedicada no RASTOR hoje; depende de definição de integração.',
    compat: { plataformas: '-', navegadores: '-', rastreadores: 'Via plataforma de rastreamento' },
    ref: '— (fora do escopo atual do RASTOR)', atualizado: '2026-08-05' },
]

// --- Changelog (mais recente primeiro) ---
export const CHANGELOG = [
  { versao: 'Deploy em Nuvem + Documentação', data: '2026-08-05', itens: [
    'RASTOR publicado em novo servidor com HTTPS (painel.rastor.com.br).',
    'Documentação técnica completa da plataforma.',
    'Melhorias de responsividade no celular e tablet.',
  ]},
  { versao: 'v6.3.0', data: '2026-05-10', itens: [
    'Indicadores do negócio, Funil de Vendas e Cobrança Automática.',
    'Agenda e App do Instalador, Pesquisa de Satisfação, Indique e Ganhe, Fechamentos.',
    'Novo painel inicial de gestão.',
  ]},
  { versao: 'v6.2.0', data: '2026-05-09', itens: [
    'Aplicativo Android/iOS com o painel completo.',
  ]},
  { versao: 'v6.1.0', data: '2026-05-09', itens: [
    'Painel pronto para uso no celular (instalável) e base do aplicativo.',
  ]},
  { versao: 'v6.0.0', data: '2026-05-08', itens: [
    'Nova geração do sistema, mais rápida, com primeiro deploy em servidor dedicado.',
  ]},
  { versao: 'v5.5', data: '2026-05-07', itens: [
    'Reforço de segurança e da integração com o rastreamento.',
  ]},
  { versao: 'v5.4', data: '2026-03-09', itens: [
    'Cadastros de rastreadores, operadoras, chips e conectividade.',
  ]},
  { versao: 'v5.3', data: '2026-03-08', itens: [
    'Novo cadastro de clientes com preenchimento automático e histórico.',
  ]},
  { versao: 'v5.0', data: '2026-03-07', itens: [
    'Clientes, Planos e Contratos completos, com assinatura digital.',
  ]},
]
