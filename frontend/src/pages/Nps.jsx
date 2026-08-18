// Painel admin do NPS - KPIs (score, promotores, neutros, detratores)
// + lista de respostas com nota e comentario.

import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import T from '../components/Term'

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '16px 18px' }
const fmtNum = (v) => Number(v ?? 0).toLocaleString('pt-BR')
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('pt-BR') : '-'

function notaCor(n) {
  if (n == null) return '#8E8E93'
  if (n >= 9) return '#34C759'
  if (n >= 7) return '#FFCC00'
  return '#FF3B30'
}
function notaLabel(n) {
  if (n == null) return 'Pendente'
  if (n >= 9) return 'Promotor'
  if (n >= 7) return 'Neutro'
  return 'Detrator'
}

function KpiBox({ label, value, sublabel, color, big }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: big ? '22px 18px' : '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: big ? 32 : 22, fontWeight: 700, color: color || 'var(--color-text)', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {sublabel && <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>{sublabel}</div>}
    </div>
  )
}

function NotaBadge({ n }) {
  const c = notaCor(n)
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      padding: '4px 12px', borderRadius: 999,
      background: `${c}1A`, color: c,
      fontWeight: 700, fontSize: 13,
    }}>
      <strong style={{ fontSize: 16 }}>{n ?? '-'}</strong>
      <span style={{ fontSize: 11, textTransform: 'uppercase' }}>{notaLabel(n)}</span>
    </span>
  )
}

export default function Nps() {
  const [meses, setMeses] = useState(3)
  const [stats, setStats] = useState(null)
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [s, l] = await Promise.all([
        api.get('/nps/stats', { params: { meses } }),
        api.get('/nps', { params: { limit: 100 } }),
      ])
      setStats(s.data.data)
      setItems(l.data.data || [])
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro')
    } finally { setLoading(false) }
  }, [meses])

  useEffect(() => { load() }, [load])

  const score = stats?.nps_score ?? 0
  const scoreColor = score >= 50 ? '#34C759' : score >= 0 ? '#FF9500' : '#FF3B30'
  const scoreCategoria = score >= 75 ? 'Excelente' : score >= 50 ? 'Bom' : score >= 0 ? 'Regular' : 'Ruim'

  return (
    <div>
      <PageHeader
        title={<T term="NPS">NPS</T>}
        subtitle={<><T term="NPS">Net Promoter Score</T> · pesquisas pós-<T term="OS">OS</T></>}
        icon="NP"
        color="purple"
        right={
          <select value={meses} onChange={(e) => setMeses(Number(e.target.value))}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', fontSize: 14, minWidth: 140 }}>
            <option value={1}>Último mês</option>
            <option value={3}>Últimos 3 meses</option>
            <option value={6}>Últimos 6 meses</option>
            <option value={12}>Últimos 12 meses</option>
          </select>
        }
      />

      {error && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)', marginBottom: 16, padding: 12 }}>
          <div style={{ color: '#FF3B30', fontWeight: 600 }}>{error}</div>
        </div>
      )}

      {loading ? (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando...</div>
        </div>
      ) : stats && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* NPS Score grande */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <KpiBox big label="NPS Score" value={score} sublabel={scoreCategoria} color={scoreColor} />
            <KpiBox big label="Nota Média" value={stats.nota_media} sublabel={`de ${fmtNum(stats.respondidos)} respostas`} color="#5856D6" />
            <KpiBox big label="Pendentes" value={fmtNum(stats.pendentes)} sublabel="aguardando resposta" color="#FF9500" />
          </div>

          {/* Distribuicao P/N/D */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
            <KpiBox label="Promotores (9-10)" value={fmtNum(stats.promotores)}
              sublabel={stats.respondidos > 0 ? `${Math.round((stats.promotores / stats.respondidos) * 100)}%` : '0%'}
              color="#34C759" />
            <KpiBox label="Neutros (7-8)" value={fmtNum(stats.neutros)}
              sublabel={stats.respondidos > 0 ? `${Math.round((stats.neutros / stats.respondidos) * 100)}%` : '0%'}
              color="#FFCC00" />
            <KpiBox label="Detratores (0-6)" value={fmtNum(stats.detratores)}
              sublabel={stats.respondidos > 0 ? `${Math.round((stats.detratores / stats.respondidos) * 100)}%` : '0%'}
              color="#FF3B30" />
          </div>

          {/* Distribuicao por nota (barra) */}
          {stats.distribuicao && stats.distribuicao.length > 0 && (
            <div style={card}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }}>
                Distribuição por nota
              </div>
              <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 100, marginBottom: 8 }}>
                {Array.from({ length: 11 }, (_, i) => {
                  const found = stats.distribuicao.find((d) => d.nota === i)
                  const qtd = found ? Number(found.qtd) : 0
                  const max = Math.max(...stats.distribuicao.map((d) => Number(d.qtd)), 1)
                  const pct = (qtd / max) * 100
                  const c = notaCor(i)
                  return (
                    <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                      <div title={`Nota ${i}: ${qtd}`} style={{ width: '100%', height: `${pct}%`, background: c, borderRadius: '4px 4px 0 0', minHeight: qtd > 0 ? 4 : 0 }} />
                      <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', fontWeight: 600 }}>{i}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Lista respostas */}
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--color-separator)', fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Respostas recentes ({items.length})
            </div>
            {items.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-secondary)', fontSize: 13 }}>
                Nenhuma pesquisa enviada ainda. Pesquisas são geradas automaticamente quando uma OS é concluída.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 700 }}>
                  <thead>
                    <tr style={{ background: 'var(--color-bg-secondary, #f5f5f7)' }}>
                      <th style={th}>Cliente</th>
                      <th style={th}>OS</th>
                      <th style={th}>Nota</th>
                      <th style={th}>Comentário</th>
                      <th style={th}>Respondido</th>
                      <th style={th}>WhatsApp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => (
                      <tr key={it.id} style={{ borderTop: '1px solid var(--color-separator)' }}>
                        <td style={td}>{it.client_nome ?? '-'}</td>
                        <td style={td}>{it.numero_os ?? '-'}</td>
                        <td style={td}><NotaBadge n={it.nota} /></td>
                        <td style={{ ...td, maxWidth: 280, color: 'var(--color-text-secondary)' }}>{it.comentario || '-'}</td>
                        <td style={td}>{fmtDate(it.respondido_em)}</td>
                        <td style={td}>{it.whatsapp_enviado ? '✓' : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={{ ...card, fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.7 }}>
            <strong style={{ color: 'var(--color-text)' }}>Como funciona o <T term="NPS">NPS</T>:</strong> A pergunta é "De 0 a 10, o quanto você recomendaria nossa empresa?". <T term="PROMOTOR">Promotores</T> (9-10) são clientes leais. <T term="NEUTRO">Neutros</T> (7-8) são satisfeitos mas não engajados. <T term="DETRATOR">Detratores</T> (0-6) podem prejudicar a marca.
            <br /><br />
            <strong style={{ color: 'var(--color-text)' }}>Cálculo:</strong> <T term="NPS" /> = % Promotores − % Detratores. Acima de 75 é excelente, 50-74 bom, 0-49 regular, abaixo de 0 ruim.
            <br /><br />
            <strong style={{ color: 'var(--color-text)' }}>Disparo automático:</strong> ao concluir uma <T term="OS" /> no sistema (ou via app do instalador), o cliente recebe um link único por WhatsApp. A resposta vem para esse painel.
          </div>
        </div>
      )}
    </div>
  )
}

const th = { padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }
const td = { padding: '10px 14px' }
