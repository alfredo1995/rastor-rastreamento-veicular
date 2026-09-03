/**
 * Comissões e ranking de vendedores.
 *
 * `GET /sellers/ranking` e `GET /sellers/:id/commissions` existiam desde o
 * início e nenhuma tela as chamava. Quem quisesse saber quanto um vendedor tem
 * a receber precisava de `curl` — e por isso a resposta na prática era uma
 * planilha à parte, que ninguém conferia contra o sistema.
 *
 * O pagamento continua em Fechamentos: aqui se OLHA, não se paga. Duas telas
 * capazes de dar baixa na mesma comissão é o caminho mais curto para pagar
 * duas vezes.
 */
import { useCallback, useEffect, useState } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import { Toast } from '../utils/ui'
import { dataBr } from '../utils/formatting'

const dinheiro = (v) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`

// `dataBr` vive em utils/formatting: quatro telas mantinham a mesma copia, e
// as que NAO mantinham mostravam a data um dia antes.

const mesAtual = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const COR_DA_COMISSAO = {
  pendente: 'ios-badge-orange',
  paga: 'ios-badge-green',
  pago: 'ios-badge-green',
  cancelada: 'ios-badge-gray',
}

export default function Comissoes() {
  const [mes, setMes] = useState(mesAtual())
  const [ranking, setRanking] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [toast, setToast] = useState('')
  const [aberto, setAberto] = useState(null)   // { vendedor, comissoes }

  const avisar = useCallback((m) => { setToast(m); setTimeout(() => setToast(''), 3200) }, [])

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const { data } = await api.get('/sellers/ranking', { params: { mes } })
      setRanking(data?.data ?? [])
    } catch (e) {
      setErro(e.response?.data?.message ?? 'Não foi possível carregar o ranking.')
    } finally { setCarregando(false) }
  }, [mes])

  useEffect(() => { void carregar() }, [carregar])

  async function abrir(vendedor) {
    try {
      const { data } = await api.get(`/sellers/${vendedor.id}/commissions`)
      setAberto({ vendedor, comissoes: data?.data ?? [] })
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Não foi possível abrir as comissões.')
    }
  }

  const totalComissao = ranking.reduce((s, v) => s + Number(v.comissao_gerada ?? 0), 0)
  const totalVendas = ranking.reduce((s, v) => s + Number(v.valor_vendas ?? 0), 0)

  return (
    <div>
      <PageHeader
        title="Comissões"
        icon="CM"
        color="pink"
        subtitle="Ranking do mês e o que cada vendedor tem a receber."
        right={
          <input className="ios-input" type="month" value={mes}
            onChange={(e) => setMes(e.target.value)} style={{ maxWidth: 170 }} />
        }
      />

      {erro && <div className="ios-card" style={{ padding: 16, marginBottom: 16 }}>{erro}</div>}

      {carregando ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : ranking.length === 0 ? (
        <div className="ios-empty">
          <div className="ios-empty-title">Nenhuma venda no período</div>
          <div className="ios-empty-text">Escolha outro mês no seletor acima.</div>
        </div>
      ) : (
        <>
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 12, marginBottom: 16,
          }}>
            <Indicador rotulo="Vendedores com venda" valor={ranking.length} />
            <Indicador rotulo="Vendido no mês" valor={dinheiro(totalVendas)} />
            <Indicador rotulo="Comissão gerada" valor={dinheiro(totalComissao)} destaque />
          </div>

          <div className="ios-table-wrapper">
            <div className="ios-table-scroller">
              <table className="ios-table">
                <thead>
                  <tr>
                    <th>#</th><th>Vendedor</th><th>Vendas</th><th>Valor vendido</th>
                    <th>%</th><th>Comissão</th><th>Meta</th><th></th>
                  </tr>
                </thead>
                <tbody>
                  {ranking.map((v, i) => (
                    <tr key={v.id}>
                      <td style={{ fontWeight: 700, color: 'var(--color-text-secondary)' }}>{i + 1}</td>
                      <td style={{ fontWeight: 600 }}>{v.nome}</td>
                      <td>{v.vendas_mes}</td>
                      <td>{dinheiro(v.valor_vendas)}</td>
                      <td>{Number(v.comissao_percent ?? 0)}%</td>
                      <td style={{ fontWeight: 600 }}>{dinheiro(v.comissao_gerada)}</td>
                      <td style={{ minWidth: 140 }}><BarraDaMeta percentual={Number(v.meta_atingida ?? 0)} /></td>
                      <td>
                        <button className="ios-btn ios-btn-secondary ios-btn-sm"
                          onClick={() => abrir(v)}>Comissões</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {aberto && (
        <Sobreposicao onFechar={() => setAberto(null)}>
          <div className="ios-modal" style={{ padding: 20 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 18 }}>{aberto.vendedor.nome}</h2>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--color-text-secondary)' }}>
              Comissões lançadas. O pagamento é dado em <strong>Fechamentos</strong>.
            </p>

            {aberto.comissoes.length === 0 ? (
              <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
                Nenhuma comissão lançada para este vendedor.
              </p>
            ) : (
              <div className="ios-table-scroller">
                <table className="ios-table">
                  <thead>
                    <tr><th>Referência</th><th>Valor</th><th>Status</th><th>Pago em</th></tr>
                  </thead>
                  <tbody>
                    {aberto.comissoes.map((c) => (
                      <tr key={c.id}>
                        <td>{c.descricao ?? c.referencia ?? dataBr(c.created_at)}</td>
                        <td>{dinheiro(c.valor)}</td>
                        <td>
                          <span className={`ios-badge ${COR_DA_COMISSAO[c.status] ?? 'ios-badge-gray'}`}>
                            {c.status ?? '—'}
                          </span>
                        </td>
                        <td>{dataBr(c.pago_em ?? c.data_pagamento)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <button className="ios-btn ios-btn-secondary" style={{ marginTop: 16 }}
              onClick={() => setAberto(null)}>Fechar</button>
          </div>
        </Sobreposicao>
      )}

      {toast && <Toast message={toast} />}
    </div>
  )
}

function Indicador({ rotulo, valor, destaque = false }) {
  return (
    <div className="ios-card" style={{ padding: 16 }}>
      <div style={{
        fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase',
        color: 'var(--color-text-secondary)',
      }}>{rotulo}</div>
      <div style={{
        fontSize: 22, fontWeight: 700, marginTop: 4,
        color: destaque ? 'var(--color-green)' : 'var(--color-text-primary)',
      }}>{valor}</div>
    </div>
  )
}

/**
 * A barra passa de 100% com frequência — a meta é para ser batida. Por isso o
 * preenchimento é limitado a 100 e o número continua mostrando o real: cortar
 * o número junto esconderia justamente o mês bom.
 */
function BarraDaMeta({ percentual }) {
  const cor = percentual >= 100 ? 'var(--color-green)' : percentual >= 60 ? 'var(--color-orange)' : 'var(--color-red)'
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--color-surface-secondary)', overflow: 'hidden' }}>
        <div style={{ width: `${Math.min(percentual, 100)}%`, height: '100%', background: cor }} />
      </div>
      <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
        {percentual}%
      </span>
    </div>
  )
}

function Sobreposicao({ children, onFechar }) {
  return (
    <div
      className="ios-modal-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) onFechar() }}
      style={{
        display: 'block', position: 'fixed', inset: 0, zIndex: 1000,
        overflowY: 'auto', background: 'rgba(0,0,0,0.45)', padding: '24px 16px',
      }}
    >
      <div style={{ maxWidth: 640, margin: '0 auto' }} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}
