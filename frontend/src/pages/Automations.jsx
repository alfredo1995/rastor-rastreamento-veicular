import { useState } from 'react'
import api from '../services/api'

const automations = [
  { key: 'block-overdue', label: 'Bloquear Inadimplentes', desc: 'Bloqueia clientes com faturas vencidas', color: 'var(--color-red)', icon: '!' },
  { key: 'generate-invoices', label: 'Gerar Faturas Recorrentes', desc: 'Cria faturas para o próximo ciclo', color: 'var(--color-blue)', icon: '$' },
  { key: 'notify-overdue', label: 'Notificar Atraso (WhatsApp)', desc: 'Envia lembrete de faturas vencidas via WhatsApp', color: 'var(--color-orange)', icon: 'W' },
  { key: 'notify-due-soon', label: 'Lembrete Vencimento (WhatsApp)', desc: 'Avisa faturas próximas do vencimento via WhatsApp', color: 'var(--color-teal)', icon: 'W' },
  { key: 'notify-payment', label: 'Confirmar Pagamento (WhatsApp)', desc: 'Notifica pagamentos confirmados via WhatsApp', color: 'var(--color-green)', icon: 'W' },
  { key: 'process-whatsapp-queue', label: 'Processar Fila WhatsApp', desc: 'Processa mensagens pendentes na fila', color: 'var(--color-purple)', icon: 'W' },
  { key: 'notify-overdue-sms', label: 'Notificar Atraso (SMS)', desc: 'Envia SMS de cobrança para faturas vencidas', color: '#FF6B35', icon: 'S' },
  { key: 'notify-due-soon-sms', label: 'Lembrete Vencimento (SMS)', desc: 'Envia SMS avisando vencimento próximo', color: '#E8871E', icon: 'S' },
  { key: 'notify-payment-sms', label: 'Confirmar Pagamento (SMS)', desc: 'Envia SMS confirmando pagamento recebido', color: '#2ECC71', icon: 'S' },
  { key: 'notify-overdue-email', label: 'Notificar Atraso (E-mail)', desc: 'Envia e-mail de cobrança para faturas vencidas', color: '#3498DB', icon: '@' },
  { key: 'notify-due-soon-email', label: 'Lembrete Vencimento (E-mail)', desc: 'Envia e-mail avisando vencimento próximo', color: '#2980B9', icon: '@' },
  { key: 'notify-payment-email', label: 'Confirmar Pagamento (E-mail)', desc: 'Envia e-mail confirmando pagamento recebido', color: '#27AE60', icon: '@' },
]

export default function Automations() {
  const [results, setResults] = useState({})
  const [running, setRunning] = useState({})

  async function run(auto) {
    setRunning(prev => ({ ...prev, [auto.key]: true }))
    try {
      const res = await api.post(`/automations/${auto.key}`)
      setResults(prev => ({ ...prev, [auto.key]: { success: true, message: res.data.message || 'Executado com sucesso!' } }))
    } catch (err) {
      setResults(prev => ({ ...prev, [auto.key]: { success: false, message: err.response?.data?.message || 'Erro ao executar' } }))
    } finally {
      setRunning(prev => ({ ...prev, [auto.key]: false }))
    }
  }

  // Agrupar por canal
  const whatsapp = automations.filter(a => a.icon === 'W')
  const sms = automations.filter(a => a.icon === 'S')
  const email = automations.filter(a => a.icon === '@')
  const system = automations.filter(a => !['W', 'S', '@'].includes(a.icon))

  function renderCard(auto) {
    return (
      <div key={auto.key} className="ios-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: auto.color, color: 'white', fontSize: 12, fontWeight: 700,
          }}>
            {auto.icon}
          </div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{auto.label}</div>
        </div>
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>{auto.desc}</div>
        <button
          className="ios-btn ios-btn-primary ios-btn-sm"
          onClick={() => run(auto)}
          disabled={running[auto.key]}
        >
          {running[auto.key] ? 'Executando...' : 'Executar'}
        </button>
        {results[auto.key] && (
          <div style={{
            marginTop: 10, padding: '8px 12px', borderRadius: 8, fontSize: 13,
            background: results[auto.key].success ? 'rgba(52,199,89,0.08)' : 'rgba(255,59,48,0.08)',
            color: results[auto.key].success ? 'var(--color-green)' : 'var(--color-red)',
          }}>
            {results[auto.key].message}
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      <h1 className="app-page-title">Automações</h1>

      {/* Sistema */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        Sistema
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {system.map(renderCard)}
      </div>

      {/* WhatsApp */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        WhatsApp
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {whatsapp.map(renderCard)}
      </div>

      {/* SMS */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        SMS
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {sms.map(renderCard)}
      </div>

      {/* E-mail */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        E-mail
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {email.map(renderCard)}
      </div>
    </div>
  )
}
