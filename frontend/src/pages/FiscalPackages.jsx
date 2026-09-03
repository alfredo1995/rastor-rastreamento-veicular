// Nota fiscal — lado da plataforma (super_admin).
//
// Aqui o servico e VENDIDO: catalogo de pacotes e contratacao por CNPJ. Quem
// emite nota nao decide quanto ela custa nem por quanto tempo pode emitir, e
// por isso esta tela e separada de /fiscal.
//
// O campo que mais importa e o valor de excedente: em branco significa que o
// pacote TRAVA quando a franquia acaba. E uma decisao comercial com efeito
// operacional no meio do mes do cliente, entao a tela diz isso com todas as
// letras em vez de deixar o campo vazio passar despercebido.

import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import { dataBr } from '../utils/formatting'

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '16px 18px' }
const th = { padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.4 }
const td = { padding: '10px 14px' }
const input = { width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', fontSize: 14 }
const label = { fontSize: 12, fontWeight: 600, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 4 }
const btn = (cor = '#007AFF') => ({ padding: '10px 18px', borderRadius: 10, border: 'none', background: cor, color: '#fff', fontWeight: 700, cursor: 'pointer' })

const fmtMoeda = (v) => v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const fmtData = (d) => dataBr(d)

const PACOTE_VAZIO = { nome: '', descricao: '', notas_incluidas: 50, valor_mensal: '', valor_excedente: '', status: 'ativo' }

export default function FiscalPackages() {
  const [pacotes, setPacotes] = useState([])
  const [contratos, setContratos] = useState([])
  const [empresas, setEmpresas] = useState([])
  const [loading, setLoading] = useState(true)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [pacote, setPacote] = useState(PACOTE_VAZIO)
  const [editando, setEditando] = useState(null)
  const [contrato, setContrato] = useState({ tenant_id: '', package_id: '', inicio: '', fim: '' })

  const carregar = useCallback(async () => {
    setErro('')
    try {
      const [p, c, t] = await Promise.all([
        api.get('/admin/fiscal/pacotes'),
        api.get('/admin/fiscal/contratos'),
        api.get('/admin/tenants', { params: { per_page: 200 } }).catch(() => ({ data: { data: [] } })),
      ])
      setPacotes(p.data?.data ?? [])
      setContratos(c.data?.data ?? [])
      setEmpresas(t.data?.data ?? [])
    } catch (e) {
      setErro(e?.response?.data?.message || 'Falha ao carregar.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { carregar() }, [carregar])

  const salvarPacote = async () => {
    setErro(''); setAviso('')
    try {
      const body = {
        nome: pacote.nome,
        descricao: pacote.descricao || null,
        notas_incluidas: Number(pacote.notas_incluidas || 0),
        valor_mensal: Number(pacote.valor_mensal || 0),
        // String vazia vira null de propósito: e o que marca "sem excedente".
        valor_excedente: pacote.valor_excedente === '' ? null : Number(pacote.valor_excedente),
        status: pacote.status,
      }
      if (editando) await api.put(`/admin/fiscal/pacotes/${editando}`, body)
      else await api.post('/admin/fiscal/pacotes', body)
      setAviso(editando ? 'Pacote atualizado.' : 'Pacote criado.')
      setPacote(PACOTE_VAZIO); setEditando(null)
      carregar()
    } catch (e) {
      setErro(e?.response?.data?.message || 'Falha ao salvar pacote.')
    }
  }

  const contratarPacote = async () => {
    setErro(''); setAviso('')
    try {
      const body = { tenant_id: Number(contrato.tenant_id), package_id: Number(contrato.package_id) }
      if (contrato.inicio) body.inicio = contrato.inicio
      if (contrato.fim) body.fim = contrato.fim
      const r = await api.post('/admin/fiscal/contratos', body)
      setAviso(r.data?.message || 'Contratado.')
      setContrato({ tenant_id: '', package_id: '', inicio: '', fim: '' })
      carregar()
    } catch (e) {
      setErro(e?.response?.data?.message || 'Falha ao contratar.')
    }
  }

  const mudarStatus = async (id, status) => {
    setErro(''); setAviso('')
    try {
      await api.put(`/admin/fiscal/contratos/${id}/status`, { status })
      setAviso(`Contrato ${status}.`)
      carregar()
    } catch (e) {
      setErro(e?.response?.data?.message || 'Falha ao mudar status.')
    }
  }

  if (loading) return <div style={{ padding: 24 }}>Carregando…</div>

  return (
    <div style={{ padding: 24, display: 'grid', gap: 18 }}>
      <PageHeader title="Nota Fiscal — Pacotes" subtitle="Catalogo do servico opcional e contratacao por CNPJ" />

      {erro && <div style={{ ...card, borderColor: '#FF3B30', color: '#FF3B30' }}>{erro}</div>}
      {aviso && <div style={{ ...card, borderColor: '#34C759', color: '#1B7F3B' }}>{aviso}</div>}

      {/* Pacote */}
      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>{editando ? 'Editar pacote' : 'Novo pacote'}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <div>
            <label style={label}>Nome</label>
            <input style={input} value={pacote.nome} onChange={(e) => setPacote({ ...pacote, nome: e.target.value })} />
          </div>
          <div>
            <label style={label}>Notas inclusas / mes</label>
            <input style={input} value={pacote.notas_incluidas} onChange={(e) => setPacote({ ...pacote, notas_incluidas: e.target.value })} />
          </div>
          <div>
            <label style={label}>Mensalidade</label>
            <input style={input} value={pacote.valor_mensal} onChange={(e) => setPacote({ ...pacote, valor_mensal: e.target.value })} />
          </div>
          <div>
            <label style={label}>Valor por excedente</label>
            <input style={input} value={pacote.valor_excedente} placeholder="vazio = bloqueia"
              onChange={(e) => setPacote({ ...pacote, valor_excedente: e.target.value })} />
          </div>
          <div>
            <label style={label}>Status</label>
            <select style={input} value={pacote.status} onChange={(e) => setPacote({ ...pacote, status: e.target.value })}>
              <option value="ativo">Ativo</option>
              <option value="inativo">Inativo</option>
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={label}>Descricao</label>
            <input style={input} value={pacote.descricao ?? ''} onChange={(e) => setPacote({ ...pacote, descricao: e.target.value })} />
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 8 }}>
          Valor por excedente em branco significa que a emissao <b>para</b> quando a franquia acaba.
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={salvarPacote} style={btn()}>{editando ? 'Salvar' : 'Criar pacote'}</button>
          {editando && (
            <button onClick={() => { setEditando(null); setPacote(PACOTE_VAZIO) }} style={btn('#8E8E93')}>Cancelar</button>
          )}
        </div>
      </div>

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', fontWeight: 700 }}>Pacotes</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ borderTop: '1px solid var(--color-separator)', borderBottom: '1px solid var(--color-separator)' }}>
                <th style={th}>Nome</th><th style={th}>Inclusas</th><th style={th}>Mensalidade</th>
                <th style={th}>Excedente</th><th style={th}>Status</th><th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {pacotes.length === 0 && <tr><td style={{ ...td, color: 'var(--color-text-secondary)' }} colSpan={6}>Nenhum pacote.</td></tr>}
              {pacotes.map((p) => (
                <tr key={p.id} style={{ borderBottom: '1px solid var(--color-separator)' }}>
                  <td style={td}>{p.nome}<div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.descricao}</div></td>
                  <td style={td}>{p.notas_incluidas}</td>
                  <td style={td}>{fmtMoeda(p.valor_mensal)}</td>
                  <td style={td}>
                    {p.valor_excedente === null
                      ? <span style={{ color: '#FF3B30', fontWeight: 700, fontSize: 12 }}>BLOQUEIA</span>
                      : fmtMoeda(p.valor_excedente)}
                  </td>
                  <td style={td}>{p.status}</td>
                  <td style={td}>
                    <button
                      onClick={() => {
                        setEditando(p.id)
                        setPacote({
                          nome: p.nome, descricao: p.descricao ?? '', notas_incluidas: p.notas_incluidas,
                          valor_mensal: p.valor_mensal, status: p.status,
                          valor_excedente: p.valor_excedente === null ? '' : p.valor_excedente,
                        })
                      }}
                      style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid #FF9500', background: 'transparent', color: '#FF9500', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contratar */}
      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 12 }}>Contratar para uma empresa</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <div>
            <label style={label}>Empresa (CNPJ)</label>
            <select style={input} value={contrato.tenant_id} onChange={(e) => setContrato({ ...contrato, tenant_id: e.target.value })}>
              <option value="">Selecione…</option>
              {empresas.map((t) => <option key={t.id} value={t.id}>{t.empresa_nome} — {t.cnpj}</option>)}
            </select>
          </div>
          <div>
            <label style={label}>Pacote</label>
            <select style={input} value={contrato.package_id} onChange={(e) => setContrato({ ...contrato, package_id: e.target.value })}>
              <option value="">Selecione…</option>
              {pacotes.filter((p) => p.status === 'ativo').map((p) => (
                <option key={p.id} value={p.id}>{p.nome} — {p.notas_incluidas} notas</option>
              ))}
            </select>
          </div>
          <div>
            <label style={label}>Inicio</label>
            <input type="date" style={input} value={contrato.inicio} onChange={(e) => setContrato({ ...contrato, inicio: e.target.value })} />
          </div>
          <div>
            <label style={label}>Fim (opcional)</label>
            <input type="date" style={input} value={contrato.fim} onChange={(e) => setContrato({ ...contrato, fim: e.target.value })} />
          </div>
        </div>
        <button onClick={contratarPacote} disabled={!contrato.tenant_id || !contrato.package_id} style={{ ...btn(), marginTop: 12 }}>
          Contratar
        </button>
      </div>

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '14px 18px', fontWeight: 700 }}>Contratos</div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ borderTop: '1px solid var(--color-separator)', borderBottom: '1px solid var(--color-separator)' }}>
                <th style={th}>Empresa</th><th style={th}>CNPJ</th><th style={th}>Pacote</th>
                <th style={th}>Uso do mes</th><th style={th}>Vigencia</th><th style={th}>Status</th><th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {contratos.length === 0 && <tr><td style={{ ...td, color: 'var(--color-text-secondary)' }} colSpan={7}>Nenhum contrato.</td></tr>}
              {contratos.map((c) => (
                <tr key={c.id} style={{ borderBottom: '1px solid var(--color-separator)' }}>
                  <td style={td}>{c.empresa_nome ?? `#${c.tenant_id}`}</td>
                  <td style={td}>{c.cnpj}</td>
                  <td style={td}>{c.pacote_nome}</td>
                  <td style={td}>
                    {c.status === 'ativo'
                      ? <span style={{ fontWeight: 700, color: c.uso_periodo >= c.notas_incluidas ? '#FF3B30' : 'inherit' }}>
                          {c.uso_periodo}/{c.notas_incluidas}
                        </span>
                      : '—'}
                  </td>
                  <td style={td}>{fmtData(c.inicio)} → {c.fim ? fmtData(c.fim) : 'aberta'}</td>
                  <td style={td}>{c.status}</td>
                  <td style={td}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {c.status !== 'ativo' && (
                        <button onClick={() => mudarStatus(c.id, 'ativo')}
                          style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #34C759', background: 'transparent', color: '#34C759', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Ativar</button>
                      )}
                      {c.status === 'ativo' && (
                        <button onClick={() => mudarStatus(c.id, 'suspenso')}
                          style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #FF9500', background: 'transparent', color: '#FF9500', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Suspender</button>
                      )}
                      {c.status !== 'cancelado' && (
                        <button onClick={() => mudarStatus(c.id, 'cancelado')}
                          style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #FF3B30', background: 'transparent', color: '#FF3B30', fontWeight: 600, cursor: 'pointer', fontSize: 12 }}>Cancelar</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
