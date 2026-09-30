/**
 * Minha Conta — o que a empresa contratou, e o que ainda pode ter.
 *
 * ─── Por que esta tela deixou de ser o segundo fator ──────────────────
 *
 * Em 26/09/2026 o dono pediu: o cliente abre "Minha Conta" querendo saber o
 * que ele PAGA — plano, faixa, módulos ativos — e não encontrava nada disso em
 * lugar nenhum. Os módulos que ele não tem ficam à mostra, com "Quero ativar",
 * porque módulo que o cliente não sabe que existe é venda que nunca começa.
 *
 * "Quero ativar" NÃO ativa: avisa o comercial por e-mail. Ativar mexe em preço
 * e cobrança, e isso é conversa — ver `empresa.contratacao.ts`.
 *
 * A contratação só aparece para admin e financeiro, os perfis que a API deixa
 * ler `/empresa`. Mostrar ao técnico um "quero ativar" é pedir uma decisão que
 * ele não tem como tomar.
 */
import { useEffect, useState } from 'react'
import api from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import { dataBr, dataDoInstanteBr } from '../utils/formatting'

const PERFIS_QUE_VEEM_A_CONTRATACAO = ['admin', 'financeiro']

const NOME_DO_PERFIL = {
  admin: 'Administrador',
  financeiro: 'Financeiro',
  supervisor: 'Supervisor',
  vendedor: 'Vendedor',
  instalador: 'Técnico instalador',
  suporte: 'Suporte',
  super_admin: 'Administrador da plataforma',
}

function dinheiro(v) {
  if (v == null) return '—'
  return Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/*
 * As duas datas desta tela NAO sao do mesmo tipo, e um formatador so errava as
 * duas por motivos opostos:
 *
 *   "Cliente desde"  e `tenants.created_at`, um INSTANTE — o fuso de quem le e
 *                    o certo: quem se cadastrou as 22h de 03/09 em Sao Paulo
 *                    virou cliente no dia 3, e em UTC apareceria dia 4;
 *   "desde <inicio>" e `tenant_assinaturas.inicio`, coluna DATE — sem
 *                    `timeZone: 'UTC'` o dia 01/09 aparece como 31/08 no
 *                    Brasil, e a assinatura parece ter comecado no mes anterior.
 *
 * Por isso os dois formatadores vem de `utils/formatting`, onde a escolha fica
 * visivel em quem chama. Ver `config/data-do-painel.test.ts`.
 */

const cartao = { padding: 20, marginTop: 16 }
const secundario = { color: 'var(--color-text-secondary)', fontSize: 13 }

function Linha({ rotulo, valor }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--color-border, rgba(0,0,0,.06))' }}>
      <span style={secundario}>{rotulo}</span>
      <span style={{ fontWeight: 600, textAlign: 'right' }}>{valor}</span>
    </div>
  )
}

function Selo({ ativo }) {
  return (
    <span
      style={{
        fontSize: 11,
        fontWeight: 700,
        padding: '2px 8px',
        borderRadius: 99,
        whiteSpace: 'nowrap',
        color: ativo ? 'var(--color-green, #16a34a)' : 'var(--color-text-secondary)',
        background: ativo ? 'var(--color-green-bg, #e7f6ec)' : 'var(--color-bg-secondary, #f2f2f7)',
      }}
    >
      {ativo ? 'ATIVO' : 'NÃO CONTRATADO'}
    </span>
  )
}

/** Chip colorido para dar cor à informação (valor, plano...). */
function Chip({ children, cor, fundo }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600,
      padding: '3px 9px', borderRadius: 99, whiteSpace: 'nowrap',
      background: fundo || 'var(--color-surface-tertiary)', color: cor || 'var(--color-text-secondary)',
    }}>{children}</span>
  )
}

/**
 * Seção no formato do "Visualizar Cliente": cabeçalho com ícone ACIMA de um box
 * cinza. Dá a mesma delimitação visível das outras telas.
 */
function Secao({ titulo, icone, children }) {
  return (
    <div style={{ marginTop: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, padding: '0 2px' }}>
        {icone && <span style={{ color: 'var(--color-blue)', display: 'flex' }}>{icone}</span>}
        <span style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, color: 'var(--color-text-secondary)' }}>{titulo}</span>
      </div>
      <div style={{ background: 'var(--color-surface-secondary)', borderRadius: 'var(--radius-md)', padding: '4px 16px' }}>
        {children}
      </div>
    </div>
  )
}

const svgIcone = (d) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{d}</svg>
)
const ICONE_CONTRATO = svgIcone(<><rect x="3" y="4" width="18" height="16" rx="2" /><line x1="3" y1="10" x2="21" y2="10" /><line x1="7" y1="15" x2="13" y2="15" /></>)
const ICONE_MODULOS = svgIcone(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>)
const ICONE_VITRINE = svgIcone(<><path d="M4 7h16l-1 13H5L4 7z" /><path d="M9 7a3 3 0 0 1 6 0" /></>)

export default function MinhaConta() {
  const { user } = useAuth()
  const veContratacao = PERFIS_QUE_VEEM_A_CONTRATACAO.includes(user?.perfil)

  const [dados, setDados] = useState(null)
  const [carregando, setCarregando] = useState(veContratacao)
  const [erro, setErro] = useState('')

  // O pedido de ativação em andamento: qual módulo, a mensagem, e o resultado.
  const [pedindo, setPedindo] = useState(null)
  const [mensagem, setMensagem] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [pedidos, setPedidos] = useState({})

  useEffect(() => {
    if (!veContratacao) return
    api
      .get('/empresa/contratacao')
      .then((r) => setDados(r.data?.data ?? null))
      .catch((e) => setErro(e.response?.data?.message || 'Não foi possível carregar os dados da contratação.'))
      .finally(() => setCarregando(false))
  }, [veContratacao])

  async function enviarPedido(e) {
    e.preventDefault()
    const modulo = pedindo
    setEnviando(true)
    try {
      await api.post('/empresa/contratacao/interesse', { modulo: modulo.modulo, mensagem })
      setPedidos((p) => ({ ...p, [modulo.modulo]: { ok: true, texto: 'Pedido enviado! Nosso comercial vai entrar em contato.' } }))
      setPedindo(null)
      setMensagem('')
    } catch (err) {
      setPedidos((p) => ({
        ...p,
        [modulo.modulo]: { ok: err.response?.status === 429, texto: err.response?.data?.message || 'Não foi possível enviar o pedido.' },
      }))
      setPedindo(null)
    } finally {
      setEnviando(false)
    }
  }

  const ativos = dados?.modulos?.filter((m) => m.contratado) ?? []
  const disponiveis = dados?.modulos?.filter((m) => !m.contratado) ?? []

  return (
    <div style={{ padding: 20, maxWidth: 760, margin: '0 auto' }}>
      {/* Cartão de identidade: antes eram um `<h1>` e uma linha de texto
          corrida com nome·email·perfil. Agora o usuário se vê — avatar com a
          inicial, nome em destaque, e-mail, e o perfil como selo. */}
      <div className="ios-card" style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{
          width: 56, height: 56, flexShrink: 0, borderRadius: 'var(--radius-full)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 22,
          color: 'var(--color-blue)', background: 'rgba(0,122,255,0.12)', border: '2px solid var(--color-blue)',
        }}>{String(user?.nome || '?').trim().charAt(0).toUpperCase()}</div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 650 }}>{user?.nome || 'Minha conta'}</div>
          <div style={{ ...secundario, fontSize: 14 }}>{user?.email}</div>
          <div style={{ marginTop: 6 }}>
            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 99, color: 'var(--color-blue)', background: 'rgba(0,122,255,0.12)', textTransform: 'uppercase', letterSpacing: 0.3 }}>
              {NOME_DO_PERFIL[user?.perfil] ?? user?.perfil}
            </span>
          </div>
        </div>
      </div>

      {erro && <div className="ios-alert ios-alert-error" style={{ margin: '16px 0' }}>{erro}</div>}
      {carregando && <p style={secundario}>Carregando…</p>}

      {!veContratacao && (
        <div className="ios-card" style={cartao}>
          <p style={{ margin: 0, fontSize: 14 }}>
            Os detalhes do plano contratado ficam com o administrador da sua empresa.
          </p>
        </div>
      )}

      {dados && (
        <>
          {/* A contratação: quem é, desde quando, quanto paga. */}
          <Secao titulo="Sua contratação" icone={ICONE_CONTRATO}>
            <Linha rotulo="Empresa" valor={dados.empresa.nome} />
            <Linha rotulo="CNPJ" valor={dados.empresa.cnpj} />
            <Linha rotulo="Cliente desde" valor={dataDoInstanteBr(dados.empresa.cliente_desde)} />
            <Linha rotulo="Plano" valor={<Chip cor="var(--color-blue)" fundo="rgba(0,122,255,0.12)">{dados.plano.nome ?? 'Sem plano definido'}</Chip>} />
            {dados.plano.faixa && <Linha rotulo="Faixa" valor={dados.plano.faixa} />}
            <Linha rotulo="Veículos cadastrados" valor={dados.veiculos} />
            <Linha
              rotulo="Mensalidade do plano"
              valor={dados.plano.sob_consulta ? 'Sob consulta' : dinheiro(dados.plano.valor_mensal)}
            />
            <Linha rotulo="Total mensal (plano + módulos)" valor={<Chip cor="var(--color-green)" fundo="rgba(52,199,89,0.14)">{dinheiro(dados.total_mensal)}</Chip>} />
          </Secao>
          {dados.faixa_sugerida && (
            <p style={{ ...secundario, color: 'var(--color-orange, #b45309)', marginTop: 10 }}>
              Pela quantidade de veículos, sua frota se encaixa na faixa <strong>{dados.faixa_sugerida.nome}</strong>.
            </p>
          )}

          {/* O que já está ativo. */}
          <Secao titulo="Módulos ativos" icone={ICONE_MODULOS}>
            {ativos.length === 0 && (
              <p style={{ ...secundario, margin: '10px 0' }}>Nenhum módulo adicional contratado ainda.</p>
            )}
            {ativos.map((m) => (
              <div key={m.modulo} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0', borderBottom: '1px solid var(--color-border, rgba(0,0,0,.06))' }}>
                <span style={{ fontSize: 22 }}>{m.icone}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>{m.nome}</strong>
                    <Selo ativo />
                  </div>
                  <div style={secundario}>
                    {m.pacote ? `Pacote ${m.pacote.nome}` : 'Avulso'}
                    {m.valor_mensal > 0 && ` · ${dinheiro(m.valor_mensal)}/mês`}
                    {m.inicio && ` · desde ${dataBr(m.inicio)}`}
                  </div>
                  {m.se_mede && (
                    <div style={secundario}>
                      Uso no mês: {m.uso} {m.uso === 1 ? m.unidade : m.unidade_plural}
                      {m.franquia_total > 0 && ` de ${m.franquia_total} inclusas`}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </Secao>

          {/* A vitrine: o que ainda não tem. */}
          {disponiveis.length > 0 && (
            <Secao titulo="Leve mais para sua operação" icone={ICONE_VITRINE}>
              <p style={{ ...secundario, margin: '10px 0 0' }}>
                Módulos que sua empresa ainda não tem. Clique em <strong>Quero ativar</strong> e nosso
                comercial entra em contato — nada é cobrado sem a sua confirmação.
              </p>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12, marginTop: 12 }}>
                {disponiveis.map((m) => {
                  const pedido = pedidos[m.modulo]
                  const aPartirDe = dados.a_partir_de?.[m.modulo]
                  return (
                    <div
                      key={m.modulo}
                      style={{
                        border: '1px solid var(--color-border, rgba(0,0,0,.08))',
                        borderRadius: 12,
                        padding: 14,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontSize: 26 }}>{m.icone}</span>
                        <Selo ativo={false} />
                      </div>
                      <strong>{m.nome}</strong>
                      <span style={secundario}>{m.descricao}</span>
                      {m.observacao && <span style={{ ...secundario, fontSize: 12 }}>{m.observacao}</span>}
                      {aPartirDe != null && (
                        <span style={{ fontSize: 13 }}>
                          a partir de <strong>{dinheiro(aPartirDe)}</strong>/mês
                        </span>
                      )}
                      <div style={{ flex: 1 }} />
                      {pedido ? (
                        <span style={{ fontSize: 13, color: pedido.ok ? 'var(--color-green, #16a34a)' : 'var(--color-red)' }}>
                          {pedido.texto}
                        </span>
                      ) : (
                        <button className="ios-btn ios-btn-primary" onClick={() => { setPedindo(m); setMensagem('') }}>
                          Quero ativar
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </Secao>
          )}
        </>
      )}

      {/* Confirmação do pedido, com espaço para o cliente dizer o que precisa. */}
      {pedindo && (
        <div className="ios-modal-overlay" onClick={() => !enviando && setPedindo(null)}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="ios-modal-header">
              <h2>{pedindo.icone} Quero ativar {pedindo.nome}</h2>
            </div>
            <form onSubmit={enviarPedido}>
              <div className="ios-modal-body">
                <p style={{ fontSize: 14, marginTop: 0 }}>
                  Vamos avisar nosso comercial ({dados?.email_do_comercial}) que sua empresa deseja
                  ativar este módulo. Você recebe o contato no e-mail <strong>{user?.email}</strong>.
                </p>
                <label style={{ fontSize: 13, ...secundario }}>Quer contar algo a mais? (opcional)</label>
                <textarea
                  value={mensagem}
                  onChange={(e) => setMensagem(e.target.value)}
                  maxLength={1000}
                  rows={4}
                  placeholder="Ex.: preciso emitir cerca de 200 notas por mês"
                  style={{ width: '100%', marginTop: 6 }}
                />
              </div>
              <div className="ios-modal-body" style={{ display: "flex", gap: 8, justifyContent: "flex-end", paddingTop: 0 }}>
                <button type="button" className="ios-btn" disabled={enviando} onClick={() => setPedindo(null)}>
                  Cancelar
                </button>
                <button type="submit" className="ios-btn ios-btn-primary" disabled={enviando}>
                  {enviando ? 'Enviando…' : 'Enviar pedido'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
