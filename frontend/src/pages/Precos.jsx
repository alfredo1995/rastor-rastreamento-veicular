/**
 * Tabela de Preços — a referência do RASTOR, na área do master.
 *
 * Duas coisas diferentes convivem aqui, e a distinção importa:
 *
 *   as FAIXAS de mensalidade (`platform_plans`)  — quanto custa o RASTOR
 *   os PACOTES dos módulos (`catalogo_pacotes`)  — quanto custa cada adicional
 *
 * Editar aqui muda o preço de quem contratar daqui para a frente. O que uma
 * empresa específica paga fica no cadastro dela, na aba Plano e Módulos —
 * inclusive o desconto negociado, que existe para que dar desconto a um
 * cliente não exija editar o pacote de todos.
 */
import { useEffect, useState } from 'react'
import api from '../services/api'
import { Toast } from '../utils/ui'
import PageHeader from '../components/PageHeader'

const dinheiro = (v) =>
  v == null ? '—' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`

const faixaTexto = (p) => {
  if (p.sob_consulta) return `Acima de ${(p.min_veiculos - 1).toLocaleString('pt-BR')} placas`
  if (p.min_veiculos <= 1) return `Até ${p.max_veiculos} placas`
  return `${p.min_veiculos.toLocaleString('pt-BR')} a ${p.max_veiculos.toLocaleString('pt-BR')} placas`
}

const mensalidadeTexto = (p) => {
  if (p.sob_consulta) return 'Sob consulta'
  // A primeira faixa cobra por placa com piso — mostrar só o valor esconderia
  // a regra, e quem lê a tabela precisa dela para responder um cliente.
  if (p.valor_por_veiculo > 0) {
    return `${dinheiro(p.valor_por_veiculo)} por placa · mínimo ${dinheiro(p.valor_minimo)}`
  }
  return `${dinheiro(p.valor)}/mês`
}

export default function Precos() {
  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [toast, setToast] = useState('')
  const [editando, setEditando] = useState(null)

  /**
   * Três rotas deste módulo não tinham tela — achadas em 25/08/2026 pela
   * guarda de contrato de rotas:
   *
   *   GET  /admin/precos/catalogo  quais módulos existem, e em que unidade
   *   POST /admin/precos/pacotes   criar pacote (a tela só editava os antigos)
   *   GET  /admin/precos/consumo   o que cada empresa consumiu no mês
   *
   * A terceira é a que faltava para a tabela deixar de ser só referência: sem
   * ela o master vê QUANTO custa e nunca vê QUANTO foi usado — e o preço só
   * vira fatura quando alguém compara os dois.
   */
  const [catalogo, setCatalogo] = useState([])
  const [consumo, setConsumo] = useState(null)
  const [carregandoConsumo, setCarregandoConsumo] = useState(false)
  const [criando, setCriando] = useState(null)

  async function carregar() {
    setCarregando(true)
    try {
      const { data } = await api.get('/admin/precos/tabela')
      setDados(data.data)
      setErro('')
    } catch (e) {
      setErro(e?.response?.data?.message || 'Não foi possível carregar a tabela.')
    } finally {
      setCarregando(false)
    }
  }
  useEffect(() => { carregar() }, [])

  useEffect(() => {
    // O catálogo é metadado (quais módulos existem, como se contam). Sem ele o
    // formulário de pacote novo pediria o módulo como texto livre, e um nome
    // fora do catálogo cria pacote que nenhum medidor alcança.
    api.get('/admin/precos/catalogo')
      .then((r) => setCatalogo(r.data.data || []))
      .catch(() => setCatalogo([]))
  }, [])

  async function verConsumo() {
    setCarregandoConsumo(true)
    try {
      const { data } = await api.get('/admin/precos/consumo')
      setConsumo(data.data)
    } catch (e) {
      setErro(e?.response?.data?.message || 'Não foi possível ler o consumo.')
    } finally {
      setCarregandoConsumo(false)
    }
  }

  async function criarPacote(e) {
    e.preventDefault()
    try {
      await api.post('/admin/precos/pacotes', {
        modulo: criando.modulo,
        nome: criando.nome,
        descricao: criando.descricao ?? '',
        franquia: Number(criando.franquia) || 0,
        valor_mensal: Number(criando.valor_mensal) || 0,
        valor_excedente:
          criando.valor_excedente === '' || criando.valor_excedente == null
            ? null
            : Number(criando.valor_excedente),
      })
      setCriando(null)
      setToast('Pacote criado.')
      setTimeout(() => setToast(''), 2400)
      carregar()
    } catch (err) {
      setErro(err?.response?.data?.message || 'Erro ao criar o pacote.')
    }
  }

  async function salvarPacote(e) {
    e.preventDefault()
    try {
      const p = editando
      await api.put(`/admin/precos/pacotes/${p.id}`, {
        nome: p.nome,
        descricao: p.descricao ?? '',
        franquia: Number(p.franquia) || 0,
        valor_mensal: Number(p.valor_mensal) || 0,
        // Vazio vira null, e null aqui significa "não admite excedente" — o
        // módulo PARA ao esgotar a franquia. Zero significaria excedente de
        // graça, que é outra coisa.
        valor_excedente: p.valor_excedente === '' || p.valor_excedente == null ? null : Number(p.valor_excedente),
        valor_avulso: p.valor_avulso === '' || p.valor_avulso == null ? null : Number(p.valor_avulso),
      })
      setEditando(null)
      setToast('Pacote atualizado.')
      setTimeout(() => setToast(''), 2400)
      carregar()
    } catch (err) {
      setErro(err?.response?.data?.message || 'Erro ao salvar.')
    }
  }

  if (carregando) return <div className="ios-card" style={{ padding: 40, textAlign: 'center' }}>Carregando tabela…</div>
  if (!dados) return <div className="ios-card" style={{ padding: 24, color: 'var(--color-red)' }}>{erro}</div>

  const modulos = dados.catalogo.modulos
  const porModulo = (chave) => dados.pacotes.filter((p) => p.modulo === chave)

  const moduloDoCatalogo = (chave) => catalogo.find((c) => c.modulo === chave || c.chave === chave)

  return (
    <div>
      <PageHeader
        title="Módulos e Preços"
        icon="MP"
        color="green"
        subtitle="Os pacotes que a plataforma vende às empresas, e o consumo de cada mês."
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={verConsumo} disabled={carregandoConsumo}>
              {carregandoConsumo ? 'Apurando...' : '📊 Consumo do mês'}
            </button>
            <button
              className="ios-btn ios-btn-sm"
              onClick={() => setCriando({ modulo: catalogo[0]?.modulo ?? catalogo[0]?.chave ?? '', nome: '', franquia: 0, valor_mensal: 0, valor_excedente: '' })}
              disabled={catalogo.length === 0}
              title={catalogo.length === 0 ? 'Catálogo de módulos indisponível' : undefined}
            >
              + Pacote
            </button>
          </div>
        }
      />

      {consumo && (
        <div className="ios-card" style={{ padding: 16, margin: '16px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <strong>Consumo · {consumo.periodo}</strong>
            <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => setConsumo(null)}>Fechar</button>
          </div>
          {(consumo.empresas ?? []).length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Nenhuma empresa ativa.</div>
          ) : (
            <table className="ios-table">
              <thead>
                <tr><th>Empresa</th><th>Veículos</th><th>Plano</th><th>Módulos medidos</th><th>Total/mês</th></tr>
              </thead>
              <tbody>
                {consumo.empresas.map((e) => (
                  <tr key={e.tenant_id}>
                    <td style={{ fontWeight: 600 }}>{e.empresa}</td>
                    <td>{e.veiculos}</td>
                    <td>{e.plano}</td>
                    <td style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                      {(e.modulos ?? []).length === 0
                        ? '—'
                        : e.modulos.map((m) => `${m.nome}: ${m.uso}/${m.franquia ?? '∞'}`).join(' · ')}
                    </td>
                    <td style={{ fontVariantNumeric: 'tabular-nums' }}>{dinheiro(e.total_mensal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {criando && (
        <div className="ios-modal-overlay">
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setCriando(null)}>Fechar</button>
              <h2>Novo pacote</h2>
              <div style={{ width: 44 }} />
            </div>
            <form className="ios-modal-body" onSubmit={criarPacote}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Módulo</label>
              <select
                value={criando.modulo}
                onChange={(e) => setCriando({ ...criando, modulo: e.target.value })}
                style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', marginBottom: 12 }}
              >
                {catalogo.map((c) => (
                  <option key={c.modulo ?? c.chave} value={c.modulo ?? c.chave}>
                    {c.nome ?? c.modulo ?? c.chave}
                  </option>
                ))}
              </select>
              {/* A unidade sai do catálogo, e não de um rótulo escrito à mão:
                  "franquia 100" significa coisas diferentes em notas, mensagens
                  e consultas de placa. */}
              {moduloDoCatalogo(criando.modulo)?.unidade && (
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: -8, marginBottom: 12 }}>
                  Contado em: {moduloDoCatalogo(criando.modulo).unidade}
                </div>
              )}

              {[
                { k: 'nome', r: 'Nome do pacote', t: 'text' },
                { k: 'franquia', r: 'Franquia (por mês)', t: 'number' },
                { k: 'valor_mensal', r: 'Valor mensal (R$)', t: 'number' },
                { k: 'valor_excedente', r: 'Valor do excedente (vazio = módulo para ao esgotar)', t: 'number' },
              ].map((f) => (
                <div key={f.k} style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{f.r}</label>
                  <input
                    type={f.t}
                    value={criando[f.k] ?? ''}
                    onChange={(e) => setCriando({ ...criando, [f.k]: e.target.value })}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--color-separator)', boxSizing: 'border-box' }}
                  />
                </div>
              ))}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 18 }}>
                <button type="button" className="ios-btn ios-btn-secondary" onClick={() => setCriando(null)}>Cancelar</button>
                <button type="submit" className="ios-btn" disabled={!criando.nome?.trim() || !criando.modulo}>Criar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <p style={{ marginTop: -8, marginBottom: 20, fontSize: 14, color: 'var(--color-text-secondary)' }}>
        A referência comercial do RASTOR. Editar aqui vale para quem contratar
        daqui em diante — o que cada empresa paga hoje fica no cadastro dela.
      </p>

      {erro ? (
        <div style={{ background: 'rgba(255,59,48,0.1)', color: 'var(--color-red)', padding: '12px 16px', borderRadius: 10, marginBottom: 16, fontSize: 14 }}>{erro}</div>
      ) : null}

      {dados.catalogo.tabelas.map((t) => {
        const faixas = dados.planos.filter((p) => p.tabela === t.valor && p.da_tabela)
        if (!faixas.length) return null
        return (
          <div key={t.valor} className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{t.rotulo}</div>
              <span className={`ios-badge ${t.setupPadrao === 0 ? 'ios-badge-green' : 'ios-badge-gray'}`}>
                SETUP {t.setupPadrao === 0 ? 'GRÁTIS' : dinheiro(t.setupPadrao)}
              </span>
            </div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 14 }}>
              {t.valor === 'trackmax'
                ? 'Empresas que usam a plataforma de rastreamento TrackMax.'
                : 'Empresas que usam qualquer outra plataforma de rastreamento.'}
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="ios-table" style={{ width: '100%' }}>
                <thead>
                  <tr><th>Faixa</th><th style={{ textAlign: 'right' }}>Mensalidade</th></tr>
                </thead>
                <tbody>
                  {faixas.map((p) => (
                    <tr key={p.id}>
                      <td>{faixaTexto(p)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {mensalidadeTexto(p)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}

      <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 4 }}>Módulos e serviços adicionais</div>
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
          Contratados por empresa, no cadastro dela. O uso do mês aparece lá.
        </div>

        {modulos.map((m) => {
          const pacotes = porModulo(m.chave)
          return (
            <div key={m.chave} style={{ marginBottom: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                <span style={{ fontSize: 18 }}>{m.icone}</span>
                <span style={{ fontWeight: 700, fontSize: 15 }}>{m.nome}</span>
                {m.franquia_gratuita > 0 ? (
                  <span className="ios-badge ios-badge-green">
                    {m.franquia_gratuita} {m.unidade_plural}/mês grátis
                  </span>
                ) : null}
                {!m.se_mede ? <span className="ios-badge ios-badge-gray">SEM MEDIÇÃO</span> : null}
              </div>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 8 }}>
                {m.descricao}{m.observacao ? ` ${m.observacao}` : ''}
              </div>

              {pacotes.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--color-text-tertiary)', paddingLeft: 26 }}>
                  Sem pacote no catálogo.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="ios-table" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th>Pacote</th>
                        <th style={{ textAlign: 'right' }}>Franquia</th>
                        <th style={{ textAlign: 'right' }}>Mensal</th>
                        <th style={{ textAlign: 'right' }}>Excedente</th>
                        <th style={{ textAlign: 'right' }}>Avulso</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {pacotes.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <div style={{ fontWeight: 500 }}>{p.nome}</div>
                            {p.descricao ? (
                              <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{p.descricao}</div>
                            ) : null}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {p.franquia > 0 ? `${p.franquia} ${m.unidade_plural}` : '—'}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 600 }}>
                            {p.valor_mensal > 0 ? dinheiro(p.valor_mensal) : '—'}
                          </td>
                          <td style={{ textAlign: 'right' }} title={
                            p.valor_excedente == null
                              ? 'Sem excedente: ao esgotar a franquia o módulo para até trocar de pacote.'
                              : 'Preço por unidade acima da franquia.'
                          }>
                            {p.valor_excedente == null
                              ? <span style={{ color: 'var(--color-text-tertiary)' }}>não admite</span>
                              : dinheiro(p.valor_excedente)}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {p.valor_avulso == null ? '—' : dinheiro(p.valor_avulso)}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              onClick={() => setEditando({ ...p })}
                              title="Editar preço"
                              style={{
                                border: 'none', cursor: 'pointer', width: 30, height: 30,
                                borderRadius: 8, background: 'var(--color-orange)', color: '#fff', fontWeight: 700, fontSize: 15,
                              }}
                            >✏️</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="ios-card" style={{ padding: 20, marginBottom: 40 }}>
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 10 }}>O que o setup inclui</div>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 14, lineHeight: 1.7 }}>
          {dados.catalogo.setup.inclui.map((i) => <li key={i}>{i}</li>)}
        </ul>
        <div style={{
          marginTop: 14, padding: '10px 14px', borderRadius: 8, fontSize: 13,
          background: 'rgba(255,149,0,0.10)', color: '#8a5200',
        }}>
          {dados.catalogo.setup.nao_inclui}
        </div>
      </div>

      {editando ? (
        <div
          className="ios-modal-overlay"
          onClick={(e) => { if (e.target === e.currentTarget) setEditando(null) }}
          style={{ display: 'block', position: 'fixed', inset: 0, zIndex: 1000, overflowY: 'auto', background: 'rgba(0,0,0,0.45)', padding: '24px 16px' }}
        >
          <form
            onSubmit={salvarPacote}
            className="ios-card"
            style={{ maxWidth: 520, margin: '0 auto', padding: 20 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 16 }}>Editar pacote</div>

            <div className="cadastro-campo">
              <label>Nome</label>
              <input value={editando.nome} onChange={(e) => setEditando({ ...editando, nome: e.target.value })} required />
            </div>
            <div className="cadastro-campo">
              <label>Descrição</label>
              <input value={editando.descricao ?? ''} onChange={(e) => setEditando({ ...editando, descricao: e.target.value })} />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0 }}>
              <div className="cadastro-campo">
                <label>Franquia mensal</label>
                <input type="number" min="0" value={editando.franquia} onChange={(e) => setEditando({ ...editando, franquia: e.target.value })} />
              </div>
              <div className="cadastro-campo">
                <label>Mensalidade (R$)</label>
                <input type="number" min="0" step="0.01" value={editando.valor_mensal} onChange={(e) => setEditando({ ...editando, valor_mensal: e.target.value })} />
              </div>
              <div className="cadastro-campo">
                <label>Excedente (R$)</label>
                <input
                  type="number" min="0" step="0.01"
                  value={editando.valor_excedente ?? ''}
                  onChange={(e) => setEditando({ ...editando, valor_excedente: e.target.value })}
                />
                <div className="cadastro-ajuda">
                  Em branco: o módulo <strong>para</strong> ao esgotar a franquia. Zero seria excedente de graça.
                </div>
              </div>
              <div className="cadastro-campo">
                <label>Avulso (R$)</label>
                <input
                  type="number" min="0" step="0.01"
                  value={editando.valor_avulso ?? ''}
                  onChange={(e) => setEditando({ ...editando, valor_avulso: e.target.value })}
                />
                <div className="cadastro-ajuda">Preço por unidade para quem não tem pacote.</div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <button type="button" className="ios-btn ios-btn-plain" onClick={() => setEditando(null)}>Cancelar</button>
              <button type="submit" className="ios-btn ios-btn-primary">Salvar</button>
            </div>
          </form>
        </div>
      ) : null}

      <Toast message={toast} />
    </div>
  )
}
