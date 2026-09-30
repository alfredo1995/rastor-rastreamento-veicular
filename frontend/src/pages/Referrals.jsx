// Programa de Indicacao (Referrals) - admin painel.

import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '16px 18px' }
const fmtNum = (v) => Number(v ?? 0).toLocaleString('pt-BR')
const fmtBRL = (v) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('pt-BR') : '-'

const STATUS_COLOR = {
  pendente:    '#FF9500',
  qualificado: '#5856D6',
  convertido:  '#34C759',
  cancelado:   '#8E8E93',
}

function Pill({ status }) {
  const c = STATUS_COLOR[status] ?? '#5AC8FA'
  return (
    <span style={{
      padding: '2px 10px', borderRadius: 999,
      background: `${c}1A`, color: c,
      fontSize: 11, fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: 0.4,
    }}>{status}</span>
  )
}

function KpiBox({ label, value, sublabel, color }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: color || 'var(--color-text)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {sublabel && <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 2 }}>{sublabel}</div>}
    </div>
  )
}

export default function Referrals() {
  const [items, setItems] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({ valor: 0, observacao: '' })
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState('')
  const [showLink, setShowLink] = useState(null)

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 1800) }

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [s, l] = await Promise.all([
        api.get('/referrals/stats'),
        api.get('/referrals'),
      ])
      setStats(s.data.data)
      setItems(l.data.data || [])
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro')
    } finally { setLoading(false) }
  }, [])

  useEffect(() => { load() }, [load])

  async function applyCredit() {
    if (!editing) return
    setBusy(true)
    try {
      await api.post(`/referrals/${editing.id}/credit`, editForm)
      setEditing(null)
      flash('Recompensa creditada')
      await load()
    } catch (err) {
      setError(err.response?.data?.message || 'Erro')
    } finally { setBusy(false) }
  }

  async function changeStatus(item, status) {
    try {
      await api.put(`/referrals/${item.id}`, { status })
      flash('Status atualizado')
      await load()
    } catch (err) { setError(err.response?.data?.message || 'Erro') }
  }

  async function copyLink(clientId) {
    try {
      const r = await api.get(`/referrals/code/${clientId}`)
      const link = r.data.data.link
      if (link) {
        await navigator.clipboard.writeText(link)
        setShowLink({ link, code: r.data.data.referral_code })
        flash('Link copiado')
      } else {
        setError('Cliente sem código de indicação.')
      }
    } catch (err) { setError(err.response?.data?.message || 'Erro') }
  }

  return (
    <div>
      <PageHeader
        title="Programa de Indicação"
        subtitle="Indique e ganhe: clientes ganham crédito ao trazer novos clientes"
        icon="IN"
        color="green"
      />

      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 16 }}>
          <KpiBox label="Total" value={fmtNum(stats.total)} color="#007AFF" />
          <KpiBox label="Pendentes" value={fmtNum(stats.pendentes)} color="#FF9500" />
          <KpiBox label="Convertidas" value={fmtNum(stats.convertidas)} color="#34C759" />
          <KpiBox label="Conversão" value={`${stats.conversao_pct}%`} color="#5856D6" />
          <KpiBox label="Recompensas" value={fmtBRL(stats.recompensa_total)} sublabel={`${fmtBRL(stats.recompensa_paga)} pago`} color="#AF52DE" />
        </div>
      )}

      {error && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)', marginBottom: 16, padding: 12 }}>
          <div style={{ color: '#FF3B30', fontWeight: 600 }}>{error}</div>
        </div>
      )}

      {/* Top indicadores */}
      {stats?.top_indicadores?.length > 0 && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }}>
            Top 10 Indicadores
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {stats.top_indicadores.map((t) => (
              <button key={t.client_id} onClick={() => copyLink(t.client_id)}
                style={{
                  padding: '8px 14px', borderRadius: 10, background: 'var(--color-bg-secondary, #f5f5f7)',
                  border: 'none', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 8, fontSize: 13,
                }}>
                <span style={{ fontWeight: 600 }}>{t.nome ?? '-'}</span>
                <span style={{ color: 'var(--color-text-secondary)', fontSize: 11 }}>
                  {fmtNum(t.qtd)} indicações · {fmtNum(t.convertidas)} convertidas
                </span>
                <span style={{ color: '#007AFF', fontSize: 11 }}>copiar link</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
        </div>
      ) : items.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 42, marginBottom: 8 }}>🤝</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Nenhuma indicação ainda</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Compartilhe os links acima para começar.</div>
        </div>
      ) : (
        // Cada indicação num CARTÃO: borda na cor do status, indicador +
        // badge no topo, indicado/código/recompensa e as ações abaixo.
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, margin: '4px 0 10px', paddingLeft: 2 }}>
            🤝 Indicações ({items.length})
          </div>
          {items.map((it) => {
            const cor = STATUS_COLOR[it.status] ?? '#5AC8FA'
            return (
              <div key={it.id} className="ios-card" style={{ padding: 14, paddingLeft: 16, marginBottom: 10, borderLeft: `4px solid ${cor}` }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 15 }}>{it.indicador_nome ?? '—'}</span>
                  <Pill status={it.status} />
                </div>
                <div style={{ fontSize: 13, marginBottom: 6 }}>
                  <span style={{ color: 'var(--color-text-tertiary)' }}>Indicado: </span>
                  <span style={{ color: 'var(--color-text-secondary)' }}>{it.indicado_nome ?? '—'}{it.lead_estagio ? ` (${it.lead_estagio})` : ''}</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  {it.codigo_usado && (
                    <span style={{ fontFamily: 'monospace', fontSize: 12, padding: '2px 8px', borderRadius: 6, background: 'var(--color-surface-tertiary)', color: 'var(--color-text-secondary)' }}>{it.codigo_usado}</span>
                  )}
                  {Number(it.recompensa_valor) > 0 && (
                    <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, color: '#34C759', background: 'rgba(52,199,89,0.14)' }}>
                      💳 {fmtBRL(it.recompensa_valor)}{it.recompensa_aplicada ? ' · ✓ aplicada' : ''}
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: 'var(--color-text-tertiary)' }}>{fmtDate(it.data_indicacao)}</span>
                </div>
                {(it.status === 'pendente' || it.status !== 'convertido') && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                    {it.status === 'pendente' && (
                      <>
                        <button onClick={() => changeStatus(it, 'qualificado')}
                          style={{ background: '#5856D6', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                          Qualificar
                        </button>
                        <button onClick={() => changeStatus(it, 'cancelado')}
                          style={{ background: '#8E8E93', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                          Cancelar
                        </button>
                      </>
                    )}
                    {it.status !== 'convertido' && (
                      <button onClick={() => { setEditing(it); setEditForm({ valor: 50, observacao: '' }) }}
                        style={{ background: '#34C759', color: '#fff', border: 'none', borderRadius: 8, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                        Creditar
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Modal credit */}
      {editing && (
        <div className="ios-modal-overlay" onClick={() => setEditing(null)}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setEditing(null)}>Cancelar</button>
              <h2>Creditar Recompensa</h2>
              <button className="ios-btn ios-btn-plain" style={{ fontWeight: 600 }} onClick={applyCredit} disabled={busy}>
                {busy ? '...' : 'Aplicar'}
              </button>
            </div>
            <div className="ios-modal-body">
              <div style={{ marginBottom: 14, fontSize: 13, color: 'var(--color-text-secondary)' }}>
                {editing.indicador_nome} indicou {editing.indicado_nome ?? '-'}
              </div>
              <div className="ios-list">
                <div className="ios-form-row">
                  <label>Valor da recompensa (R$)</label>
                  <input type="number" step="0.01" value={editForm.valor}
                    onChange={(e) => setEditForm({ ...editForm, valor: e.target.value })} />
                </div>
                <div className="ios-form-row">
                  <label>Observação</label>
                  <textarea rows={3} value={editForm.observacao}
                    onChange={(e) => setEditForm({ ...editForm, observacao: e.target.value })}
                    placeholder="Ex: aplicado como desconto na próxima fatura" />
                </div>
              </div>
              <div style={{ marginTop: 12, fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
                Status passa para <strong>convertido</strong>. A recompensa não é aplicada automaticamente em fatura — registre no campo de observação como será creditada.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal link copiado */}
      {showLink && (
        <div className="ios-modal-overlay" onClick={() => setShowLink(null)}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="ios-modal-header">
              <span />
              <h2>Link de Indicação</h2>
              <button className="ios-btn ios-btn-plain" onClick={() => setShowLink(null)}>Fechar</button>
            </div>
            <div className="ios-modal-body">
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
                Compartilhe este link via WhatsApp, e-mail ou redes sociais:
              </div>
              <div style={{ padding: 14, background: 'var(--color-bg-secondary, #f5f5f7)', borderRadius: 10, fontFamily: 'monospace', fontSize: 13, wordBreak: 'break-all' }}>
                {showLink.link}
              </div>
              <div style={{ marginTop: 8, fontSize: 12, color: '#34C759' }}>✓ Já copiado para a área de transferência</div>
              <div style={{ marginTop: 16, padding: 12, background: 'rgba(0,122,255,0.08)', borderRadius: 8, fontSize: 12, color: 'var(--color-text)' }}>
                Código: <strong style={{ fontFamily: 'monospace' }}>{showLink.code}</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.85)', color: '#fff', padding: '10px 18px', borderRadius: 999, fontSize: 13, fontWeight: 500, zIndex: 9999 }}>
          {toast}
        </div>
      )}
    </div>
  )
}
