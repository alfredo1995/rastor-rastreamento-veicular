import { useState } from 'react'
import api from '../services/api'
import T from '../components/Term'

const REPORT_TYPES = [
  { key: 'financial',     label: 'Financeiro Mensal', icon: 'FN', color: '#34C759', desc: 'Receita, despesas, lucro, inadimplencia, comissoes' },
  { key: 'sellers',       label: 'Vendedores',        icon: 'VD', color: '#5856D6', desc: 'Vendas, comissao gerada/paga/pendente, meta' },
  { key: 'installations', label: 'Instalacoes',       icon: 'IN', color: '#FF9500', desc: 'Por instalador, por tipo, por ponto' },
  { key: 'clients',       label: 'Clientes',          icon: 'CL', color: '#007AFF', desc: 'Por status, novos, cancelados, top inadimplentes' },
]

const fmtBRL = (v) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtNum = (v) => Number(v ?? 0).toLocaleString('pt-BR')
const STATUS_COLOR = {
  pago: '#34C759', ativo: '#34C759', concluida: '#34C759',
  pendente: '#FF9500', em_andamento: '#FF9500',
  atrasado: '#FF3B30', cancelado: '#8E8E93', cancelada: '#8E8E93',
  inativo: '#8E8E93', inadimplente: '#FF3B30', suspenso: '#FF9500',
  ficticio: '#AF52DE',
}

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '18px 20px' }
const cardTitle = { fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }
const tableStyle = { width: '100%', borderCollapse: 'collapse', fontSize: 13 }
const thStyle = { textAlign: 'left', padding: '10px 12px', background: 'var(--color-bg-secondary, #f5f5f7)', fontWeight: 600, fontSize: 11, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }
const tdStyle = { padding: '10px 12px', borderTop: '1px solid var(--color-separator)' }

function Pill({ status, children }) {
  const color = STATUS_COLOR[status] || '#5AC8FA'
  return (
    <span style={{
      display: 'inline-block', padding: '3px 10px', borderRadius: 999,
      background: `${color}1A`, color, fontSize: 11, fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: 0.4,
    }}>{children ?? status}</span>
  )
}

function KpiBox({ label, value, color, sublabel }) {
  return (
    <div style={{ ...card, textAlign: 'center' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color: color || 'var(--color-text)', marginTop: 6 }}>{value}</div>
      {sublabel && <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>{sublabel}</div>}
    </div>
  )
}

function BarRow({ label, total, max, color, qtd }) {
  const pct = max > 0 ? (Number(total) / Number(max)) * 100 : 0
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
        <span style={{ fontWeight: 500 }}>{label}</span>
        <span style={{ color: 'var(--color-text-secondary)' }}>
          {qtd != null && <>{fmtNum(qtd)} · </>}{fmtBRL(total)}
        </span>
      </div>
      <div style={{ height: 6, background: 'var(--color-bg-secondary, #f5f5f7)', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: color || '#007AFF', transition: 'width 0.3s' }} />
      </div>
    </div>
  )
}

function FinancialView({ d }) {
  const fbs = (d.faturas_por_status || []).map(r => ({ ...r, total: Number(r.total ?? 0), qtd: Number(r.qtd ?? 0) }))
  const dpc = (d.despesas_por_categoria || []).map(r => ({ ...r, total: Number(r.total ?? 0), qtd: Number(r.qtd ?? 0) }))
  const maxFat = Math.max(1, ...fbs.map(r => r.total))
  const maxDesp = Math.max(1, ...dpc.map(r => r.total))
  const com = (d.comissoes || []).map(c => ({ ...c, total_comissao: Number(c.total_comissao ?? 0) }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <KpiBox label="Receita" value={fmtBRL(d.receita_total)} color="#34C759" />
        <KpiBox label="Despesa" value={fmtBRL(d.despesa_total)} color="#FF3B30" />
        <KpiBox label="Lucro Liquido" value={fmtBRL(d.lucro_liquido)} color={Number(d.lucro_liquido) >= 0 ? '#007AFF' : '#FF3B30'} />
        <KpiBox label="Inadimplencia" value={fmtBRL(d.inadimplencia?.total)} color="#FF9500" sublabel={`${fmtNum(d.inadimplencia?.qtd)} faturas`} />
      </div>

      {/* Faturas + Despesas lado a lado */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 12 }}>
        <div style={card}>
          <div style={cardTitle}>Faturas por Status</div>
          {fbs.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem faturas no periodo</div>
          ) : fbs.map(r => (
            <BarRow key={r.status} label={<Pill status={r.status}>{r.status}</Pill>}
              total={r.total} max={maxFat} qtd={r.qtd}
              color={STATUS_COLOR[r.status] || '#5AC8FA'} />
          ))}
        </div>

        <div style={card}>
          <div style={cardTitle}>Despesas por Categoria</div>
          {dpc.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem despesas no periodo</div>
          ) : dpc.map(r => (
            <BarRow key={r.categoria} label={String(r.categoria || '-').toUpperCase()}
              total={r.total} max={maxDesp} qtd={r.qtd} color="#FF9500" />
          ))}
        </div>
      </div>

      {/* Comissoes */}
      <div style={card}>
        <div style={cardTitle}>Comissoes</div>
        {com.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem comissoes no periodo</div>
        ) : (
          <table style={tableStyle}>
            <thead><tr><th style={thStyle}>Vendedor</th><th style={thStyle}>Status</th><th style={{ ...thStyle, textAlign: 'right' }}>Total</th></tr></thead>
            <tbody>
              {com.map((c, i) => (
                <tr key={i}>
                  <td style={tdStyle}>{c.nome}</td>
                  <td style={tdStyle}><Pill status={c.status} /></td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(c.total_comissao)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function SellersView({ d }) {
  const rows = Array.isArray(d) ? d : []
  if (rows.length === 0) return <div style={card}><div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Nenhum vendedor ativo</div></div>
  return (
    <div style={card}>
      <div style={cardTitle}>Performance de Vendedores</div>
      <div style={{ overflowX: 'auto' }}>
        <table style={tableStyle}>
          <thead><tr>
            <th style={thStyle}>Vendedor</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Vendas</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Valor Vendas</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Comissao Gerada</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Paga</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Pendente</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Meta</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>%</th>
          </tr></thead>
          <tbody>
            {rows.map(v => {
              const meta = Number(v.meta_atingida ?? 0)
              const metaColor = meta >= 100 ? '#34C759' : meta >= 70 ? '#FF9500' : '#FF3B30'
              return (
                <tr key={v.id}>
                  <td style={tdStyle}>{v.nome}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(v.vendas)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(v.valor_vendas)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(v.comissao_gerada)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(v.comissao_paga)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#FF9500', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(v.comissao_pendente)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: 'var(--color-text-secondary)', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(v.meta_mensal)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: metaColor, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                    {v.meta_atingida == null ? '-' : `${v.meta_atingida}%`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function InstallationsView({ d }) {
  const pi = (d.por_instalador || []).map(r => ({ ...r, total_os: Number(r.total_os ?? 0), concluidas: Number(r.concluidas ?? 0), pendentes: Number(r.pendentes ?? 0), valor_total: Number(r.valor_total ?? 0) }))
  const pt = (d.por_tipo || []).map(r => ({ ...r, total: Number(r.total ?? 0), concluidas: Number(r.concluidas ?? 0), valor_total: Number(r.valor_total ?? 0) }))
  const pp = (d.por_ponto || []).map(r => ({ ...r, total_os: Number(r.total_os ?? 0), concluidas: Number(r.concluidas ?? 0) }))
  const pv = (d.por_vendedor || []).map(r => ({ ...r, total_os: Number(r.total_os ?? 0), concluidas: Number(r.concluidas ?? 0), valor_concluido: Number(r.valor_concluido ?? 0) }))
  // As ordens sem ponto. Até 27/08/2026 o relatório atribuía o ponto pelo nome
  // dentro do endereço digitado: o que não casava sumia da conta, e a soma das
  // linhas parecia o total do período sem ser.
  const semPonto = Number(d.sem_ponto?.total_os ?? 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={card}>
        <div style={cardTitle}>Por Instalador</div>
        {pi.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Nenhum instalador ativo</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead><tr>
                <th style={thStyle}>Instalador</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>OS Total</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Concluidas</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Pendentes</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
              </tr></thead>
              <tbody>{pi.map(r => (
                <tr key={r.id}>
                  <td style={tdStyle}>{r.nome}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.total_os)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.concluidas)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#FF9500', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.pendentes)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(r.valor_total)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 12 }}>
        <div style={card}>
          <div style={cardTitle}>Por Tipo de Servico</div>
          {pt.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem registros</div> : (
            <table style={tableStyle}>
              <thead><tr>
                <th style={thStyle}>Tipo</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Conc.</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
              </tr></thead>
              <tbody>{pt.map((r, i) => (
                <tr key={i}>
                  <td style={tdStyle}>{String(r.tipo_servico || '-').replaceAll('_', ' ').toUpperCase()}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.total)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.concluidas)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(r.valor_total)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </div>

        <div style={card}>
          <div style={cardTitle}>Por Ponto de Instalacao</div>
          {pp.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem pontos cadastrados</div> : (
            <table style={tableStyle}>
              <thead><tr>
                <th style={thStyle}>Ponto</th>
                <th style={thStyle}>Cidade</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>OS</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Conc.</th>
              </tr></thead>
              <tbody>{pp.map(r => (
                <tr key={r.id}>
                  <td style={tdStyle}>{r.nome}</td>
                  <td style={{ ...tdStyle, color: 'var(--color-text-secondary)' }}>{r.cidade || '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.total_os)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.concluidas)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {semPonto > 0 && (
            <div style={{ marginTop: 10, fontSize: 12, color: 'var(--color-text-secondary)' }}>
              {fmtNum(semPonto)} ordem(ns) sem ponto de instalação no período — feitas no
              cliente, ou abertas antes de o ponto ser informado. Elas não estão nas linhas acima.
            </div>
          )}
        </div>

        <div style={card}>
          <div style={cardTitle}>Por Vendedor da OS</div>
          {pv.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem vendedores cadastrados</div> : (
            <table style={tableStyle}>
              <thead><tr>
                <th style={thStyle}>Vendedor</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>OS</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Conc.</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Valor</th>
              </tr></thead>
              <tbody>{pv.map(r => (
                <tr key={r.id}>
                  <td style={tdStyle}>{r.nome}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.total_os)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.concluidas)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(r.valor_concluido)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {/* Quem vendeu ESTE serviço, e não quem vendeu o cliente. São
              perguntas diferentes: a segunda placa pode ter sido vendida por
              outra pessoa, e comissão é dinheiro. */}
        </div>
      </div>
    </div>
  )
}

function ClientsView({ d }) {
  const ps = (d.por_status || []).map(r => ({ ...r, total: Number(r.total ?? 0) }))
  const ti = (d.top_inadimplentes || []).map(r => ({ ...r, faturas_atrasadas: Number(r.faturas_atrasadas ?? 0), valor_total_atraso: Number(r.valor_total_atraso ?? 0) }))
  const totalClientes = ps.reduce((s, r) => s + r.total, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <KpiBox label="Total Clientes" value={fmtNum(totalClientes)} color="#007AFF" />
        <KpiBox label="Novos no Periodo" value={fmtNum(d.novos_mes)} color="#34C759" />
        <KpiBox label="Cancelados no Periodo" value={fmtNum(d.cancelados_mes)} color="#FF3B30" />
      </div>

      <div style={card}>
        <div style={cardTitle}>Distribuicao por Status</div>
        {ps.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem clientes</div> : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {ps.map(r => (
              <div key={r.status} style={{
                padding: '8px 14px', borderRadius: 10, background: 'var(--color-bg-secondary, #f5f5f7)',
                display: 'flex', alignItems: 'center', gap: 10,
              }}>
                <Pill status={r.status} />
                <span style={{ fontSize: 18, fontWeight: 700 }}>{fmtNum(r.total)}</span>
                <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
                  {totalClientes > 0 ? `${Math.round((r.total / totalClientes) * 100)}%` : '0%'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={card}>
        <div style={cardTitle}>Top 20 Inadimplentes</div>
        {ti.length === 0 ? <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem inadimplencias</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead><tr>
                <th style={thStyle}>Cliente</th>
                <th style={thStyle}>Telefone</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Faturas Atrasadas</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total em Atraso</th>
              </tr></thead>
              <tbody>{ti.map((r, i) => (
                <tr key={i}>
                  <td style={tdStyle}>{r.nome}</td>
                  <td style={{ ...tdStyle, color: 'var(--color-text-secondary)' }}>{r.telefone || '-'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#FF9500', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(r.faturas_atrasadas)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: '#FF3B30', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(r.valor_total_atraso)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default function Reports() {
  const [selected, setSelected] = useState(null)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [periodo, setPeriodo] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })

  async function loadReport(type) {
    setSelected(type)
    setLoading(true)
    setData(null)
    setError('')
    try {
      // Backend espera mes no formato YYYY-MM (regex). Manda direto, sem split.
      const res = await api.get(`/reports/${type}`, { params: { mes: periodo } })
      setData(res.data.data)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro ao carregar relatorio')
    } finally {
      setLoading(false)
    }
  }

  function refresh() {
    if (selected) loadReport(selected)
  }

  function exportJson() {
    if (!data) return
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `relatorio-${selected}-${periodo}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const meta = REPORT_TYPES.find(rt => rt.key === selected)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 10 }}>
        <h1 className="app-page-title" style={{ marginBottom: 0 }}>Relatórios</h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="month" value={periodo}
            onChange={e => { setPeriodo(e.target.value); if (selected) setTimeout(() => loadReport(selected), 0) }}
            className="ios-input" style={{ width: 170, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', fontSize: 14 }} />
          {selected && (
            <button className="ios-btn ios-btn-secondary" onClick={refresh}>Atualizar</button>
          )}
          {data && (
            <button className="ios-btn ios-btn-secondary" onClick={exportJson}>Exportar JSON</button>
          )}
        </div>
      </div>

      {/* Cards de tipo de relatorio */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12, marginBottom: 22 }}>
        {REPORT_TYPES.map(rt => {
          const isActive = selected === rt.key
          return (
            <button key={rt.key} type="button" onClick={() => loadReport(rt.key)}
              style={{
                padding: 18, textAlign: 'left', cursor: 'pointer',
                background: isActive ? `${rt.color}10` : 'var(--color-bg-elevated, #fff)',
                border: isActive ? `2px solid ${rt.color}` : '1px solid var(--color-separator)',
                borderRadius: 14, transition: 'all 0.15s', display: 'flex', alignItems: 'flex-start', gap: 14,
              }}>
              <span style={{
                width: 40, height: 40, borderRadius: 10, flexShrink: 0,
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                background: rt.color, color: '#fff', fontSize: 13, fontWeight: 700,
              }}>{rt.icon}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 3 }}>{rt.label}</div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>{rt.desc}</div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Estado do relatorio */}
      {loading && (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando relatorio...</div>
        </div>
      )}

      {error && !loading && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)' }}>
          <div style={{ fontWeight: 700, color: '#FF3B30', marginBottom: 4 }}>Erro ao carregar relatorio</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{error}</div>
          <button className="ios-btn ios-btn-secondary" style={{ marginTop: 12 }} onClick={refresh}>Tentar de novo</button>
        </div>
      )}

      {!loading && !error && !selected && (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Selecione um relatorio acima para visualizar</div>
        </div>
      )}

      {!loading && !error && data && meta && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <span style={{
              width: 28, height: 28, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: meta.color, color: '#fff', fontSize: 11, fontWeight: 700,
            }}>{meta.icon}</span>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{meta.label}</div>
            <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>· Periodo {data.periodo || periodo}</span>
          </div>

          {selected === 'financial'     && <FinancialView     d={data} />}
          {selected === 'sellers'       && <SellersView       d={data} />}
          {selected === 'installations' && <InstallationsView d={data} />}
          {selected === 'clients'       && <ClientsView       d={data} />}
        </>
      )}
    </div>
  )
}
