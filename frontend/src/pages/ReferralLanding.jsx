// Landing pública /portal/indique/:code - lead potencial preenche
// dados e fica vinculado ao indicador.

import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api'

export default function ReferralLanding() {
  const { code } = useParams()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ nome: '', telefone: '', email: '', cidade: '', veiculo_modelo: '', observacao: '' })
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    setLoading(true)
    api.get(`/portal/indique/${code}`, { headers: { Authorization: '' } })
      .then((r) => setInfo(r.data.data))
      .catch((err) => setError(err.response?.data?.message || 'Código não encontrado.'))
      .finally(() => setLoading(false))
  }, [code])

  async function submit(e) {
    e.preventDefault()
    if (!form.nome.trim()) { setError('Nome obrigatório'); return }
    setSaving(true)
    setError('')
    try {
      await api.post(`/portal/indique/${code}`, form, { headers: { Authorization: '' } })
      setDone(true)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao enviar.')
    } finally { setSaving(false) }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 16, background: 'linear-gradient(135deg, #34C759 0%, #007AFF 100%)',
    }}>
      <div style={{
        background: '#fff', borderRadius: 16, padding: 32, maxWidth: 520, width: '100%',
        boxShadow: '0 4px 16px rgba(0,0,0,0.08)',
      }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: 14, color: '#86868b' }}>Carregando...</div>
          </div>
        ) : error && !info ? (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Código não encontrado</div>
            <div style={{ fontSize: 14, color: '#86868b' }}>{error}</div>
          </div>
        ) : done ? (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontSize: 64, marginBottom: 12 }}>✓</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, color: '#34C759' }}>Obrigado!</div>
            <div style={{ fontSize: 14, color: '#86868b', lineHeight: 1.5 }}>
              Seus dados foram registrados. Em breve nosso time vai entrar em contato com você.
            </div>
          </div>
        ) : (
          <>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              {info?.tenant_logo_url && (
                <img src={info.tenant_logo_url} alt="logo" style={{ maxHeight: 60, marginBottom: 16 }} />
              )}
              <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
                Você foi indicado por {info?.indicador_nome ?? 'um cliente'}!
              </div>
              <div style={{ fontSize: 15, color: '#86868b', lineHeight: 1.5 }}>
                Preencha os dados abaixo para receber uma proposta especial de rastreamento veicular da {info?.tenant_nome ?? 'RASTOR'}.
              </div>
            </div>

            {error && (
              <div style={{ padding: 10, marginBottom: 14, background: 'rgba(255,59,48,0.08)', borderRadius: 8, fontSize: 13, color: '#FF3B30' }}>
                {error}
              </div>
            )}

            <form onSubmit={submit}>
              <Field label="Seu nome *" value={form.nome} onChange={(v) => setForm({ ...form, nome: v })} required />
              <Field label="WhatsApp / Telefone" value={form.telefone} onChange={(v) => setForm({ ...form, telefone: v })} placeholder="(00) 00000-0000" />
              <Field label="E-mail" value={form.email} onChange={(v) => setForm({ ...form, email: v })} type="email" />
              <Field label="Cidade" value={form.cidade} onChange={(v) => setForm({ ...form, cidade: v })} />
              <Field label="Modelo do veículo" value={form.veiculo_modelo} onChange={(v) => setForm({ ...form, veiculo_modelo: v })} placeholder="Ex: Onix 2022" />
              <Field label="Observação (opcional)" value={form.observacao} onChange={(v) => setForm({ ...form, observacao: v })} multiline />

              <button type="submit" disabled={saving}
                style={{
                  width: '100%', padding: 16, marginTop: 16, borderRadius: 12,
                  background: '#007AFF', color: '#fff', fontSize: 16, fontWeight: 600,
                  border: 'none', cursor: 'pointer',
                }}>
                {saving ? 'Enviando...' : 'Quero receber a proposta'}
              </button>
            </form>
          </>
        )}

        <div style={{ marginTop: 24, textAlign: 'center', fontSize: 11, color: '#86868b' }}>
          Powered by <strong>{info?.tenant_nome || 'RASTOR'}</strong>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value, onChange, placeholder, type = 'text', multiline, required }) {
  const props = {
    value: value ?? '',
    onChange: (e) => onChange(e.target.value),
    placeholder,
    required,
    style: {
      width: '100%', padding: 12, borderRadius: 10, border: '1px solid #d2d2d7',
      fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box',
      ...(multiline ? { minHeight: 70, resize: 'vertical' } : {}),
    },
  }
  return (
    <div style={{ marginBottom: 12 }}>
      <label style={{ fontSize: 12, fontWeight: 600, color: '#86868b', display: 'block', marginBottom: 4 }}>{label}</label>
      {multiline ? <textarea {...props} rows={3} /> : <input {...props} type={type} />}
    </div>
  )
}
