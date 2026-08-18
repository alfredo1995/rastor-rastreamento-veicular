import { useState, useEffect } from 'react'
import api from '../services/api'

export default function WhatsApp() {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [phone, setPhone] = useState('')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState('')

  useEffect(() => {
    api.get('/whatsapp/status')
      .then(res => setStatus(res.data.data))
      .catch(() => setStatus(null))
      .finally(() => setLoading(false))
  }, [])

  async function handleSend(e) {
    e.preventDefault()
    setSending(true)
    setResult('')
    try {
      const res = await api.post('/whatsapp/send', { telefone: phone, mensagem: message })
      setResult(res.data.message || 'Enviado com sucesso!')
      setPhone('')
      setMessage('')
    } catch (err) {
      setResult(err.response?.data?.message || 'Erro ao enviar')
    } finally {
      setSending(false)
    }
  }

  return (
    <div>
      <h1 className="app-page-title">WhatsApp</h1>

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : (
        <>
          <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
            <h3 style={{ marginBottom: 12 }}>Status da Conexao</h3>
            {status ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className={`ios-badge ${status.connected ? 'ios-badge-green' : 'ios-badge-red'}`}>
                  {status.connected ? 'Conectado' : 'Desconectado'}
                </span>
                <span style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>{status.message || ''}</span>
              </div>
            ) : (
              <p style={{ color: 'var(--color-text-secondary)' }}>WhatsApp nao configurado. Configure em Integracoes.</p>
            )}
          </div>

          <div className="ios-card" style={{ padding: 20 }}>
            <h3 style={{ marginBottom: 16 }}>Enviar Mensagem</h3>
            <form onSubmit={handleSend}>
              <div className="ios-list">
                <div className="ios-form-row">
                  <label>Telefone</label>
                  <input type="text" placeholder="5511999990000" value={phone}
                    onChange={e => setPhone(e.target.value)} required />
                </div>
                <div className="ios-form-row">
                  <label>Mensagem</label>
                  <input type="text" placeholder="Sua mensagem..." value={message}
                    onChange={e => setMessage(e.target.value)} required />
                </div>
              </div>
              <button className="ios-btn ios-btn-primary" disabled={sending} style={{ marginTop: 16 }}>
                {sending ? 'Enviando...' : 'Enviar'}
              </button>
            </form>
            {result && (
              <div style={{ marginTop: 12, padding: '10px 14px', background: 'rgba(0,122,255,0.08)', borderRadius: 8, fontSize: 14 }}>
                {result}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
