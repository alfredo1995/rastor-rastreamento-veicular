import { useState, useEffect } from 'react'
import api from '../services/api'
import TableScroller from '../components/TableScroller'
import PageHeader from '../components/PageHeader'
import { dataBr } from '../utils/formatting'

export default function Cashflow() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [periodo, setPeriodo] = useState(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  })

  useEffect(() => {
    setLoading(true)
    const [year, month] = periodo.split('-')
    api.get('/cashflow', { params: { mes: month, ano: year } })
      .then(res => setData(res.data.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false))
  }, [periodo])

  const fmt = (v) => parseFloat(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

  return (
    <div>
      <PageHeader
        title="Fluxo de Caixa"
        icon="FC"
        color="green"
        right={
          <input type="month" value={periodo} onChange={e => setPeriodo(e.target.value)}
            className="ios-input" style={{ width: 180 }} />
        }
      />

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : !data ? (
        <div className="ios-card"><p style={{ padding: 20, textAlign: 'center' }}>Sem dados para o periodo.</p></div>
      ) : (
        <>
          <div className="ios-grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 24 }}>
            <div className="ios-card" style={{ padding: 20, textAlign: 'center' }}>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Receita</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-green)' }}>{fmt(data.receita)}</div>
            </div>
            <div className="ios-card" style={{ padding: 20, textAlign: 'center' }}>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Despesas</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: 'var(--color-red)' }}>{fmt(data.despesas)}</div>
            </div>
            <div className="ios-card" style={{ padding: 20, textAlign: 'center' }}>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Lucro</div>
              <div style={{ fontSize: 24, fontWeight: 700, color: (data.receita - data.despesas) >= 0 ? 'var(--color-green)' : 'var(--color-red)' }}>
                {fmt(data.lucro ?? (data.receita - data.despesas))}
              </div>
            </div>
          </div>

          {data.detalhes && (
            <div className="ios-card">
              <TableScroller>
              <table className="ios-table">
                <thead>
                  <tr>
                    <th>Tipo</th>
                    <th>Descricao</th>
                    <th>Valor</th>
                    <th>Data</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.detalhes || []).map((item, i) => (
                    <tr key={i}>
                      <td><span className={`ios-badge ${item.tipo === 'receita' ? 'ios-badge-green' : 'ios-badge-red'}`}>{item.tipo}</span></td>
                      <td>{item.descricao}</td>
                      <td>{fmt(item.valor)}</td>
                      <td>{dataBr(item.data, '-')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </TableScroller>
            </div>
          )}
        </>
      )}
    </div>
  )
}
