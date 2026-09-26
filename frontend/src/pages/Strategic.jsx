// Indicadores Estrategicos - quadro SaaS para gestao de empresa de
// rastreamento veicular. MRR, Churn, LTV, CAC, Payback, Retention cohort.
//
// Endpoint: GET /api/reports/strategic?meses=12

import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import T from '../components/Term'

const fmtBRL = (v) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtNum = (v) => Number(v ?? 0).toLocaleString('pt-BR')
const fmtPct = (v) => `${Number(v ?? 0).toFixed(1)}%`

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '18px 20px' }
const sectionTitle = { fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 }

function KpiBox({ label, value, sublabel, color, big }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: big ? '22px 18px' : '14px 16px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: big ? 28 : 22, fontWeight: 700, color: color || 'var(--color-text)', marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {sublabel && <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>{sublabel}</div>}
    </div>
  )
}

function MrrBars({ series }) {
  // Barras empilhadas com novos (verde), churn (vermelho) e MRR fim (linha azul de referencia).
  // Escala automatica baseada no maior MRR fim das series.
  const max = Math.max(1, ...series.map((s) => Number(s.mrr_fim ?? 0)))
  return (
    <div>
      <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 220, padding: '12px 0', minWidth: series.length * 30 }}>
        {series.map((s) => {
          const fimPct = (Number(s.mrr_fim) / max) * 100
          const novosPct = (Number(s.novos_mrr) / max) * 100
          const churnPct = (Number(s.churn_mrr) / max) * 100
          return (
            <div key={s.mes} style={{ flex: 1, minWidth: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
              <div style={{ flex: 1, width: '100%', display: 'flex', flexDirection: 'column-reverse', position: 'relative' }}>
                <div title={`MRR fim: ${fmtBRL(s.mrr_fim)}`} style={{ background: 'rgba(0,122,255,0.18)', height: `${fimPct}%`, borderRadius: '4px 4px 0 0', minHeight: 2 }} />
                {novosPct > 0 && (
                  <div title={`Novos: ${fmtBRL(s.novos_mrr)}`} style={{ position: 'absolute', bottom: `${fimPct}%`, left: 0, right: 0, height: `${novosPct * 0.4}%`, background: '#34C759', minHeight: 2 }} />
                )}
                {churnPct > 0 && (
                  <div title={`Churn: ${fmtBRL(s.churn_mrr)}`} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: `${churnPct * 0.4}%`, background: 'rgba(255,59,48,0.5)', minHeight: 2 }} />
                )}
              </div>
              <div style={{ fontSize: 10, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>{s.mes.slice(5)}</div>
            </div>
          )
        })}
      </div>
      </div>
      <div style={{ display: 'flex', gap: 14, justifyContent: 'center', flexWrap: 'wrap', fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 8 }}>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: 'rgba(0,122,255,0.18)', marginRight: 4, borderRadius: 2 }} /> MRR fim do mes</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: '#34C759', marginRight: 4, borderRadius: 2 }} /> Novos</span>
        <span><span style={{ display: 'inline-block', width: 10, height: 10, background: 'rgba(255,59,48,0.5)', marginRight: 4, borderRadius: 2 }} /> Churn</span>
      </div>
    </div>
  )
}

function CohortTable({ cohorts }) {
  if (cohorts.length === 0) return <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Sem dados de coorte</div>
  const colorFor = (pct) => {
    if (pct >= 90) return '#34C759'
    if (pct >= 70) return '#FFCC00'
    if (pct >= 50) return '#FF9500'
    return '#FF3B30'
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 480 }}>
        <thead>
          <tr style={{ background: 'var(--color-bg-secondary, #f5f5f7)' }}>
            <th style={{ padding: '10px 12px', textAlign: 'left',  fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Coorte</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Tamanho</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>1 mes</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>3 meses</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>6 meses</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>12 meses</th>
          </tr>
        </thead>
        <tbody>
          {cohorts.map((c) => (
            <tr key={c.cohort} style={{ borderTop: '1px solid var(--color-separator)' }}>
              <td style={{ padding: '10px 12px', fontWeight: 600 }}>{c.cohort}</td>
              <td style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtNum(c.size)}</td>
              {['m1', 'm3', 'm6', 'm12'].map((k) => (
                <td key={k} style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                  <span style={{
                    display: 'inline-block', padding: '3px 10px', borderRadius: 6,
                    background: `${colorFor(c[k])}1A`, color: colorFor(c[k]), fontWeight: 700, fontSize: 12,
                  }}>{fmtPct(c[k])}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ChurnSeriesTable({ series }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: 'var(--color-bg-secondary, #f5f5f7)' }}>
            <th style={{ padding: '10px 12px', textAlign: 'left',  fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Mes</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>MRR Inicio</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>+ Novos</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>- Churn</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>MRR Fim</th>
            <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Churn %</th>
          </tr>
        </thead>
        <tbody>
          {series.map((s) => (
            <tr key={s.mes} style={{ borderTop: '1px solid var(--color-separator)' }}>
              <td style={{ padding: '10px 12px', fontWeight: 600 }}>{s.mes}</td>
              <td style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(s.mrr_inicio)}</td>
              <td style={{ padding: '10px 12px', textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>+{fmtBRL(s.novos_mrr)} ({fmtNum(s.novos_qtd)})</td>
              <td style={{ padding: '10px 12px', textAlign: 'right', color: '#FF3B30', fontVariantNumeric: 'tabular-nums' }}>-{fmtBRL(s.churn_mrr)} ({fmtNum(s.churn_qtd)})</td>
              <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(s.mrr_fim)}</td>
              <td style={{ padding: '10px 12px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                <span style={{
                  fontWeight: 700,
                  color: s.churn_rate_pct < 1 ? '#34C759' : s.churn_rate_pct < 3 ? '#FF9500' : '#FF3B30',
                }}>{fmtPct(s.churn_rate_pct)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default function Strategic() {
  const [meses, setMeses] = useState(12)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/reports/strategic', { params: { meses } })
      setData(res.data.data)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro ao carregar indicadores')
    } finally {
      setLoading(false)
    }
  }, [meses])

  useEffect(() => { load() }, [load])

  return (
    <div>
      <PageHeader
        title="Indicadores Estratégicos"
        subtitle={<><T term="MRR" /> · <T term="ARR" /> · <T term="CHURN" /> · <T term="LTV" /> · <T term="CAC" /> · <T term="PAYBACK">Payback</T> · <T term="RETENTION" /></>}
        icon="IE"
        color="indigo"
        right={
          <select
            value={meses}
            onChange={(e) => setMeses(Number(e.target.value))}
            style={{ padding: '8px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', fontSize: 14, minWidth: 140 }}
          >
            <option value={3}>Últimos 3 meses</option>
            <option value={6}>Últimos 6 meses</option>
            <option value={12}>Últimos 12 meses</option>
            <option value={24}>Últimos 24 meses</option>
          </select>
        }
      />

      {loading && (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Calculando indicadores...</div>
        </div>
      )}

      {error && !loading && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)' }}>
          <div style={{ fontWeight: 700, color: '#FF3B30' }}>Erro: {error}</div>
        </div>
      )}

      {!loading && !error && data && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* KPIs Topo - linha grande */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <KpiBox big label={<T term="MRR" />} value={fmtBRL(data.mrr_atual)} sublabel={`${fmtNum(data.placas_ativadas)} placas faturadas / mes`} color="#007AFF" />
            <KpiBox big label={<T term="ARR" />} value={fmtBRL(data.arr_atual)} sublabel="Anualizado" color="#5856D6" />
            <KpiBox big label="Clientes Ativos" value={fmtNum(data.clientes_ativos)} sublabel={<>{fmtNum(data.clientes_faturaveis)} faturados · <T term="ARPU" /> {fmtBRL(data.arpu)}</>} color="#34C759" />
            <KpiBox big label={<T term="LTV" />} value={fmtBRL(data.ltv)} sublabel={`vida media ${data.tempo_medio_meses} meses`} color="#AF52DE" />
          </div>

          {data.placas_montadas_sem_ativacao > 0 && (
            <div style={{
              background: '#FFF4E5', border: '1px solid #FFD9A0', borderRadius: 12,
              padding: '12px 14px', fontSize: 13, color: '#8A5A00', lineHeight: 1.5,
            }}>
              <strong>{fmtNum(data.placas_montadas_sem_ativacao)} placas estao no ar e nao entram no MRR.</strong>{' '}
              Elas foram montadas, mas nunca ativadas comercialmente — e o sistema
              nao fatura placa sem ativacao. A ativacao acontece ao CONCLUIR a ordem
              de servico de instalacao daquela placa.
            </div>
          )}

          {/* KPIs CAC e Payback */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <KpiBox label={<><T term="CAC" /> (mes atual)</>} value={fmtBRL(data.cac_atual)} sublabel="marketing + comissoes / novos" color="#FF9500" />
            <KpiBox label={<T term="PAYBACK">Payback</T>} value={`${data.payback_meses} meses`} sublabel="meses pra cobrir o CAC" color={data.payback_meses < 12 ? '#34C759' : '#FF3B30'} />
            <KpiBox label={<><T term="CHURN" /> 3m</>} value={fmtPct(data.churn_resumo?.taxa_3m)} sublabel="media trimestre" color={data.churn_resumo?.taxa_3m < 2 ? '#34C759' : data.churn_resumo?.taxa_3m < 5 ? '#FF9500' : '#FF3B30'} />
            <KpiBox label={<><T term="CHURN" /> 12m</>} value={fmtPct(data.churn_resumo?.taxa_12m)} sublabel="media anual" color={data.churn_resumo?.taxa_12m < 2 ? '#34C759' : data.churn_resumo?.taxa_12m < 5 ? '#FF9500' : '#FF3B30'} />
          </div>

          {/* Grafico de barras MRR */}
          <div style={card}>
            <div style={sectionTitle}>Evolução do MRR (últimos {data.meses} meses)</div>
            <MrrBars series={data.series} />
          </div>

          {/* Tabela de churn detalhada */}
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
            <div style={{ ...sectionTitle, padding: '16px 20px 0' }}>Movimentação de MRR mês a mês</div>
            <ChurnSeriesTable series={data.series} />
          </div>

          {/* Cohort */}
          <div style={card}>
            <div style={sectionTitle}><T term="RETENTION" /> por <T term="COHORT">Coorte</T> (mes de cadastro × % ainda ativos N meses depois)</div>
            <CohortTable cohorts={data.retention_cohort} />
          </div>

          {/* Notas */}
          <div style={{ ...card, fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.7 }}>
            <strong style={{ color: 'var(--color-text)' }}>Como ler:</strong> <T term="MRR" /> é a receita recorrente mensal somada de todos os clientes ativos. <T term="ARR" /> = MRR × 12.
            <T term="ARPU" /> é a receita média por cliente. <T term="LTV" /> = ARPU × tempo médio de vida do cliente em meses.
            <T term="CAC" /> é calculado como (marketing + comissões pagas no mês) ÷ (novos clientes no mês).
            <T term="PAYBACK">Payback</T> = quantos meses um cliente leva para "pagar" seu próprio CAC. Empresas <T term="SAAS" /> saudáveis têm payback abaixo de 12 meses.
            <T term="CHURN">Churn rate</T> é a % do MRR perdido por cancelamentos no mês. Saudável fica abaixo de 2% ao mês para SaaS B2C; abaixo de 1% para B2B.
            <T term="RETENTION">Retention</T> <T term="COHORT">cohort</T> mostra quanto % dos clientes que entraram em determinado mês ainda estão ativos N meses depois.
          </div>
        </div>
      )}
    </div>
  )
}
