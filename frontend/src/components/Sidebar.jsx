/* eslint-disable react-hooks/set-state-in-effect --
 * Abrir a secao do menu que corresponde a rota atual e reagir a NAVEGACAO, e
 * o estado e persistido em localStorage — nao da para derivar no render sem
 * perder a escolha manual de quem fechou uma secao. O `useRef` que guarda o
 * pathname existe exatamente por isso (v6.1.0, a secao que reabria sozinha).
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
      // Nasceu sem tela em 24/08/2026 e ficou um dia so por `curl`. Um pedido
      // de titular tem prazo legal para ser respondido: nao da para depender
      // de alguem com acesso ao terminal estar disponivel.
      { path: '/privacidade', icon: 'PV', label: 'Privacidade' },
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
      { path: '/', icon: 'D', label: 'Dashboard' },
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
      { path: '/leads', icon: 'LD', label: 'Funil de Vendas' },
      { path: '/referrals', icon: 'IX', label: 'Indicações' },
      { path: '/clients', icon: 'C', label: 'Clientes' },
    ]
  },
  {
    title: 'Dispositivos',
    items: [
      { path: '/vehicles', icon: 'V', label: 'Veículos' },
      { path: '/devices', icon: 'DI', label: 'Rastreadores' },
      { path: '/chips', icon: 'CH', label: 'Chips' },
      { path: '/vehicle-assembly', icon: 'MT', label: 'Montar Veículo' },
    ]
  },
  {
    title: 'Cadastros',
    items: [
      { path: '/device-models', icon: 'MO', label: 'Modelos' },
      { path: '/fornecedores', icon: 'FN', label: 'Fornecedores' },
      { path: '/apns', icon: 'AN', label: 'APN' },
      { path: '/operadoras', icon: 'OP', label: 'Operadoras' },
      { path: '/pacotes-mb', icon: 'PM', label: 'Pacotes MB' },
      { path: '/tecnologias', icon: 'TC', label: 'Tecnologias' },
    ]
  },
  {
    title: 'Rastreamento',
    items: [
      { path: '/tracking', icon: 'MP', label: 'Mapa / Posições' },
      { path: '/sync', icon: 'SY', label: 'Sincronização' },
    ]
  },
  {
    title: 'Operacional',
    items: [
      { path: '/agenda', icon: 'AG', label: 'Agenda Técnicos' },
      { path: '/service-orders', icon: 'OS', label: 'Ordens de Serviço' },
      { path: '/installation-points', icon: 'PI', label: 'Pontos Instalação' },
    ]
  },
  {
    title: 'Financeiro',
    items: [
      { path: '/invoices', icon: 'FA', label: 'Faturas' },
      { path: '/cobrancas', icon: 'CO', label: 'Cobranças' },
      { path: '/billing/asaas', icon: 'AS', label: 'Cobrança Asaas' },
      { path: '/fiscal', icon: 'NF', label: 'Nota Fiscal' },
      { path: '/dunning', icon: 'RC', label: 'Régua de Cobrança' },
      { path: '/reajustes', icon: 'RJ', label: 'Reajuste Anual' },
      { path: '/expenses', icon: 'DE', label: 'Despesas' },
      { path: '/cashflow', icon: 'FC', label: 'Fluxo de Caixa' },
    ]
  },
  {
    title: 'Comunicação',
    items: [
      { path: '/whatsapp', icon: 'WA', label: 'WhatsApp' },
      { path: '/whatsapp/massa', icon: 'DM', label: 'Disparo em Massa' },
      { path: '/sms', icon: 'SM', label: 'SMS' },
      { path: '/support-tickets', icon: 'SU', label: 'Suporte' },
      { path: '/notifications', icon: 'NO', label: 'Notificações' },
      { path: '/nps', icon: 'NP', label: 'NPS' },
    ]
  },
  {
    title: 'Equipe',
    items: [
      { path: '/sellers', icon: 'VE', label: 'Vendedores' },
      { path: '/comissoes', icon: 'CM', label: 'Comissões' },
      { path: '/installers', icon: 'IN', label: 'Instaladores' },
      { path: '/users', icon: 'US', label: 'Usuários' },
    ]
  },
  {
    title: 'Fechamentos',
    items: [
      { path: '/fechamentos/vendedores', icon: 'FV', label: 'Vendedores' },
      { path: '/fechamentos/tecnicos',   icon: 'FT', label: 'Técnicos' },
      { path: '/fechamentos/indicadores', icon: 'FI', label: 'Indicadores' },
      { path: '/fechamentos/pontos',     icon: 'FP', label: 'Pontos' },
    ]
  },
  {
    title: 'Gestão',
    items: [
      { path: '/strategic', icon: 'IE', label: 'Indicadores' },
      { path: '/plans', icon: 'PL', label: 'Planos' },
      { path: '/contracts', icon: 'CT', label: 'Contratos' },
      { path: '/reports', icon: 'RE', label: 'Relatórios' },
      { path: '/automations', icon: 'AU', label: 'Automações' },
      { path: '/auditoria', icon: 'AD', label: 'Auditoria' },
      // Nasceu sem tela em 24/08/2026 e ficou um dia so por `curl`. Um pedido
      // de titular tem prazo legal para ser respondido: nao da para depender
      // de alguem com acesso ao terminal estar disponivel.
      { path: '/privacidade', icon: 'PV', label: 'Privacidade' },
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

// Persistencia do estado de expansao por categoria.
// Default: tudo RECOLHIDO. Auto-expande apenas a categoria da rota ativa.
// Operador clica no titulo para expandir/recolher manualmente.
const STORAGE_KEY = 'rastor.sidebar.expanded'

function loadExpanded() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function saveExpanded(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // localStorage indisponivel: estado nao persiste, nao quebra
  }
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

  const menuSections = isInstalador ? instaladorSections : isVendedor ? vendedorSections : isSuperAdmin
    ? baseSections
    : baseSections.map(s => ({
        ...s,
        items: s.items.filter(item => !item.apiOnly || !isManual),
      })).filter(s => s.items.length > 0)

  // Estado: { [titleCategoria]: true } quando EXPANDIDA. Default = recolhida.
  const [expanded, setExpanded] = useState(loadExpanded)

  // Auto-expandir SOMENTE quando a rota MUDA (navegacao). Sem isto, todo
  // render reabriria a categoria da rota atual, conflitando com clique
  // manual de "recolher" (bug: usuario na rota /clients tentava fechar
  // CRM e a propria categoria reabria sozinha em milissegundos).
  const lastPathRef = useRef(null)
  useEffect(() => {
    if (lastPathRef.current === location.pathname) return
    lastPathRef.current = location.pathname

    const activeSection = menuSections.find(s =>
      s.title && s.items.some(item =>
        item.path === '/'
          ? location.pathname === '/'
          : location.pathname === item.path || location.pathname.startsWith(item.path + '/')
      )
    )
    if (!activeSection) return
    setExpanded(prev => {
      if (prev[activeSection.title]) return prev
      const next = { ...prev, [activeSection.title]: true }
      saveExpanded(next)
      return next
    })
  }, [location.pathname, menuSections])

  const toggleSection = useCallback((title) => {
    setExpanded(prev => {
      const next = { ...prev, [title]: !prev[title] }
      saveExpanded(next)
      return next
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
            const isOpen = !section.title || compact || expanded[section.title] === true
            return (
              <div key={si} className="app-sidebar-section">
                {section.title && !compact && (() => {
                  const meta = SECTION_META[section.title] ?? { kind: 'default', color: 'var(--color-blue)' }
                  return (
                    <button
                      type="button"
                      className={`app-sidebar-section-title ${isOpen ? 'open' : 'collapsed'}`}
                      onClick={() => toggleSection(section.title)}
                      aria-expanded={isOpen}
                      aria-controls={`sidebar-section-${si}`}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                        <span
                          className="app-sidebar-section-icon"
                          aria-hidden="true"
                          style={{ color: meta.color }}
                        >
                          <SectionIcon kind={meta.kind} />
                        </span>
                        <span>{section.title}</span>
                      </span>
                      <span className="app-sidebar-section-chevron" aria-hidden="true">›</span>
                    </button>
                  )
                })()}
                {section.title && compact && (
                  <div className="app-sidebar-section-divider" aria-hidden="true" />
                )}
                {isOpen && (
                  <div id={`sidebar-section-${si}`} className="app-sidebar-section-items">
                    {section.items.map((item) => {
                      const itemColor = iconColors[item.icon] || 'var(--color-blue)'
                      return (
                        <NavLink
                          key={item.path}
                          to={item.path}
                          end={item.path === '/' || item.path === '/admin'}
                          className={({ isActive }) =>
                            `app-sidebar-item ${isActive ? 'active' : ''}`
                          }
                          onClick={onClose}
                          title={compact ? item.label : undefined}
                          style={{ '--item-color': itemColor }}
                        >
                          <span
                            className="app-sidebar-item-icon"
                            style={{
                              width: 26, height: 26, borderRadius: 13,
                              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                              background: itemColor,
                              color: 'white', fontSize: item.icon.length > 1 ? 10 : 13, fontWeight: 700,
                              flexShrink: 0,
                              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.20)',
                            }}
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
