import { useState, useEffect } from 'react'
import api from '../services/api'

const timezones = [
  { value: 'Etc/GMT+12', label: 'GMT-12:00' },
  { value: 'Etc/GMT+11', label: 'GMT-11:00' },
  { value: 'Etc/GMT+10', label: 'GMT-10:00 (Havaí)' },
  { value: 'Etc/GMT+9', label: 'GMT-09:00 (Alasca)' },
  { value: 'Etc/GMT+8', label: 'GMT-08:00 (Pacífico EUA)' },
  { value: 'Etc/GMT+7', label: 'GMT-07:00 (Montanha EUA)' },
  { value: 'Etc/GMT+6', label: 'GMT-06:00 (Central EUA)' },
  { value: 'America/Manaus', label: 'GMT-04:00 (Manaus, Amazonas)' },
  { value: 'America/Cuiaba', label: 'GMT-04:00 (Cuiabá, Mato Grosso)' },
  { value: 'America/Sao_Paulo', label: 'GMT-03:00 (Brasília, São Paulo)' },
  { value: 'America/Fortaleza', label: 'GMT-03:00 (Fortaleza, Nordeste)' },
  { value: 'America/Recife', label: 'GMT-03:00 (Recife, Pernambuco)' },
  { value: 'America/Belem', label: 'GMT-03:00 (Belém, Pará)' },
  { value: 'America/Bahia', label: 'GMT-03:00 (Salvador, Bahia)' },
  { value: 'America/Argentina/Buenos_Aires', label: 'GMT-03:00 (Buenos Aires)' },
  { value: 'America/Noronha', label: 'GMT-02:00 (Fernando de Noronha)' },
  { value: 'Etc/GMT+1', label: 'GMT-01:00 (Açores)' },
  { value: 'Etc/GMT', label: 'GMT+00:00 (Londres, Lisboa)' },
  { value: 'Etc/GMT-1', label: 'GMT+01:00 (Paris, Berlim)' },
  { value: 'Etc/GMT-2', label: 'GMT+02:00 (Cairo, Atenas)' },
  { value: 'Etc/GMT-3', label: 'GMT+03:00 (Moscou, Riad)' },
  { value: 'Etc/GMT-4', label: 'GMT+04:00 (Dubai)' },
  { value: 'Etc/GMT-5', label: 'GMT+05:00 (Islamabad)' },
  { value: 'Etc/GMT-6', label: 'GMT+06:00 (Dacca)' },
  { value: 'Etc/GMT-7', label: 'GMT+07:00 (Bangkok)' },
  { value: 'Etc/GMT-8', label: 'GMT+08:00 (Pequim, Singapura)' },
  { value: 'Etc/GMT-9', label: 'GMT+09:00 (Tóquio, Seul)' },
  { value: 'Etc/GMT-10', label: 'GMT+10:00 (Sydney)' },
  { value: 'Etc/GMT-11', label: 'GMT+11:00 (Ilhas Salomão)' },
  { value: 'Etc/GMT-12', label: 'GMT+12:00 (Auckland)' },
]

const ufOptions = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
]

export default function Settings() {
  const [settings, setSettings] = useState({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    api.get('/settings')
      .then(res => setSettings(res.data.data || {}))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  async function handleSave(e) {
    e.preventDefault()
    setSaving(true)
    setMsg('')
    try {
      await api.put('/settings', settings)
      setMsg('Configurações salvas com sucesso!')
    } catch (err) {
      setMsg(err.response?.data?.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  function handleField(key, value) {
    setSettings(prev => ({ ...prev, [key]: value }))
  }

  function formatCNPJ(v) {
    const n = (v || '').replace(/\D/g, '').substring(0, 14)
    if (n.length <= 2) return n
    if (n.length <= 5) return n.replace(/(\d{2})(\d+)/, '$1.$2')
    if (n.length <= 8) return n.replace(/(\d{2})(\d{3})(\d+)/, '$1.$2.$3')
    if (n.length <= 12) return n.replace(/(\d{2})(\d{3})(\d{3})(\d+)/, '$1.$2.$3/$4')
    return n.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d+)/, '$1.$2.$3/$4-$5')
  }

  function formatCPF(v) {
    const n = (v || '').replace(/\D/g, '').substring(0, 11)
    if (n.length <= 3) return n
    if (n.length <= 6) return n.replace(/(\d{3})(\d+)/, '$1.$2')
    if (n.length <= 9) return n.replace(/(\d{3})(\d{3})(\d+)/, '$1.$2.$3')
    return n.replace(/(\d{3})(\d{3})(\d{3})(\d+)/, '$1.$2.$3-$4')
  }

  function formatPhone(v) {
    const n = (v || '').replace(/\D/g, '').substring(0, 11)
    if (n.length <= 2) return n
    if (n.length <= 6) return n.replace(/(\d{2})(\d+)/, '($1) $2')
    if (n.length <= 10) return n.replace(/(\d{2})(\d{4})(\d+)/, '($1) $2-$3')
    return n.replace(/(\d{2})(\d{5})(\d+)/, '($1) $2-$3')
  }

  function formatCEP(v) {
    const n = (v || '').replace(/\D/g, '').substring(0, 8)
    if (n.length <= 5) return n
    return n.replace(/(\d{5})(\d+)/, '$1-$2')
  }

  async function lookupCEP() {
    const cep = (settings.empresa_cep || '').replace(/\D/g, '')
    if (cep.length !== 8) return
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`)
      const data = await res.json()
      if (!data.erro) {
        setSettings(prev => ({
          ...prev,
          empresa_endereco: data.logradouro || prev.empresa_endereco || '',
          empresa_bairro: data.bairro || prev.empresa_bairro || '',
          empresa_cidade: data.localidade || prev.empresa_cidade || '',
          empresa_uf: data.uf || prev.empresa_uf || '',
        }))
      }
    } catch (err) {
      // Consulta de CEP/CNPJ e conveniencia: falhando, o usuario preenche a
      // mao. Mas o campo ficar em branco sem explicacao confunde.
      console.warn('consulta externa de endereco/empresa falhou', err)
    }
  }

  async function lookupCNPJ() {
    const cnpj = (settings.empresa_cnpj || '').replace(/\D/g, '')
    if (cnpj.length !== 14) return
    try {
      const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`)
      const data = await res.json()
      if (data.razao_social) {
        setSettings(prev => ({
          ...prev,
          empresa_nome: data.razao_social || prev.empresa_nome || '',
          empresa_nome_fantasia: data.nome_fantasia || prev.empresa_nome_fantasia || '',
          empresa_cep: data.cep ? formatCEP(data.cep) : prev.empresa_cep || '',
          empresa_endereco: data.logradouro || prev.empresa_endereco || '',
          empresa_numero: data.numero || prev.empresa_numero || '',
          empresa_complemento: data.complemento || prev.empresa_complemento || '',
          empresa_bairro: data.bairro || prev.empresa_bairro || '',
          empresa_cidade: data.municipio || prev.empresa_cidade || '',
          empresa_uf: data.uf || prev.empresa_uf || '',
          empresa_telefone: data.ddd_telefone_1 ? formatPhone(data.ddd_telefone_1) : prev.empresa_telefone || '',
          empresa_email: data.email || prev.empresa_email || '',
        }))
      }
    } catch (err) {
      // Consulta de CEP/CNPJ e conveniencia: falhando, o usuario preenche a
      // mao. Mas o campo ficar em branco sem explicacao confunde.
      console.warn('consulta externa de endereco/empresa falhou', err)
    }
  }

  if (loading) {
    return (
      <div>
        <h1 className="app-page-title">Configurações</h1>
        <div className="ios-loading"><div className="ios-spinner" /></div>
      </div>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <h1 className="app-page-title" style={{ marginBottom: 0 }}>Configurações</h1>
        <button className="ios-btn ios-btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Salvando...' : 'Salvar Configurações'}
        </button>
      </div>

      {msg && (
        <div style={{
          padding: '12px 16px', marginBottom: 16, borderRadius: 10, fontSize: 14, fontWeight: 500,
          background: msg.includes('Erro') ? 'rgba(255,59,48,0.08)' : 'rgba(52,199,89,0.08)',
          color: msg.includes('Erro') ? 'var(--color-red)' : 'var(--color-green)',
        }}>
          {msg}
        </div>
      )}

      <form onSubmit={handleSave}>

        {/* ======== DASHBOARD - WIDGETS VISIVEIS ======== */}
        <DashboardWidgetsAdmin />

        {/* ======== MINHA EMPRESA ======== */}
        <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Minha Empresa</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            Dados utilizados em cobranças, contratos, notificações, newsletter e relatórios.
          </div>

          <div className="ios-list-header">Identificação</div>
          <div className="ios-list">
            <div className="ios-form-row" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ minWidth: 120 }}>CNPJ</label>
              <input type="text" placeholder="00.000.000/0000-00" value={formatCNPJ(settings.empresa_cnpj)} onChange={e => handleField('empresa_cnpj', e.target.value.replace(/\D/g, ''))} style={{ flex: 1 }} maxLength={18} />
              <button type="button" className="ios-btn ios-btn-secondary ios-btn-sm" onClick={lookupCNPJ} style={{ whiteSpace: 'nowrap' }}>Consultar</button>
            </div>
            <div className="ios-form-row">
              <label>Razão Social</label>
              <input type="text" placeholder="Nome da empresa" value={settings.empresa_nome || ''} onChange={e => handleField('empresa_nome', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Nome Fantasia</label>
              <input type="text" placeholder="Nome fantasia" value={settings.empresa_nome_fantasia || ''} onChange={e => handleField('empresa_nome_fantasia', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Inscrição Estadual</label>
              <input type="text" placeholder="IE" value={settings.empresa_ie || ''} onChange={e => handleField('empresa_ie', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Inscrição Municipal</label>
              <input type="text" placeholder="IM" value={settings.empresa_im || ''} onChange={e => handleField('empresa_im', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>CPF Responsável</label>
              <input type="text" placeholder="000.000.000-00" value={formatCPF(settings.empresa_cpf_responsavel)} onChange={e => handleField('empresa_cpf_responsavel', e.target.value.replace(/\D/g, ''))} maxLength={14} />
            </div>
            <div className="ios-form-row">
              <label>Nome Responsável</label>
              <input type="text" placeholder="Nome completo" value={settings.empresa_responsavel || ''} onChange={e => handleField('empresa_responsavel', e.target.value)} />
            </div>
          </div>

          <div className="ios-list-header" style={{ marginTop: 16 }}>Contato</div>
          <div className="ios-list">
            <div className="ios-form-row">
              <label>E-mail Principal</label>
              <input type="email" placeholder="contato@empresa.com.br" value={settings.empresa_email || ''} onChange={e => handleField('empresa_email', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>E-mail Financeiro</label>
              <input type="email" placeholder="financeiro@empresa.com.br" value={settings.empresa_email_financeiro || ''} onChange={e => handleField('empresa_email_financeiro', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Telefone</label>
              <input type="text" placeholder="(00) 0000-0000" value={formatPhone(settings.empresa_telefone)} onChange={e => handleField('empresa_telefone', e.target.value.replace(/\D/g, ''))} maxLength={15} />
            </div>
            <div className="ios-form-row">
              <label>WhatsApp</label>
              <input type="text" placeholder="(00) 00000-0000" value={formatPhone(settings.empresa_whatsapp)} onChange={e => handleField('empresa_whatsapp', e.target.value.replace(/\D/g, ''))} maxLength={15} />
            </div>
            <div className="ios-form-row">
              <label>Site / URL</label>
              <input type="url" placeholder="https://www.empresa.com.br" value={settings.empresa_site || ''} onChange={e => handleField('empresa_site', e.target.value)} />
            </div>
          </div>

          <div className="ios-list-header" style={{ marginTop: 16 }}>Endereço</div>
          <div className="ios-list">
            <div className="ios-form-row" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ minWidth: 120 }}>CEP</label>
              <input type="text" placeholder="00000-000" value={formatCEP(settings.empresa_cep)} onChange={e => handleField('empresa_cep', e.target.value.replace(/\D/g, ''))} maxLength={9} style={{ flex: 1 }} />
              <button type="button" className="ios-btn ios-btn-secondary ios-btn-sm" onClick={lookupCEP} style={{ whiteSpace: 'nowrap' }}>Buscar CEP</button>
            </div>
            <div className="ios-form-row">
              <label>Endereço</label>
              <input type="text" placeholder="Rua, Avenida..." value={settings.empresa_endereco || ''} onChange={e => handleField('empresa_endereco', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Número</label>
              <input type="text" placeholder="Nº" value={settings.empresa_numero || ''} onChange={e => handleField('empresa_numero', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Complemento</label>
              <input type="text" placeholder="Sala, Andar..." value={settings.empresa_complemento || ''} onChange={e => handleField('empresa_complemento', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Bairro</label>
              <input type="text" placeholder="Bairro" value={settings.empresa_bairro || ''} onChange={e => handleField('empresa_bairro', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Cidade</label>
              <input type="text" placeholder="Cidade" value={settings.empresa_cidade || ''} onChange={e => handleField('empresa_cidade', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>UF</label>
              <select value={settings.empresa_uf || ''} onChange={e => handleField('empresa_uf', e.target.value)}>
                <option value="">Selecione</option>
                {ufOptions.map(uf => <option key={uf} value={uf}>{uf}</option>)}
              </select>
            </div>
            <div className="ios-form-row">
              <label>País</label>
              <input type="text" placeholder="Brasil" value={settings.empresa_pais || 'Brasil'} onChange={e => handleField('empresa_pais', e.target.value)} />
            </div>
          </div>

          <div className="ios-list-header" style={{ marginTop: 16 }}>Logo e Identidade</div>
          <div className="ios-list">
            <LogoUploader settings={settings} onChange={(url) => setSettings(s => ({ ...s, empresa_logo_url: url }))} />
            <div className="ios-form-row">
              <label>URL do Logo (alternativo)</label>
              <input type="url" placeholder="https://...logo.png (use se preferir hospedar fora)" value={settings.empresa_logo_url || ''} onChange={e => handleField('empresa_logo_url', e.target.value)} />
            </div>
          </div>
        </div>

        {/* ======== FUSO HORÁRIO ======== */}
        <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Fuso Horário (GMT)</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            Define o fuso horário para datas, horários de disparo e relatórios.
          </div>
          <div className="ios-list">
            <div className="ios-form-row">
              <label>Timezone</label>
              <select value={settings.timezone || 'America/Fortaleza'} onChange={e => handleField('timezone', e.target.value)}>
                {timezones.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
              </select>
            </div>
          </div>
        </div>

        {/* ======== FINANCEIRO ======== */}
        <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Financeiro</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            Configurações de cobrança, multa, juros e chave PIX.
          </div>
          <div className="ios-list">
            <div className="ios-form-row">
              <label>Multa Atraso (%)</label>
              <input type="number" placeholder="2.00" step="0.01" value={settings.multa_atraso || ''} onChange={e => handleField('multa_atraso', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Juros Atraso (% a.m.)</label>
              <input type="number" placeholder="1.00" step="0.01" value={settings.juros_atraso || ''} onChange={e => handleField('juros_atraso', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Chave PIX</label>
              <input type="text" placeholder="CPF, CNPJ, e-mail, telefone ou chave aleatória" value={settings.chave_pix || ''} onChange={e => handleField('chave_pix', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Tipo Chave PIX</label>
              <select value={settings.pix_tipo || ''} onChange={e => handleField('pix_tipo', e.target.value)}>
                <option value="">Selecione</option>
                <option value="cpf">CPF</option>
                <option value="cnpj">CNPJ</option>
                <option value="email">E-mail</option>
                <option value="telefone">Telefone</option>
                <option value="aleatoria">Chave Aleatória</option>
              </select>
            </div>
            <div className="ios-form-row">
              <label>Beneficiário PIX</label>
              <input type="text" placeholder="Nome do beneficiário" value={settings.pix_beneficiario || ''} onChange={e => handleField('pix_beneficiario', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Dias para Bloqueio</label>
              <input type="number" placeholder="10" value={settings.dias_bloqueio || ''} onChange={e => handleField('dias_bloqueio', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Dias para Notificação</label>
              <input type="number" placeholder="5" value={settings.dias_notificacao || ''} onChange={e => handleField('dias_notificacao', e.target.value)} />
            </div>
          </div>
        </div>

        {/* ======== WHATSAPP / BOT ======== */}
        <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>WhatsApp / Bot</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            Configurações do bot de atendimento e horário de disparo.
          </div>
          <div className="ios-list">
            <div className="ios-form-row">
              <label>Bot WhatsApp Ativo</label>
              <select value={settings.bot_whatsapp_ativo ?? ''} onChange={e => handleField('bot_whatsapp_ativo', e.target.value)}>
                <option value="">Selecione</option>
                <option value="1">Sim</option>
                <option value="0">Não</option>
              </select>
            </div>
            <div className="ios-form-row">
              <label>Horário Início Disparo</label>
              <input type="time" value={settings.hora_inicio_disparo || '08:00'} onChange={e => handleField('hora_inicio_disparo', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Horário Fim Disparo</label>
              <input type="time" value={settings.hora_fim_disparo || '20:00'} onChange={e => handleField('hora_fim_disparo', e.target.value)} />
            </div>
          </div>
        </div>

        {/* ======== RASTREAMENTO E MARKETING ======== */}
        <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Rastreamento Web e Marketing</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            IDs para monitoramento de acessos, remarketing e links de afiliados.
          </div>
          <div className="ios-list">
            <div className="ios-form-row">
              <label>Google Analytics ID</label>
              <input type="text" placeholder="G-XXXXXXXXXX ou UA-XXXXXXXX-X" value={settings.google_analytics_id || ''} onChange={e => handleField('google_analytics_id', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Google Tag Manager ID</label>
              <input type="text" placeholder="GTM-XXXXXXX" value={settings.google_tag_manager_id || ''} onChange={e => handleField('google_tag_manager_id', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Facebook Pixel ID</label>
              <input type="text" placeholder="000000000000000" value={settings.facebook_pixel_id || ''} onChange={e => handleField('facebook_pixel_id', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Link de Afiliado</label>
              <input type="url" placeholder="https://..." value={settings.link_afiliado || ''} onChange={e => handleField('link_afiliado', e.target.value)} />
            </div>
            <div className="ios-form-row">
              <label>Newsletter Ativa</label>
              <select value={settings.newsletter_ativo ?? ''} onChange={e => handleField('newsletter_ativo', e.target.value)}>
                <option value="">Selecione</option>
                <option value="1">Sim</option>
                <option value="0">Não</option>
              </select>
            </div>
          </div>
        </div>

        {/* ======== BOTÃO SALVAR FIXO EMBAIXO ======== */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 40 }}>
          <button className="ios-btn ios-btn-primary" style={{ padding: '14px 40px', fontSize: 16 }} disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar Todas as Configurações'}
          </button>
        </div>
      </form>
    </div>
  )
}

// Admin dos widgets exibidos no Dashboard. Persistencia em localStorage
// (preferencia por usuario/maquina). Dashboard.jsx le esse objeto e
// oculta as secoes/KPIs desativados.
//
// Estrutura aninhada: chaves de bloco (carousel, overview, etc) +
// sub-objetos *_kpis com KPIs individuais. Default: tudo ligado.
const DASHBOARD_WIDGETS_KEY = 'rastor.dashboard.widgets'
const KPIS_DEFAULT = {
  carousel_kpis: {
    clientes_ativos: true, clientes_inadimplentes: true,
    veiculos_ativos: true, novos_clientes_mes: true,
    instalacoes_mes: true, rastreadores_estoque: true,
    chips_disponiveis: true, vendedores_ativos: true,
    instaladores_ativos: true, os_abertas: true,
  },
  miniLeft_kpis: { veiculos_ativos: true, instalacoes_mes: true },
  miniRight_kpis: { vendedores_ativos: true, instaladores_ativos: true, tickets_abertos: true },
}
const WIDGETS_DEFAULT = {
  carousel: true, overview: true, miniLeft: true, weekly: true,
  topPlanos: true, miniRight: true, recent: true, welcome: true,
  ...KPIS_DEFAULT,
}

function loadDashboardWidgets() {
  try {
    const raw = localStorage.getItem(DASHBOARD_WIDGETS_KEY)
    if (!raw) return WIDGETS_DEFAULT
    const parsed = JSON.parse(raw)
    return {
      ...WIDGETS_DEFAULT,
      ...parsed,
      carousel_kpis:  { ...KPIS_DEFAULT.carousel_kpis,  ...(parsed.carousel_kpis  ?? {}) },
      miniLeft_kpis:  { ...KPIS_DEFAULT.miniLeft_kpis,  ...(parsed.miniLeft_kpis  ?? {}) },
      miniRight_kpis: { ...KPIS_DEFAULT.miniRight_kpis, ...(parsed.miniRight_kpis ?? {}) },
    }
  } catch { return WIDGETS_DEFAULT }
}

function saveDashboardWidgets(w) {
  try { localStorage.setItem(DASHBOARD_WIDGETS_KEY, JSON.stringify(w)) }
  catch { /* localStorage indisponivel */ }
}

const WIDGET_DEFS = [
  {
    key: 'carousel', label: 'Carrossel de KPIs',
    desc: '10 indicadores coloridos no topo do dashboard',
    kpisKey: 'carousel_kpis',
    kpis: [
      { key: 'clientes_ativos',        label: 'Clientes Ativos' },
      { key: 'clientes_inadimplentes', label: 'Inadimplentes' },
      { key: 'veiculos_ativos',        label: 'Veiculos Ativos' },
      { key: 'novos_clientes_mes',     label: 'Novos no Mes' },
      { key: 'instalacoes_mes',        label: 'Instalacoes Mes' },
      { key: 'rastreadores_estoque',   label: 'Rastreadores em Estoque' },
      { key: 'chips_disponiveis',      label: 'Chips Disponiveis' },
      { key: 'vendedores_ativos',      label: 'Vendedores Ativos' },
      { key: 'instaladores_ativos',    label: 'Instaladores Ativos' },
      { key: 'os_abertas',             label: 'OS Abertas' },
    ],
  },
  { key: 'overview',  label: 'Visao Geral',           desc: 'Grafico de faturamento por mes + receita / lucro / despesas / faturas em atraso' },
  {
    key: 'miniLeft', label: 'Mini cards (esquerda)',
    desc: 'Cards laterais da Visao Geral',
    kpisKey: 'miniLeft_kpis',
    kpis: [
      { key: 'veiculos_ativos',  label: 'Veiculos Ativos (com total)' },
      { key: 'instalacoes_mes', label: 'Instalacoes no Mes' },
    ],
  },
  { key: 'weekly',    label: 'Resumo da Semana',      desc: 'OS abertas, finalizados, tempo medio nos ultimos 7 dias' },
  { key: 'topPlanos', label: 'Planos + Vendidos',     desc: 'Top 5 planos mais vendidos nos ultimos 90 dias (card azul)' },
  {
    key: 'miniRight', label: 'Mini cards (direita)',
    desc: 'Cards de equipe e suporte',
    kpisKey: 'miniRight_kpis',
    kpis: [
      { key: 'vendedores_ativos',   label: 'Vendedores Ativos' },
      { key: 'instaladores_ativos', label: 'Instaladores Ativos' },
      { key: 'tickets_abertos',     label: 'Tickets de Suporte' },
    ],
  },
  { key: 'recent',  label: 'Faturas Recentes',     desc: 'Tabela com as 5 ultimas faturas (cliente, status, vencimento, valor)' },
  { key: 'welcome', label: 'Card de Boas-vindas',  desc: 'Saudacao com nome do usuario, descricao do sistema e info do plano' },
]

function DashboardWidgetsAdmin() {
  const [widgets, setWidgets] = useState(loadDashboardWidgets)
  const [saved, setSaved] = useState(false)
  const [expandedBlock, setExpandedBlock] = useState(null) // qual bloco com KPIs esta expandido

  function flashSaved() {
    setSaved(true)
    setTimeout(() => setSaved(false), 1500)
  }

  function toggle(key) {
    const next = { ...widgets, [key]: !widgets[key] }
    setWidgets(next); saveDashboardWidgets(next); flashSaved()
  }

  function toggleKpi(kpisKey, kpiKey) {
    const sub = { ...(widgets[kpisKey] ?? {}) }
    sub[kpiKey] = !sub[kpiKey]
    const next = { ...widgets, [kpisKey]: sub }
    setWidgets(next); saveDashboardWidgets(next); flashSaved()
  }

  function setAllKpis(kpisKey, kpiList, value) {
    const sub = {}
    for (const k of kpiList) sub[k.key] = value
    const next = { ...widgets, [kpisKey]: sub }
    setWidgets(next); saveDashboardWidgets(next); flashSaved()
  }

  function reset() {
    setWidgets(WIDGETS_DEFAULT); saveDashboardWidgets(WIDGETS_DEFAULT); flashSaved()
  }

  const blocosAtivos = WIDGET_DEFS.filter(w => widgets[w.key]).length

  return (
    <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Dashboard</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
            Escolha quais blocos e indicadores aparecem na tela inicial. {blocosAtivos} de {WIDGET_DEFS.length} blocos ativos.
            {saved && <span style={{ marginLeft: 10, color: 'var(--color-green)', fontWeight: 600 }}>Salvo</span>}
          </div>
        </div>
        <button type="button" className="ios-btn ios-btn-plain"
          style={{ color: 'var(--color-blue)', fontSize: 13 }}
          onClick={reset}
        >Restaurar padrao</button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
        {WIDGET_DEFS.map(w => {
          const hasKpis = !!w.kpis && w.kpis.length > 0
          const isOpen = expandedBlock === w.key
          const kpiSub = widgets[w.kpisKey] ?? {}
          const kpisAtivos = hasKpis ? w.kpis.filter(k => kpiSub[k.key] !== false).length : 0
          return (
            <div key={w.key} className="dashboard-widget-block">
              <div className="dashboard-widget-row" style={{ background: 'transparent', padding: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{w.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 2, lineHeight: 1.3 }}>
                    {w.desc}
                    {hasKpis && (
                      <span style={{ marginLeft: 8, color: 'var(--color-blue)' }}>
                        {kpisAtivos} de {w.kpis.length} indicadores
                      </span>
                    )}
                  </div>
                </div>
                {hasKpis && (
                  <button type="button" className="ios-btn ios-btn-plain"
                    onClick={() => setExpandedBlock(isOpen ? null : w.key)}
                    style={{ fontSize: 12, padding: '4px 10px', minHeight: 30, marginRight: 4 }}
                  >
                    {isOpen ? 'Ocultar' : 'Indicadores'}
                  </button>
                )}
                <span className={`ios-toggle ${widgets[w.key] ? 'on' : ''}`}>
                  <input type="checkbox" checked={!!widgets[w.key]} onChange={() => toggle(w.key)} />
                  <span className="ios-toggle-slider" />
                </span>
              </div>

              {hasKpis && isOpen && (
                <div className="dashboard-widget-kpis">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--color-text-tertiary)' }}>
                      Indicadores
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="ios-btn ios-btn-plain"
                        onClick={() => setAllKpis(w.kpisKey, w.kpis, true)}
                        style={{ fontSize: 11, padding: '2px 10px', minHeight: 26, color: 'var(--color-blue)' }}
                      >Marcar todos</button>
                      <button type="button" className="ios-btn ios-btn-plain"
                        onClick={() => setAllKpis(w.kpisKey, w.kpis, false)}
                        style={{ fontSize: 11, padding: '2px 10px', minHeight: 26, color: 'var(--color-text-secondary)' }}
                      >Desmarcar todos</button>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 4 }}>
                    {w.kpis.map(k => (
                      <label key={k.key} className="dashboard-kpi-row">
                        <span style={{ flex: 1, fontSize: 13, color: 'var(--color-text-primary)' }}>{k.label}</span>
                        <span className={`ios-toggle ios-toggle-sm ${kpiSub[k.key] !== false ? 'on' : ''}`}>
                          <input
                            type="checkbox"
                            checked={kpiSub[k.key] !== false}
                            onChange={() => toggleKpi(w.kpisKey, k.key)}
                          />
                          <span className="ios-toggle-slider" />
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function LogoUploader({ settings, onChange }) {
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState(null)
  const current = settings?.empresa_logo_url || ''

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // permite reupload do mesmo arquivo
    if (!file) return
    if (file.size > 2 * 1024 * 1024) {
      setError('Arquivo maior que 2MB.')
      return
    }
    setUploading(true)
    setError(null)
    try {
      const fd = new FormData()
      fd.append('logo', file)
      const { data } = await api.post('/settings/logo', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      if (data.success && data.data?.url) {
        onChange(data.data.url)
        // atualiza o user no localStorage para Sidebar/Login refletirem
        const u = JSON.parse(localStorage.getItem('rastor_user') || '{}')
        u.tenant_logo_url = data.data.url
        localStorage.setItem('rastor_user', JSON.stringify(u))
      } else {
        setError(data.message || 'Erro no upload.')
      }
    } catch (err) {
      setError(err?.response?.data?.message || 'Erro de rede.')
    } finally {
      setUploading(false)
    }
  }

  async function handleRemove() {
    if (!confirm('Remover o logo personalizado?')) return
    try {
      await api.delete('/settings/logo')
      onChange(null)
      const u = JSON.parse(localStorage.getItem('rastor_user') || '{}')
      u.tenant_logo_url = null
      localStorage.setItem('rastor_user', JSON.stringify(u))
    } catch (err) {
      setError(err?.response?.data?.message || 'Erro ao remover.')
    }
  }

  return (
    <div className="ios-form-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
      <label style={{ width: '100%' }}>Logo da empresa (PNG, JPG, SVG ou WebP, máx 2MB)</label>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', width: '100%' }}>
        <div style={{
          width: 96, height: 96, borderRadius: 12,
          background: 'var(--color-surface-secondary, #f5f5f7)',
          border: '1px solid var(--color-separator, #e5e5e7)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'hidden', flexShrink: 0,
        }}>
          {current ? (
            <img src={current} alt="Logo atual" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
          ) : (
            <span style={{ color: 'var(--color-text-tertiary)', fontSize: 12 }}>Sem logo</span>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="ios-btn ios-btn-primary" style={{ cursor: 'pointer', display: 'inline-block', textAlign: 'center' }}>
            {uploading ? 'Enviando...' : (current ? 'Trocar logo' : 'Enviar logo')}
            <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={handleFile} disabled={uploading} style={{ display: 'none' }} />
          </label>
          {current ? (
            <button type="button" className="ios-btn ios-btn-plain" onClick={handleRemove} style={{ color: 'var(--color-red)' }}>
              Remover logo
            </button>
          ) : null}
        </div>
      </div>
      {error ? <div style={{ color: 'var(--color-red)', fontSize: 13 }}>{error}</div> : null}
    </div>
  )
}
