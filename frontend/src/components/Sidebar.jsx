/* eslint-disable react-hooks/set-state-in-effect, react-refresh/only-export-components --
 * `set-state-in-effect`: abrir a secao do menu que corresponde a rota atual e
 * reagir a NAVEGACAO, e o estado e persistido em localStorage — nao da para
 * derivar no render sem perder a escolha manual de quem fechou uma secao. O
 * `useRef` que guarda o pathname existe exatamente por isso (v6.1.0, a secao
 * que reabria sozinha).
 *
 * `only-export-components`: o arquivo exporta o Sidebar E `rotaLiberada`, a
 * guarda de rota que o Layout usa. As duas leem as MESMAS `tenantSections`, de
 * proposito: enquanto o menu escondia um item por uma lista e a guarda de rota
 * decidia por outra, digitar `/invoices` abria a tela vazia com "Novo" e
 * "Exportar" para o vendedor (26/09/2026). Separar em dois arquivos so para
 * agradar o fast-refresh do modo desenvolvimento e o comeco dessa divergencia
 * de novo, sem efeito nenhum em producao.
 */
import { NavLink, useLocation } from 'react-router-dom'
import { useEffect, useRef, useState, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'

// Icones SVG inline para os titulos de categoria do menu lateral.
// Tracking arredondado, peso 2 - mesma linguagem visual dos KPIs.
const SectionIcon = ({ kind }) => {
  const props = {
    width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  }
  switch (kind) {
    case 'crm':
      return <svg {...props}><circle cx="9" cy="8" r="3.5" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14 20c0-2.5 2-4.5 4.5-4.5S23 17.5 23 20" /></svg>
    case 'dispositivos':
      return <svg {...props}><rect x="6" y="3" width="12" height="18" rx="2" /><circle cx="12" cy="18" r="0.5" fill="currentColor" /></svg>
    case 'cadastros':
      return <svg {...props}><path d="M4 4h16v16H4z" /><path d="M4 9h16M9 4v16" /></svg>
    case 'rastreamento':
      return <svg {...props}><path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></svg>
    case 'operacional':
      return <svg {...props}><path d="M14.7 6.3a4 4 0 0 1 5 5l-9 9a3 3 0 0 1-4.5-4.5l9-9z" /><path d="M3 21l4-4" /></svg>
    case 'financeiro':
      return <svg {...props}><path d="M12 3v18" /><path d="M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H7" /></svg>
    case 'comunicacao':
      return <svg {...props}><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z" /></svg>
    case 'equipe':
      return <svg {...props}><circle cx="12" cy="7" r="3.5" /><path d="M5 21c0-3.5 3-6 7-6s7 2.5 7 6" /></svg>
    case 'gestao':
      return <svg {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.16a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
    case 'gestao-plataforma':
      return <svg {...props}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
    default:
      return <svg {...props}><circle cx="12" cy="12" r="3" /></svg>
  }
}

// Mapa: titulo da categoria -> kind do icone + cor
const SECTION_META = {
  'CRM':                { kind: 'crm', color: 'var(--color-green)' },
  'Dispositivos':       { kind: 'dispositivos', color: 'var(--color-purple)' },
  'Cadastros':          { kind: 'cadastros', color: 'var(--color-indigo)' },
  'Rastreamento':       { kind: 'rastreamento', color: 'var(--color-blue)' },
  'Operacional':        { kind: 'operacional', color: 'var(--color-orange)' },
  'Financeiro':         { kind: 'financeiro', color: 'var(--color-red)' },
  'Comunicação':        { kind: 'comunicacao', color: 'var(--color-teal)' },
  'Equipe':             { kind: 'equipe', color: 'var(--color-pink)' },
  'Fechamentos':        { kind: 'financeiro', color: 'var(--color-pink)' },
  'Gestão':             { kind: 'gestao', color: 'var(--color-cyan, #32ADE6)' },
  'Métricas':           { kind: 'gestao', color: 'var(--color-cyan, #32ADE6)' },
  'Gestao Plataforma':  { kind: 'gestao-plataforma', color: 'var(--color-teal)' },
  'Painel Master':      { kind: 'gestao-plataforma', color: 'var(--color-indigo)' },
}

const adminSections = [
  {
    title: null,
    items: [
      { path: '/admin', icon: 'M', label: 'Painel Master' },
      // Sem titulo de categoria, junto do Dashboard: e a conta de quem esta
      // olhando, e nao um modulo do sistema. Aparece nos DOIS menus porque o
      // segundo fator e de todo perfil — a API nem aceita id de usuario nessas
      // rotas, e cada um so mexe na propria conta.
      { path: '/minha-conta', icon: 'MC', label: 'Minha Conta' },
    ]
  },
  {
    title: 'Gestão',
    items: [
      { path: '/admin/tenants', icon: 'E', label: 'Empresas' },
      { path: '/admin/platform-plans', icon: 'L', label: 'Planos' },
      // "Tabela de Precos" escondia o que a tela faz: e ali que os MODULOS
      // (NF-e, Cobranca, Captura de Notas, Consulta de Placa, WhatsApp, SMS)
      // sao criados e precificados. O menu mostrava "Planos" e mais nada, e o
      // dono procurou os modulos duas vezes sem achar — a capacidade existia,
      // o nome e que nao dizia.
      { path: '/admin/precos', icon: 'TP', label: 'Módulos e Preços' },
      // O vigia diz se algo esta quebrado AGORA; esta tela diz se algo esta
      // piorando. Fica no master porque `job_runs` nao tem tenant_id: o
      // agendador e um so para a instalacao inteira.
      { path: '/admin/observabilidade', icon: 'OB', label: 'Duração dos Workers' },
      // "NF-e (sistema antigo)" SAIU daqui em 14/09/2026, junto com a tela e
      // as rotas: o `nfse-service` passou a ler `tenant_assinaturas`, e com isso
      // aquela tela virou 521 linhas escrevendo em duas tabelas que ninguem le
      // mais. Quem contratasse um pacote por la nao o veria em "Plano e
      // modulos" de empresa nenhuma — codigo morto que parece vivo e pior que
      // codigo faltando (v6.8.6). Hoje o caminho e um so: Modulos e Precos
      // define, e a aba "Plano e modulos" da empresa contrata.
      { path: '/admin/bulk-import', icon: 'IM', label: 'Migrações / Sincronismo' },
      { path: '/admin/migration-api', icon: 'MG', label: 'Migrar API' },
      { path: '/admin/api-docs', icon: 'AP', label: 'API Portal Cliente' },
      // O master ve a trilha de TODAS as empresas, mais as linhas sem empresa
      // (webhook, assinatura por link, login negado) — que nao aparecem para
      // ninguem mais. Ver modules/auditoria/auditoria.routes.ts.
      { path: '/auditoria', icon: 'AD', label: 'Auditoria' },
      // Privacidade SAIU do menu em 26/09/2026, a pedido do dono. A API de LGPD
      // (`/privacidade/*`) continua de pe — ver SEM_TELA_AINDA em
      // rotas-com-tela.test.ts.
      { path: '/info-updates', icon: 'IU', label: 'Info / Updates' },
    ]
  },
]

/**
 * O menu do TECNICO (22/09/2026): so o que ele abre em campo, sem categoria.
 *
 * Antes ele recebia o menu inteiro da empresa — Clientes, Financeiro,
 * Dispositivos — e quase tudo respondia "Perfil sem permissao". Pior: a
 * recusa aparecia como "Nenhum registro", e o tecnico concluia que a empresa
 * nao tinha cliente nenhum. Ordens de Servico vem primeiro porque e a tela
 * inicial dele (ver `SmartDashboard` em App.jsx).
 */
const instaladorSections = [
  {
    title: null,
    items: [
      { path: '/service-orders', icon: 'OS', label: 'Minhas Ordens' },
      { path: '/agenda', icon: 'AG', label: 'Agenda' },
      { path: '/notifications', icon: 'NO', label: 'Notificações' },
      { path: '/minha-conta', icon: 'MC', label: 'Minha Conta' },
    ]
  },
]

/**
 * O menu do VENDEDOR (22/09/2026): o que ele usa na rua, pelo celular.
 *
 * Mesmo defeito do tecnico: recebia o menu inteiro da empresa, e Veiculos,
 * Rastreadores, Faturas, Planos... respondiam "Perfil sem permissao" — ou
 * "Nenhum registro", que ele lia como empresa vazia. Funil vem primeiro
 * porque e a tela inicial dele (ver `SmartDashboard` em App.jsx), e a Tabela
 * de Precos e a lista de planos SO PARA LER: preco quem decide e o admin.
 */
const vendedorSections = [
  {
    title: null,
    items: [
      { path: '/leads', icon: 'LD', label: 'Funil de Vendas' },
      { path: '/clients', icon: 'C', label: 'Clientes' },
      { path: '/plans', icon: 'PL', label: 'Tabela de Preços' },
      { path: '/referrals', icon: 'IX', label: 'Indicações' },
      { path: '/comissoes', icon: 'CM', label: 'Minhas Comissões' },
      { path: '/notifications', icon: 'NO', label: 'Notificações' },
      { path: '/minha-conta', icon: 'MC', label: 'Minha Conta' },
    ]
  },
]

const tenantSections = [
  {
    title: null,
    items: [
      { path: '/', tela: 'dashboard', icon: 'D', label: 'Dashboard' },
      // Sem titulo de categoria, junto do Dashboard: e a conta de quem esta
      // olhando, e nao um modulo do sistema. Aparece nos DOIS menus porque o
      // segundo fator e de todo perfil — a API nem aceita id de usuario nessas
      // rotas, e cada um so mexe na propria conta.
      { path: '/minha-conta', icon: 'MC', label: 'Minha Conta' },
    ]
  },
  {
    title: 'CRM',
    items: [
      { path: '/leads', tela: 'funil', icon: 'LD', label: 'Funil de Vendas' },
      { path: '/referrals', tela: 'indicacoes', icon: 'IX', label: 'Indicações' },
      { path: '/clients', tela: 'clientes', icon: 'C', label: 'Clientes' },
    ]
  },
  {
    title: 'Dispositivos',
    items: [
      { path: '/vehicles', tela: 'veiculos', icon: 'V', label: 'Veículos' },
      { path: '/devices', tela: 'rastreadores', icon: 'DI', label: 'Rastreadores' },
      { path: '/chips', tela: 'chips', icon: 'CH', label: 'Chips' },
      { path: '/vehicle-assembly', tela: 'montagem', icon: 'MT', label: 'Montar Veículo' },
    ]
  },
  {
    title: 'Cadastros',
    items: [
      { path: '/device-models', tela: 'modelos', icon: 'MO', label: 'Modelos' },
      { path: '/fornecedores', tela: 'fornecedores', icon: 'FN', label: 'Fornecedores' },
      { path: '/apns', tela: 'apns', icon: 'AN', label: 'APN' },
      { path: '/operadoras', tela: 'operadoras', icon: 'OP', label: 'Operadoras' },
      { path: '/pacotes-mb', tela: 'pacotes_mb', icon: 'PM', label: 'Pacotes MB' },
      { path: '/tecnologias', tela: 'tecnologias', icon: 'TC', label: 'Tecnologias' },
    ]
  },
  {
    title: 'Rastreamento',
    items: [
      { path: '/tracking', tela: 'mapa', icon: 'MP', label: 'Mapa / Posições' },
      { path: '/sync', icon: 'SY', label: 'Sincronização' },
    ]
  },
  {
    title: 'Operacional',
    items: [
      { path: '/agenda', tela: 'agenda', icon: 'AG', label: 'Agenda Técnicos' },
      { path: '/service-orders', tela: 'ordens', icon: 'OS', label: 'Ordens de Serviço' },
      { path: '/installation-points', tela: 'pontos', icon: 'PI', label: 'Pontos Instalação' },
    ]
  },
  {
    title: 'Financeiro',
    items: [
      { path: '/invoices', tela: 'faturas', icon: 'FA', label: 'Faturas' },
      { path: '/cobrancas', tela: 'cobrancas', icon: 'CO', label: 'Cobranças' },
      // "Cobrança Asaas" (`/billing/asaas`) SAIU do menu em 25/09/2026, a
      // pedido do dono. Ela era a tela do tempo em que o Asaas era o único
      // gateway: um menu com o nome de UM fornecedor, ao lado de "Cobranças",
      // que é a tela genérica — esta pergunta ao backend o que o gateway da
      // empresa sabe fazer (`/cobrancas/gateway`) e serve às cinco
      // integrações. Duas portas para a mesma coisa, e a que tinha nome
      // próprio dava a entender que as outras não tinham tela.
      //
      // A ROTA E A PÁGINA CONTINUAM DE PÉ (`App.jsx`, `pages/Asaas.jsx`): ali
      // ainda moram o saldo da conta Asaas e a reconciliação em lote
      // (`POST /billing/asaas/sync`), que a tela genérica não tem. Tirar o
      // link sem ter para onde mandar quem precisa disso seria esconder a
      // capacidade, não removê-la. Quando houver equivalente genérico, some a
      // rota, a página e o módulo juntos.
      // So para quem CONTRATOU a NFS-e (26/09/2026): e servico opcional, por
      // CNPJ. Ver `modulo` em `soOContratado` e core/modulos-contratados.ts.
      { path: '/fiscal', tela: 'nota_fiscal', modulo: 'nfe', icon: 'NF', label: 'Nota Fiscal' },
      { path: '/dunning', tela: 'regua', icon: 'RC', label: 'Régua de Cobrança' },
      { path: '/reajustes', tela: 'reajuste', icon: 'RJ', label: 'Reajuste Anual' },
      { path: '/expenses', tela: 'despesas', icon: 'DE', label: 'Despesas' },
      { path: '/cashflow', tela: 'fluxo_de_caixa', icon: 'FC', label: 'Fluxo de Caixa' },
    ]
  },
  {
    title: 'Comunicação',
    items: [
      { path: '/whatsapp', icon: 'WA', label: 'WhatsApp' },
      { path: '/whatsapp/massa', icon: 'DM', label: 'Disparo em Massa' },
      { path: '/sms', tela: 'sms', icon: 'SM', label: 'SMS' },
      { path: '/support-tickets', tela: 'suporte', icon: 'SU', label: 'Suporte' },
      { path: '/notifications', tela: 'notificacoes', icon: 'NO', label: 'Notificações' },
      { path: '/nps', tela: 'nps', icon: 'NP', label: 'NPS' },
    ]
  },
  {
    title: 'Equipe',
    items: [
      { path: '/sellers', tela: 'vendedores', icon: 'VE', label: 'Vendedores' },
      { path: '/comissoes', tela: 'comissoes', icon: 'CM', label: 'Comissões' },
      { path: '/installers', tela: 'instaladores', icon: 'IN', label: 'Instaladores' },
      { path: '/indicadores', tela: 'indicadores', icon: 'ID', label: 'Indicadores (parceiros)' },
      { path: '/users', icon: 'US', label: 'Usuários' },
    ]
  },
  {
    title: 'Fechamentos',
    items: [
      { path: '/fechamentos/vendedores', tela: 'fechamentos', icon: 'FV', label: 'Vendedores' },
      { path: '/fechamentos/tecnicos', tela: 'fechamentos',   icon: 'FT', label: 'Técnicos' },
      { path: '/fechamentos/indicadores', tela: 'fechamentos', icon: 'FI', label: 'Indicadores' },
      { path: '/fechamentos/pontos', tela: 'fechamentos',     icon: 'FP', label: 'Pontos' },
    ]
  },
  {
    // "Metricas", e nao "Gestao" (26/09/2026, pedido do dono). So no menu
    // das EMPRESAS: o Painel Master continua com a sua "Gestao".
    title: 'Métricas',
    items: [
      { path: '/strategic', tela: 'estrategico', icon: 'IE', label: 'Indicadores' },
      { path: '/plans', tela: 'planos', icon: 'PL', label: 'Planos' },
      { path: '/contracts', icon: 'CT', label: 'Contratos' },
      { path: '/reports', tela: 'relatorios', icon: 'RE', label: 'Relatórios' },
      { path: '/automations', icon: 'AU', label: 'Automações' },
      { path: '/auditoria', icon: 'AD', label: 'Auditoria' },
      // Privacidade SAIU do menu em 26/09/2026, a pedido do dono. A API de LGPD
      // (`/privacidade/*`) continua de pe — ver SEM_TELA_AINDA em
      // rotas-com-tela.test.ts.
      { path: '/settings', icon: 'CF', label: 'Configurações' },
      { path: '/info-updates', icon: 'IU', label: 'Info / Updates' },
      { path: '/integrations', icon: 'IT', label: 'Integrações' },
      // 'API Portal Cliente' saiu do menu da empresa em 21/08/2026. A pagina
      // documenta a API que aplicativos de rastreamento usam para ler dados
      // financeiros — quem integra por ela e a PLATAFORMA, nao a empresa
      // cliente. Continua em /admin/api-docs para o super_admin.
    ]
  },
]

const iconColors = {
  'D':  'var(--color-blue)',
  'M':  'var(--color-indigo)',
  'E':  'var(--color-teal)',
  'L':  'var(--color-teal)',
  'C':  'var(--color-green)',
  'V':  'var(--color-orange)',
  'CT': 'var(--color-cyan, #32ADE6)',
  'DI': 'var(--color-purple)',
  'CH': 'var(--color-pink)',
  'MO': 'var(--color-indigo)',
  'MT': 'var(--color-green)',
  'PL': 'var(--color-teal)',
  'MP': 'var(--color-blue)',
  'GC': 'var(--color-orange)',
  'SY': 'var(--color-cyan, #32ADE6)',
  'OS': 'var(--color-indigo)',
  'PI': 'var(--color-teal)',
  'FA': 'var(--color-red)',
  'DE': 'var(--color-orange)',
  'FC': 'var(--color-green)',
  'WA': 'var(--color-green)',
  'SU': 'var(--color-purple)',
  'NO': 'var(--color-red)',
  'VE': 'var(--color-pink)',
  'IN': 'var(--color-orange)',
  'US': 'var(--color-blue)',
  'RE': 'var(--color-indigo)',
  'AU': 'var(--color-purple)',
  'CF': 'var(--color-teal)',
  'IT': 'var(--color-blue)',
  'MG': 'var(--color-orange)',
  'IM': 'var(--color-indigo)',
  'AP': 'var(--color-cyan, #32ADE6)',
  'FN': 'var(--color-orange)',
  'AN': 'var(--color-cyan, #32ADE6)',
  'OP': 'var(--color-pink)',
  'PM': 'var(--color-green)',
  'TC': 'var(--color-red)',
  'FV': 'var(--color-pink)',
  'FT': 'var(--color-orange)',
  'IE': 'var(--color-indigo)',
  'LD': 'var(--color-indigo)',
  'RC': 'var(--color-red)',
  'AG': 'var(--color-orange)',
  'NP': 'var(--color-purple)',
  'IX': 'var(--color-green)',
  'IU': 'var(--color-cyan, #32ADE6)',
  'AD': 'var(--color-red)',
  'PV': 'var(--color-purple)',
}

/**
 * UMA categoria aberta por vez (25/09/2026).
 *
 * Antes o estado era um mapa `{ CRM: true, Financeiro: true, Equipe: true }`:
 * cada clique abria mais uma e nenhuma se fechava sozinha. Com tres abertas o
 * menu passava de 30 linhas, o titulo da categoria saia da tela por cima e o
 * filho de uma secao encostava no pai da seguinte — que e exatamente a queixa
 * de "nao da para saber o que e menu e o que e submenu". Guardar o TITULO da
 * aberta, e nao um mapa, torna a regra impossivel de violar: nao existe
 * estado em que duas estejam abertas.
 *
 * Continua valendo o resto: nasce tudo recolhido, a navegacao abre a
 * categoria da rota, e o clique no titulo abre/fecha a mao.
 */
const STORAGE_KEY = 'rastor.sidebar.expanded'

function carregarAberta() {
  try {
    const bruto = localStorage.getItem(STORAGE_KEY)
    if (!bruto) return null
    const valor = JSON.parse(bruto)
    if (typeof valor === 'string') return valor
    // Formato antigo, ainda no navegador de quem ja usava o painel: um mapa
    // com varias abertas. Fica a primeira — abrir tres de uma vez na primeira
    // carga seria justamente o defeito que esta mudanca remove.
    if (valor && typeof valor === 'object') return Object.keys(valor).find((t) => valor[t]) ?? null
    return null
  } catch {
    return null
  }
}

function salvarAberta(titulo) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(titulo))
  } catch {
    // localStorage indisponivel: estado nao persiste, nao quebra
  }
}

/**
 * A categoria dona da rota atual.
 *
 * Usada em DOIS lugares — para abrir a secao ao navegar e para marcar com um
 * ponto o titulo da secao que contem a tela aberta quando ela esta recolhida.
 * O ponto existe por causa do acordeao exclusivo: abrir outra categoria agora
 * ESCONDE o item ativo, e sem nenhuma marca a pessoa perde a referencia de
 * onde esta.
 */
/**
 * O MENU DE QUEM NAO E ADMIN — montado pelas permissoes efetivas.
 *
 * Ate 26/09/2026 so o instalador e o vendedor tinham menu proprio, escrito a
 * mao; financeiro, supervisor e suporte viam o sistema inteiro e levavam 403
 * ao clicar. Agora o menu mostra a tela quando a conta pode VER — o mesmo
 * calculo que a API usa para recusar (`/auth/me` -> `permissoes.efetivas`).
 *
 * Item sem `tela` e administrativo (Usuarios, Configuracoes, Integracoes...):
 * so o admin ve, e nenhuma caixinha libera. Minha Conta e de todo mundo.
 *
 * Com poucos itens, o menu vira uma lista so, sem categorias — como o do
 * tecnico sempre foi: quatro itens espalhados em quatro categorias fazem a
 * pessoa abrir gavetas para achar a propria tela.
 */
const ROTULO_POR_PERFIL = {
  instalador: { '/service-orders': 'Minhas Ordens', '/agenda': 'Minha Agenda' },
  vendedor: { '/plans': 'Tabela de Preços', '/comissoes': 'Minhas Comissões' },
}

function menuPelasPermissoes(sections, efetivas, perfil, isManual) {
  const rotulos = ROTULO_POR_PERFIL[perfil] ?? {}
  const filtradas = sections.map((s) => ({
    ...s,
    items: s.items
      .filter((item) => item.path === '/minha-conta' || (item.tela && (efetivas[item.tela] ?? 'nenhum') !== 'nenhum'))
      .filter((item) => !item.apiOnly || !isManual)
      .map((item) => (rotulos[item.path] ? { ...item, label: rotulos[item.path] } : item)),
  })).filter((s) => s.items.length > 0)

  const total = filtradas.reduce((n, s) => n + s.items.length, 0)
  if (total > 8) return filtradas
  return [{ title: null, items: filtradas.flatMap((s) => s.items) }]
}

/**
 * A tela aberta pelo ENDERECO respeita o mesmo recorte do menu.
 *
 * Esconder o item do menu nao impedia ninguem de digitar `/invoices`: a
 * pagina abria vazia (a API recusa com 403 e nao entrega dado nenhum), mas
 * com "Novo" e "Exportar" na tela — visto em 26/09/2026 entrando como
 * vendedor. Nao vazava, mas ensinava que a tela era dele e so "estava vazia".
 *
 * Mesma regra de `menuPelasPermissoes`, sobre as mesmas `tenantSections`, para
 * o menu e a guarda de rota nunca discordarem. `/` fica de fora: e o painel
 * inicial, que ja redireciona cada perfil para a tela dele.
 */
export function rotaLiberada(user, pathname) {
  if (!user || user.perfil === 'admin' || user.perfil === 'super_admin') return true
  const efetivas = user.permissoes?.efetivas
  if (!efetivas) return true
  if (pathname === '/' || pathname === '/minha-conta') return true
  let melhor = null
  for (const s of tenantSections) {
    for (const item of s.items) {
      if (item.path === '/') continue
      const casa = pathname === item.path || pathname.startsWith(item.path + '/')
      if (casa && (!melhor || item.path.length > melhor.path.length)) melhor = item
    }
  }
  if (!melhor) return true
  if (!melhor.tela) return false
  return (efetivas[melhor.tela] ?? 'nenhum') !== 'nenhum'
}

/**
 * Tira do menu o item de modulo PAGO que a empresa nao contratou (Nota Fiscal).
 *
 * Vale para todo perfil, admin inclusive: nao contratar e decisao da empresa,
 * e o admin e quem mais estranharia um menu com o que ela nao paga. Enquanto
 * o `/auth/me` nao respondeu (`contratados` ausente), o item fica: esconder e
 * mostrar de novo na mesma carga pisca o menu.
 */
function soOContratado(sections, contratados) {
  if (!Array.isArray(contratados)) return sections
  return sections
    .map((s) => ({ ...s, items: s.items.filter((i) => !i.modulo || contratados.includes(i.modulo)) }))
    .filter((s) => s.items.length > 0)
}

function secaoDaRota(sections, pathname) {
  return sections.find((s) =>
    s.title && s.items.some((item) =>
      item.path === '/'
        ? pathname === '/'
        : pathname === item.path || pathname.startsWith(item.path + '/')
    )
  )
}

// `onToggleCompact` NAO entra aqui: quem tem o botao de recolher e a Topbar,
// e a Sidebar recebia a funcao sem nunca chama-la. Prop passada e ignorada e a
// mesma classe de campo que nao faz nada — parece ligado e nao esta.
export default function Sidebar({ open, onClose, compact = false }) {
  const { user } = useAuth()
  const location = useLocation()

  const isSuperAdmin = user?.perfil === 'super_admin'
  const isInstalador = user?.perfil === 'instalador'
  const isVendedor = user?.perfil === 'vendedor'
  const isManual = user?.modo_operacao === 'manual' || !user?.modo_operacao
  const baseSections = isSuperAdmin
    ? adminSections
    : isManual
      ? tenantSections.filter(s => s.title !== 'Rastreamento')
      : tenantSections

  const efetivas = user?.permissoes?.efetivas
  const menuSections = soOContratado(isSuperAdmin
    ? baseSections
    : user?.perfil !== 'admin' && efetivas
      ? menuPelasPermissoes(baseSections, efetivas, user.perfil, isManual)
      // Sessao de antes das permissoes (26/09/2026), ainda sem `/auth/me`:
      // o recorte fixo de sempre, ate a proxima carga trazer as efetivas.
      : isInstalador ? instaladorSections : isVendedor ? vendedorSections
      : baseSections.map(s => ({
          ...s,
          items: s.items.filter(item => !item.apiOnly || !isManual),
        })).filter(s => s.items.length > 0), isSuperAdmin ? undefined : user?.modulos_contratados)

  // Caminhos do menu que tem outro item abaixo deles (ex.: /whatsapp e
  // /whatsapp/massa). Usado no `end` do NavLink.
  const todosOsCaminhos = menuSections.flatMap((sec) => sec.items.map((i) => i.path))
  const caminhosComFilho = new Set(todosOsCaminhos.filter((c) => todosOsCaminhos.some((o) => o !== c && o.startsWith(c + '/'))))

  // Estado: o TITULO da unica categoria aberta, ou null. Ver `carregarAberta`.
  const [aberta, setAberta] = useState(carregarAberta)

  // De qual categoria e a tela que esta aberta agora. Serve para o ponto no
  // titulo recolhido — ver `secaoDaRota`.
  const secaoAtiva = secaoDaRota(menuSections, location.pathname)?.title ?? null

  // Auto-expandir SOMENTE quando a rota MUDA (navegacao). Sem isto, todo
  // render reabriria a categoria da rota atual, conflitando com clique
  // manual de "recolher" (bug: usuario na rota /clients tentava fechar
  // CRM e a propria categoria reabria sozinha em milissegundos).
  const lastPathRef = useRef(null)
  useEffect(() => {
    if (lastPathRef.current === location.pathname) return
    lastPathRef.current = location.pathname
    if (!secaoAtiva) return
    setAberta((atual) => {
      if (atual === secaoAtiva) return atual
      salvarAberta(secaoAtiva)
      return secaoAtiva
    })
  }, [location.pathname, secaoAtiva])

  // Abrir uma FECHA a que estava aberta: o estado nao comporta duas.
  const alternarSecao = useCallback((titulo) => {
    setAberta((atual) => {
      const proxima = atual === titulo ? null : titulo
      salvarAberta(proxima)
      return proxima
    })
  }, [])

  // ESC fecha drawer mobile
  useEffect(() => {
    if (!open) return
    const handler = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, onClose])

  return (
    <>
      {open && <div className="sidebar-overlay" onClick={onClose} aria-hidden="true" />}

      <aside className={`app-sidebar ${open ? 'open' : ''} ${compact ? 'compact' : ''}`}>
        <div className="app-sidebar-logo">
          <img
            src={user?.tenant_logo_url || '/logo-horizontal.svg'}
            alt={user?.tenant_nome || 'RASTOR'}
            className="app-sidebar-logo-img"
            draggable={false}
            onError={(e) => { e.currentTarget.src = '/logo-horizontal.svg' }}
          />
        </div>

        <nav className="app-sidebar-nav">
          {menuSections.map((section, si) => {
            // Categoria sem titulo (Dashboard / Painel Master) sempre visivel.
            // Categorias com titulo: visiveis somente quando expandidas
            // (default recolhido). Em modo compact tudo aparece como icones.
            const isOpen = !section.title || compact || aberta === section.title
            const meta = SECTION_META[section.title] ?? { kind: 'default', color: 'var(--color-blue)' }
            const temAtiva = section.title != null && section.title === secaoAtiva
            return (
              <div
                key={si}
                className="app-sidebar-section"
                style={{ '--secao-cor': meta.color }}
              >
                {section.title && !compact && (
                  <button
                    type="button"
                    className={`app-sidebar-section-title ${isOpen ? 'open' : 'collapsed'} ${temAtiva ? 'com-ativa' : ''}`}
                    onClick={() => alternarSecao(section.title)}
                    aria-expanded={isOpen}
                    aria-controls={`sidebar-section-${si}`}
                  >
                    <span className="app-sidebar-section-titulo">
                      <span className="app-sidebar-section-icon" aria-hidden="true">
                        <SectionIcon kind={meta.kind} />
                      </span>
                      <span>{section.title}</span>
                    </span>
                    {/* O ponto so aparece com a secao RECOLHIDA: aberta, quem
                        diz onde voce esta e a propria linha azul la dentro. */}
                    <span className="app-sidebar-section-marca" aria-hidden="true" />
                    <span className="app-sidebar-section-chevron" aria-hidden="true">›</span>
                  </button>
                )}
                {section.title && compact && (
                  <div className="app-sidebar-section-divider" aria-hidden="true" />
                )}
                {isOpen && (
                  <div
                    id={`sidebar-section-${si}`}
                    /* `aninhado` e o que produz a distincao que faltava: os
                       filhos vivem numa lista agrupada RECUADA, com fundo
                       proprio e um trilho na cor da categoria. Secao sem
                       titulo (Dashboard, Minha Conta) e raiz e nao recua —
                       recuar item que nao tem pai inventaria uma hierarquia
                       que nao existe. */
                    className={`app-sidebar-section-items ${section.title ? 'aninhado' : 'raiz'}`}
                  >
                    {section.items.map((item) => {
                      const itemColor = iconColors[item.icon] || 'var(--color-blue)'
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          // `end` quando outro item do menu mora DENTRO deste caminho:
                          // sem isso, em /whatsapp/massa ficavam acesos "WhatsApp" e
                          // "Disparo em Massa" ao mesmo tempo (visto em 26/09/2026).
                          end={item.path === '/' || item.path === '/admin' || caminhosComFilho.has(item.path)}
                          className={({ isActive }) =>
                            `app-sidebar-item ${isActive ? 'active' : ''}`
                          }
                          onClick={onClose}
                          title={compact ? item.label : undefined}
                          style={{ '--item-color': itemColor }}
                        >
                          <span
                            className="app-sidebar-item-icon"
                            /* Quadrado arredondado, e nao circulo: e o
                               desenho de icone do iOS, e da ao filho uma
                               silhueta diferente da do circulo do topo. */
                            style={{ fontSize: item.icon.length > 1 ? 10 : 13 }}
                          >
                            {item.icon}
                          </span>
                          <span className="app-sidebar-item-label">{item.label}</span>
                        </NavLink>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </nav>

        <div className="app-sidebar-footer">
          {user && (
            <div className="app-sidebar-user" style={{ padding: '8px 12px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {user.nome} &middot; {user.perfil === 'super_admin' ? 'Super Admin' : user.perfil}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
