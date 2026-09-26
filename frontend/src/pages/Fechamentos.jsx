import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'

const fmtBRL = (v) => Number(v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtNum = (v) => Number(v ?? 0).toLocaleString('pt-BR')
const todayMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const STATUS_COLOR = {
  pendente:  '#FF9500',
  parcial:   '#FFCC00',
  pago:      '#34C759',
  cancelado: '#8E8E93',
}

const FORMA_PAGAMENTO = [
  { value: '',              label: '-' },
  { value: 'pix',           label: 'PIX' },
  { value: 'transferencia', label: 'Transferência' },
  { value: 'dinheiro',      label: 'Dinheiro' },
  { value: 'boleto',        label: 'Boleto' },
  { value: 'outros',        label: 'Outros' },
]

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '18px 20px' }

function Pill({ status }) {
  const c = STATUS_COLOR[status] || '#5AC8FA'
  return (
    <span style={{
      display: 'inline-block', padding: '3px 10px', borderRadius: 999,
      background: `${c}1A`, color: c, fontSize: 11, fontWeight: 700,
      textTransform: 'uppercase', letterSpacing: 0.4,
    }}>{status || '-'}</span>
  )
}

function KpiBox({ label, value, color }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: '14px 18px' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: color || 'var(--color-text)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  )
}

/**
 * Como cada tipo se apresenta — mapa, e não ternário.
 *
 * Até 27/08/2026 eram dois tipos e a tela decidia com
 * `tipo === 'vendedor' ? ... : ...`. Com quatro, indicador e ponto cairiam no
 * ramo do ELSE e a página se anunciaria como "Fechamento mensal de tecnicos",
 * com o ícone e a cor de técnico. O número seria o certo e o rótulo, não.
 *
 * A explicação de cada um está aqui porque quem abre esta tela precisa saber
 * de onde vem o valor antes de mandar pagar.
 */
const APRESENTACAO = {
  vendedor: {
    plural: 'vendedores', icone: 'FV', cor: 'pink',
    origem: 'Comissões geradas no período — desde 27/08 elas nascem na ATIVAÇÃO da placa, e não no cadastro do cliente.',
  },
  tecnico: {
    plural: 'técnicos', icone: 'FT', cor: 'orange',
    origem: 'Soma do valor das ordens concluídas por cada técnico no período.',
  },
  indicador: {
    plural: 'indicadores', icone: 'FI', cor: 'green',
    origem: 'Duas fontes, pela data da conversão: recompensas creditadas a CLIENTES que indicaram (tela Indicações) e a recompensa combinada com PARCEIROS de Equipe › Indicadores, por lead indicado que virou ganho. Quitar pode ser em dinheiro ou como desconto na fatura — registre em forma de pagamento.',
  },
  ponto: {
    plural: 'pontos de instalação', icone: 'FP', cor: 'teal',
    origem: 'Quantidade de instalações concluídas no ponto × o valor por instalação do cadastro dele. Só entram serviços que exigem montar equipamento; atendimento na casa do cliente não conta.',
  },
}

// De onde a pessoa veio, em palavras. Indicador tem duas origens e os ids
// colidem: "clients 3" e "indicadores 3" são pessoas diferentes.
const NOME_DA_ORIGEM = {
  clients: 'Cliente',
  indicadores: 'Parceiro',
  sellers: 'Vendedor',
  installers: 'Instalador',
  users: 'Usuário',
  installation_points: 'Ponto de instalação',
}

export default function Fechamentos({ tipo, title, pageColor }) {
  const apresentacao = APRESENTACAO[tipo] ?? APRESENTACAO.tecnico
  const [periodo, setPeriodo] = useState(todayMonth)
  const [items, setItems] = useState([])
  const [meta, setMeta] = useState({ counts: {}, total: 0, pago: 0, pendente: 0 })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [generating, setGenerating] = useState(false)
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [uploadingKind, setUploadingKind] = useState(null)
  // `fileRef` saiu: o upload cria o <input type="file"> na hora (ver abaixo),
  // entao a referencia nunca era usada.
  const [toast, setToast] = useState('')

  const fetchList = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.get('/payouts', { params: { tipo, periodo } })
      setItems(res.data.data || [])
      setMeta(res.data.meta || { counts: {}, total: 0, pago: 0, pendente: 0 })
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao carregar fechamentos')
    } finally {
      setLoading(false)
    }
  }, [tipo, periodo])

  useEffect(() => { fetchList() }, [fetchList])

  async function handleGenerate() {
    setGenerating(true)
    try {
      const res = await api.post('/payouts/generate', { tipo, periodo })
      const r = res.data.data || {}
      setToast(`Gerado: ${r.created} novos, ${r.updated} atualizados`)
      setTimeout(() => setToast(''), 2500)
      await fetchList()
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao gerar')
    } finally {
      setGenerating(false)
    }
  }

  function openEdit(item) {
    setEditing(item)
    setEditForm({
      valor_total: item.valor_total,
      valor_pago: item.valor_pago,
      status: item.status,
      forma_pagamento: item.forma_pagamento || '',
      ciclo: item.ciclo || 'mensal',
      observacao: item.observacao || '',
      data_pagamento: item.data_pagamento ? String(item.data_pagamento).slice(0, 10) : '',
    })
  }

  async function handleSave() {
    if (!editing) return
    setSaving(true)
    try {
      await api.put(`/payouts/${editing.id}`, editForm)
      setEditing(null)
      await fetchList()
      setToast('Atualizado')
      setTimeout(() => setToast(''), 1800)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  async function handleMarkPaid(item) {
    try {
      await api.put(`/payouts/${item.id}`, { valor_pago: item.valor_total, status: 'pago', data_pagamento: new Date().toISOString().slice(0, 10) })
      await fetchList()
      setToast('Marcado como pago')
      setTimeout(() => setToast(''), 1800)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro')
    }
  }

  async function handleUpload(item, kind, file) {
    if (!file) return
    setUploadingKind(`${item.id}:${kind}`)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const url = `/payouts/${item.id}/upload-${kind}`
      await api.post(url, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      await fetchList()
      setToast(kind === 'comprovante' ? 'Comprovante anexado' : 'NF anexada')
      setTimeout(() => setToast(''), 1800)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro no upload')
    } finally {
      setUploadingKind(null)
    }
  }

  /**
   * Baixa o anexo pela API autenticada.
   *
   * Antes o link apontava direto para /uploads/payouts/..., servido pelo nginx
   * sem autenticacao nenhuma — comprovante de pagamento e nota fiscal ficavam
   * abertos para quem tivesse a URL. Esse caminho foi fechado no servidor, e o
   * download passa pela API, que confere a qual empresa o fechamento pertence.
   *
   * Como a rota exige o token, nao da para usar um <a href>: o navegador nao
   * envia o cabecalho. Buscamos o arquivo pelo cliente HTTP (que injeta o
   * token) e disparamos o download a partir do blob.
   */
  async function baixarAnexo(item, kind) {
    const chave = `${item.id}:${kind}:download`
    setUploadingKind(chave)
    try {
      const { data } = await api.get(`/payouts/${item.id}/${kind}`, { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = url
      a.download = `${kind}-${item.id}`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      setToast('Nao foi possivel abrir o anexo.')
      setTimeout(() => setToast(''), 1800)
    } finally {
      setUploadingKind(null)
    }
  }

  function triggerUpload(item, kind) {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.pdf,image/*'
    input.onchange = (e) => handleUpload(item, kind, e.target.files?.[0])
    input.click()
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={`Fechamento mensal de ${apresentacao.plural}`}
        icon={apresentacao.icone}
        color={pageColor || apresentacao.cor}
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <input
              type="month"
              value={periodo}
              onChange={(e) => setPeriodo(e.target.value)}
              className="ios-input"
              style={{ minWidth: 140, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', fontSize: 14 }}
            />
            <button className="ios-btn ios-btn-primary" onClick={handleGenerate} disabled={generating}>
              {generating ? 'Gerando...' : 'Gerar / Atualizar'}
            </button>
          </div>
        }
      />

      {/* De onde vem o número. Mandar pagar sem saber a origem do valor é o
          jeito mais fácil de pagar errado — e cada tipo apura de um jeito. */}
      <div style={{
        fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 14,
        padding: '10px 14px', background: 'var(--color-bg-secondary)', borderRadius: 10,
      }}>
        {apresentacao.origem}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginBottom: 16 }}>
        <KpiBox label="Pessoas"  value={fmtNum(meta.counts?.todos || 0)} color="#007AFF" />
        <KpiBox label="A Pagar"  value={fmtBRL(meta.total)} color="#FF9500" />
        <KpiBox label="Pago"     value={fmtBRL(meta.pago)} color="#34C759" />
        <KpiBox label="Pendente" value={fmtBRL(meta.pendente)} color="#FF3B30" />
        <KpiBox label="Pendentes" value={fmtNum(meta.counts?.pendente || 0)} color="#FF9500" />
        <KpiBox label="Pagos"    value={fmtNum(meta.counts?.pago || 0)} color="#34C759" />
      </div>

      {error && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)', marginBottom: 16 }}>
          <div style={{ fontWeight: 700, color: '#FF3B30' }}>{error}</div>
        </div>
      )}

      {loading ? (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando...</div>
        </div>
      ) : items.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
            Nenhum fechamento gerado para {periodo}.
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
            Clique em "Gerar / Atualizar Mes" para calcular automaticamente os valores a partir das comissoes/OS do periodo.
          </div>
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 900 }}>
            <thead>
              <tr style={{ background: 'var(--color-bg-secondary, #f5f5f7)' }}>
                <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Pessoa</th>
                <th style={{ padding: '10px 14px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Valor Total</th>
                <th style={{ padding: '10px 14px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Pago</th>
                <th style={{ padding: '10px 14px', textAlign: 'left',  fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Status</th>
                <th style={{ padding: '10px 14px', textAlign: 'left',  fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Forma</th>
                <th style={{ padding: '10px 14px', textAlign: 'left',  fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Ciclo</th>
                <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Comprovante</th>
                <th style={{ padding: '10px 14px', textAlign: 'center', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>NF</th>
                <th style={{ padding: '10px 14px', textAlign: 'right', fontSize: 11, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }}>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} style={{ borderTop: '1px solid var(--color-separator)' }}>
                  <td style={{ padding: '12px 14px' }}>
                    <div style={{ fontWeight: 500 }}>{p.pessoa_nome}</div>
                    <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>{NOME_DA_ORIGEM[p.pessoa_origem] || p.pessoa_origem || '-'}</div>
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(p.valor_total)}</td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', color: '#34C759', fontVariantNumeric: 'tabular-nums' }}>{fmtBRL(p.valor_pago)}</td>
                  <td style={{ padding: '12px 14px' }}><Pill status={p.status} /></td>
                  <td style={{ padding: '12px 14px', textTransform: 'uppercase', fontSize: 12 }}>{p.forma_pagamento || '-'}</td>
                  <td style={{ padding: '12px 14px', fontSize: 12 }}>{p.ciclo || 'mensal'}</td>
                  <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                    {p.comprovante_url ? (
                      <button onClick={() => baixarAnexo(p, 'comprovante')} disabled={uploadingKind === `${p.id}:comprovante:download`}
                        style={{ background: 'transparent', border: 'none', color: '#34C759', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                        {uploadingKind === `${p.id}:comprovante:download` ? '...' : 'Ver'}
                      </button>
                    ) : (
                      <button onClick={() => triggerUpload(p, 'comprovante')} disabled={uploadingKind === `${p.id}:comprovante`}
                        style={{ background: 'transparent', border: '1px dashed var(--color-separator)', borderRadius: 6, padding: '3px 8px', fontSize: 11, cursor: 'pointer', color: 'var(--color-text-secondary)' }}>
                        {uploadingKind === `${p.id}:comprovante` ? '...' : '+ anexar'}
                      </button>
                    )}
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'center' }}>
                    {p.nf_url ? (
                      <button onClick={() => baixarAnexo(p, 'nf')} disabled={uploadingKind === `${p.id}:nf:download`}
                        style={{ background: 'transparent', border: 'none', color: '#34C759', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 0 }}>
                        {uploadingKind === `${p.id}:nf:download` ? '...' : 'Ver'}
                      </button>
                    ) : (
                      <button onClick={() => triggerUpload(p, 'nf')} disabled={uploadingKind === `${p.id}:nf`}
                        style={{ background: 'transparent', border: '1px dashed var(--color-separator)', borderRadius: 6, padding: '3px 8px', fontSize: 11, cursor: 'pointer', color: 'var(--color-text-secondary)' }}>
                        {uploadingKind === `${p.id}:nf` ? '...' : '+ anexar'}
                      </button>
                    )}
                  </td>
                  <td style={{ padding: '12px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {p.status !== 'pago' && (
                      <button onClick={() => handleMarkPaid(p)}
                        style={{ background: '#34C759', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 11, fontWeight: 600, cursor: 'pointer', marginRight: 6 }}>
                        Pagar
                      </button>
                    )}
                    <button onClick={() => openEdit(p)}
                      style={{ background: 'var(--color-orange)', color: '#fff', border: 'none', borderRadius: 6, padding: '5px 10px', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MODAL EDIT */}
      {editing && (
        <div className="ios-modal-overlay" onClick={() => setEditing(null)}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 500 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setEditing(null)}>Cancelar</button>
              <h2>Fechamento</h2>
              <button className="ios-btn ios-btn-plain" style={{ fontWeight: 600 }} onClick={handleSave} disabled={saving}>
                {saving ? '...' : 'Salvar'}
              </button>
            </div>
            <div className="ios-modal-body">
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 4 }}>{editing.pessoa_nome}</div>
                <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>Periodo: {editing.periodo}</div>
              </div>
              <div className="ios-list">
                <div className="ios-form-row">
                  <label>Valor Total (R$)</label>
                  <input type="number" step="0.01" value={editForm.valor_total} onChange={(e) => setEditForm({ ...editForm, valor_total: e.target.value })} />
                </div>
                <div className="ios-form-row">
                  <label>Valor Pago (R$)</label>
                  <input type="number" step="0.01" value={editForm.valor_pago} onChange={(e) => setEditForm({ ...editForm, valor_pago: e.target.value })} />
                </div>
                <div className="ios-form-row">
                  <label>Status</label>
                  <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                    <option value="pendente">Pendente</option>
                    <option value="parcial">Parcial</option>
                    <option value="pago">Pago</option>
                    <option value="cancelado">Cancelado</option>
                  </select>
                </div>
                <div className="ios-form-row">
                  <label>Forma Pagamento</label>
                  <select value={editForm.forma_pagamento} onChange={(e) => setEditForm({ ...editForm, forma_pagamento: e.target.value })}>
                    {FORMA_PAGAMENTO.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </div>
                <div className="ios-form-row">
                  <label>Ciclo</label>
                  <select value={editForm.ciclo} onChange={(e) => setEditForm({ ...editForm, ciclo: e.target.value })}>
                    <option value="mensal">Mensal</option>
                    <option value="quinzenal">Quinzenal</option>
                  </select>
                </div>
                <div className="ios-form-row">
                  <label>Data Pagamento</label>
                  <input type="date" value={editForm.data_pagamento} onChange={(e) => setEditForm({ ...editForm, data_pagamento: e.target.value })} />
                </div>
                <div className="ios-form-row">
                  <label>Observacao</label>
                  <textarea rows={2} value={editForm.observacao} onChange={(e) => setEditForm({ ...editForm, observacao: e.target.value })} />
                </div>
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
