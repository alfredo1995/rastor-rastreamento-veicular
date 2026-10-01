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

const CHIP_P = {
  blue:   { cor: 'var(--color-blue)',           fundo: 'rgba(0,122,255,0.10)' },
  purple: { cor: 'var(--color-purple)',         fundo: 'rgba(175,82,222,0.12)' },
  green:  { cor: 'var(--color-green)',          fundo: 'rgba(52,199,89,0.14)' },
  orange: { cor: 'var(--color-orange)',         fundo: 'rgba(255,149,0,0.14)' },
  gray:   { cor: 'var(--color-text-secondary)', fundo: 'var(--color-surface-tertiary)' },
}

/** Chip colorido por TIPO de informação (padrão do painel). */
function ChipP({ cor = 'blue', icone, children }) {
  const c = CHIP_P[cor] ?? CHIP_P.blue
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600,
      color: c.cor, background: c.fundo, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums',
    }}>{icone && <span>{icone}</span>}{children}</span>
  )
}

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
            <div style={{ textAlign: 'center', padding: '24px 12px' }}>
              <div style={{ fontSize: 38, marginBottom: 8, lineHeight: 1 }}>🏢</div>
              <div style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>Nenhuma empresa ativa no período.</div>
            </div>
          ) : (
            /* Uma empresa por CARTÃO. Era tabela de cinco colunas, e a última
               — o total do mês, que é o motivo de abrir este painel — ficava
               fora da tela no celular. */
            <div>
              {consumo.empresas.map((e) => (
                <div key={e.tenant_id} className="ios-card" style={{
                  padding: 14, paddingLeft: 16, marginBottom: 10,
                  borderLeft: `4px solid ${Number(e.total_mensal) > 0 ? 'var(--color-green)' : 'var(--color-text-tertiary)'}`,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{e.empresa}</span>
                    <span style={{
                      marginLeft: 'auto', fontSize: 16, fontWeight: 700,
                      color: 'var(--color-green)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap',
                    }}>{dinheiro(e.total_mensal)}</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: (e.modulos ?? []).length ? 8 : 0 }}>
                    <ChipP cor="blue" icone="🚗">{e.veiculos} veículo(s)</ChipP>
                    <ChipP cor="purple" icone="📦">{e.plano}</ChipP>
                  </div>
                  {(e.modulos ?? []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {e.modulos.map((m, i) => {
                        // Estourou a franquia = laranja. Era texto corrido
                        // ("NFS-e: 12/10 · SMS: 3/50"), e o que passou do
                        // limite tinha a mesma cara do que sobrou.
                        const estourou = m.franquia != null && Number(m.uso) > Number(m.franquia)
                        return (
                          <ChipP key={i} cor={estourou ? 'orange' : 'gray'} icone={estourou ? '⚠️' : '📊'}>
                            {m.nome}: {m.uso}/{m.franquia ?? '∞'}
                          </ChipP>
                        )
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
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
            {/* Faixa de preço por quantidade de veículos: duas colunas só, mas
                em cartão ela acompanha o resto da tela e cabe num toque. */}
            <div>
              {faixas.map((p) => (
                <div key={p.id} className="ios-card" style={{
                  padding: '10px 14px', marginBottom: 8,
                  borderLeft: '4px solid var(--color-blue)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  gap: 10, flexWrap: 'wrap',
                }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{faixaTexto(p)}</span>
                  <span style={{
                    fontWeight: 700, fontSize: 15, whiteSpace: 'nowrap',
                    color: 'var(--color-green)', fontVariantNumeric: 'tabular-nums',
                  }}>{mensalidadeTexto(p)}</span>
                </div>
              ))}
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
                /* Um pacote por CARTÃO. Era tabela de SEIS colunas: no celular
                   saíam da tela o excedente — o preço do que passa da franquia
                   — e o botão de editar. Quem define preço precisa dos dois. */
                <div>
                  {pacotes.map((p) => (
                    <div key={p.id} className="ios-card" style={{
                      padding: 12, paddingLeft: 14, marginBottom: 8,
                      borderLeft: `4px solid ${p.valor_excedente == null ? 'var(--color-orange)' : 'var(--color-green)'}`,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                        <span style={{ fontWeight: 700, fontSize: 14 }}>{p.nome}</span>
                        <div className="acoes-cartao" style={{ marginLeft: 'auto' }}>
                          <button
                            type="button"
                            onClick={() => setEditando({ ...p })}
                            title="Editar preço"
                            style={{
                              border: 'none', cursor: 'pointer', width: 30, height: 30,
                              borderRadius: 8, background: 'var(--color-orange)', color: '#fff', fontWeight: 700, fontSize: 15,
                            }}
                          >✏️</button>
                        </div>
                      </div>

                      {p.descricao ? (
                        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 8 }}>{p.descricao}</div>
                      ) : null}

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <ChipP cor="blue" icone="📦">
                          {p.franquia > 0 ? `${p.franquia} ${m.unidade_plural}` : 'sem franquia'}
                        </ChipP>
                        <ChipP cor="green" icone="💰">
                          {p.valor_mensal > 0 ? `${dinheiro(p.valor_mensal)}/mês` : 'sem mensalidade'}
                        </ChipP>
                        {/* "Não admite excedente" NÃO é um traço: quer dizer
                            que ao esgotar a franquia o módulo PARA até trocar
                            de pacote. Merece laranja, e a frase inteira. */}
                        {p.valor_excedente == null
                          ? <ChipP cor="orange" icone="🚫">para ao esgotar a franquia</ChipP>
                          : <ChipP cor="purple" icone="➕">{dinheiro(p.valor_excedente)} por excedente</ChipP>}
                        {p.valor_avulso != null && (
                          <ChipP cor="gray" icone="🏷️">{dinheiro(p.valor_avulso)} avulso</ChipP>
                        )}
                      </div>
                    </div>
                  ))}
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
