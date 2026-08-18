// Pagina publica de resposta NPS - acessada pelo cliente via link
// recebido por WhatsApp/email. Sem auth.
//
// Endpoints:
//   GET  /api/nps/:token  -> info da pesquisa
//   POST /api/nps/:token  -> envia nota + comentario

import { useState, useEffect } from 'react'
import { useParams } from 'react-router-dom'
import api from '../services/api'

const card = { background: '#fff', borderRadius: 16, padding: 32, boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }

const NOTAS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
function corDaNota(n) {
  if (n >= 9) return '#34C759'
  if (n >= 7) return '#FFCC00'
  return '#FF3B30'
}
function categoriaDaNota(n) {
  if (n >= 9) return 'Promotor'
  if (n >= 7) return 'Neutro'
  return 'Detrator'
}

export default function NpsRespond() {
  const { token } = useParams()
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nota, setNota] = useState(null)
  const [comentario, setComentario] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    setLoading(true)
    api.get(`/portal/nps/${token}`, { headers: { Authorization: '' } })
      .then((r) => {
        const d = r.data.data
        setInfo(d)
        if (d.ja_respondida) setDone(true)
      })
      .catch((err) => setError(err.response?.data?.message || 'Pesquisa nao encontrada.'))
      .finally(() => setLoading(false))
  }, [token])

  async function submit() {
    if (nota === null) return
    setSaving(true)
    try {
      await api.post(`/portal/nps/${token}`, { nota, comentario }, { headers: { Authorization: '' } })
      setDone(true)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao enviar.')
    } finally { setSaving(false) }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: 16, background: 'linear-gradient(135deg, #007AFF 0%, #5856D6 100%)',
    }}>
      <div style={{ ...card, maxWidth: 520, width: '100%' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: 14, color: '#86868b' }}>Carregando...</div>
          </div>
        ) : error ? (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Pesquisa não encontrada</div>
            <div style={{ fontSize: 14, color: '#86868b' }}>{error}</div>
          </div>
        ) : done ? (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <div style={{ fontSize: 64, marginBottom: 12 }}>✓</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, color: '#34C759' }}>Obrigado!</div>
            <div style={{ fontSize: 14, color: '#86868b' }}>
              Sua avaliação foi registrada. Sua opinião é muito importante para nós.
            </div>
            {info?.nota != null && (
              <div style={{ marginTop: 24, padding: 12, background: '#f5f5f7', borderRadius: 12 }}>
                <span style={{ fontSize: 13, color: '#86868b' }}>Nota registrada:</span>
                <span style={{ marginLeft: 8, fontSize: 18, fontWeight: 700, color: corDaNota(info.nota) }}>
                  {info.nota} - {categoriaDaNota(info.nota)}
                </span>
              </div>
            )}
          </div>
        ) : (
          <>
            <div style={{ textAlign: 'center', marginBottom: 24 }}>
              {info?.tenant_logo_url && (
                <img src={info.tenant_logo_url} alt="logo" style={{ maxHeight: 60, marginBottom: 16 }} />
              )}
              <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>
                Olá {info?.client_nome ?? 'Cliente'}!
              </div>
              <div style={{ fontSize: 15, color: '#86868b', lineHeight: 1.5 }}>
                {info?.numero_os ? `Sobre a ${info.tipo_servico ?? 'OS'} ${info.numero_os}` : 'Sobre nosso atendimento'}
                {info?.vehicle_placa ? ` (${info.vehicle_placa})` : ''}
              </div>
            </div>

            <div style={{ marginBottom: 24, padding: 20, background: '#f5f5f7', borderRadius: 12 }}>
              <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 4, textAlign: 'center' }}>
                De 0 a 10, o quanto você nos recomendaria?
              </div>
              <div style={{ fontSize: 12, color: '#86868b', textAlign: 'center', marginBottom: 16 }}>
                0 = de jeito nenhum · 10 = com toda certeza
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
                {NOTAS.map((n) => {
                  const sel = nota === n
                  const c = corDaNota(n)
                  return (
                    <button key={n} onClick={() => setNota(n)}
                      style={{
                        width: 42, height: 42, borderRadius: 10, fontSize: 16, fontWeight: 700,
                        cursor: 'pointer',
                        border: sel ? `2px solid ${c}` : '1px solid #d2d2d7',
                        background: sel ? c : '#fff',
                        color: sel ? '#fff' : '#1d1d1f',
                        transition: 'all 0.12s',
                      }}>{n}</button>
                  )
                })}
              </div>
              {nota !== null && (
                <div style={{ marginTop: 16, textAlign: 'center', fontSize: 14, fontWeight: 600, color: corDaNota(nota) }}>
                  Você é um {categoriaDaNota(nota)}
                </div>
              )}
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 13, fontWeight: 600, color: '#86868b', display: 'block', marginBottom: 6 }}>
                Algum comentário? (opcional)
              </label>
              <textarea value={comentario} onChange={(e) => setComentario(e.target.value)}
                placeholder="Compartilhe sua experiência..." rows={3}
                style={{ width: '100%', padding: 12, borderRadius: 10, border: '1px solid #d2d2d7', fontSize: 14, fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }} />
            </div>

            <button onClick={submit} disabled={nota === null || saving}
              style={{
                width: '100%', padding: 16, borderRadius: 12,
                background: nota !== null ? '#007AFF' : '#d2d2d7',
                color: '#fff', fontSize: 16, fontWeight: 600,
                border: 'none', cursor: nota !== null ? 'pointer' : 'not-allowed',
              }}>
              {saving ? 'Enviando...' : 'Enviar Avaliação'}
            </button>
          </>
        )}

        <div style={{ marginTop: 24, textAlign: 'center', fontSize: 11, color: '#86868b' }}>
          Powered by <strong>RASTOR</strong>
        </div>
      </div>
    </div>
  )
}
