/**
 * AUDITORIA — quem fez o que, e quando.
 *
 * A trilha nasceu junto desta tela de propósito. Uma tabela que só se consulta
 * por `psql` não é prestação de contas: é dado guardado. Este projeto já
 * repetiu o defeito de entregar rota sem tela vezes o bastante para o hábito
 * ter virado regra.
 *
 * O que a tela precisa dizer, e por isso está escrito nela e não só no código:
 * a trilha guarda o NOME do campo que mudou, nunca o valor. Quem abrir
 * esperando "de 90 para 120" precisa descobrir o limite aqui, e não depois de
 * meia hora procurando o filtro que mostraria isso.
 */

import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import PageSizeSelect, { lerPorPaginaSalvo, salvarPorPagina } from '../components/PageSizeSelect'
import TableScroller from '../components/TableScroller'
import { baixarCsv } from '../utils/planilha'
import { nomeDaAcao, nomeDoModulo, nomeDoPerfil } from '../utils/termosDaAuditoria'

const card = {
  background: 'var(--color-bg-elevated, #fff)',
  borderRadius: 12,
  border: '1px solid var(--color-separator)',
  padding: '16px 18px',
}

const input = {
  padding: '8px 12px',
  borderRadius: 10,
  border: '1px solid var(--color-separator)',
  fontSize: 14,
  background: 'var(--color-bg-elevated, #fff)',
  color: 'var(--color-text)',
}

/** Data e hora juntas: numa trilha, o minuto é metade da resposta. */
function quando(iso) {
  if (!iso) return '-'
  const d = new Date(iso)
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

/**
 * Verde para o que aconteceu, vermelho para o que foi recusado.
 *
 * A distinção é o motivo de 401 e 403 entrarem na trilha: uma tentativa negada
 * é evento de segurança, e ela não pode ficar com a mesma cara de uma ação
 * bem-sucedida no meio da lista.
 */
function corDoStatus(s) {
  if (s >= 400) return '#FF3B30'
  return '#34C759'
}

function Etiqueta({ texto, cor }) {
  return (
    <span style={{
      display: 'inline-block', padding: '3px 10px', borderRadius: 999,
      background: `${cor}1A`, color: cor, fontWeight: 700, fontSize: 11,
      textTransform: 'uppercase', letterSpacing: 0.3, whiteSpace: 'nowrap',
    }}>{texto}</span>
  )
}

// O metodo HTTP em palavras. `POST` nao diz nada a quem nao programa.
const METODO = { GET: 'consulta', POST: 'envio', PUT: 'alteração', PATCH: 'alteração', DELETE: 'exclusão' }
// O codigo de link publico (assinatura de contrato, portal) nao sai da tela
// nem da planilha: e o segredo do link. Ver utils/termosDaAuditoria.js.
const semCodigo = (rota) => String(rota ?? '').replace(/\/[0-9a-f]{16,}(?=\/|$)/gi, '/…')

const COLUNAS_CSV = [
  { chave: 'criado_em', rotulo: 'Quando', formatar: (v) => quando(v) },
  { chave: 'usuario_nome', rotulo: 'Quem' },
  { chave: 'perfil', rotulo: 'Perfil', formatar: (v) => nomeDoPerfil(v) },
  { chave: 'acao', rotulo: 'Ação', formatar: (v) => nomeDaAcao(v) },
  { chave: 'entidade', rotulo: 'Onde', formatar: (v) => nomeDoModulo(v) },
  { chave: 'registro_id', rotulo: 'Registro' },
  { chave: 'campos', rotulo: 'Campos enviados' },
  { chave: 'resumo', rotulo: 'Resumo' },
  { chave: 'metodo', rotulo: 'Tipo', formatar: (v) => METODO[v] ?? v },
  { chave: 'rota', rotulo: 'Endereço', formatar: (v) => semCodigo(v) },
  { chave: 'status_http', rotulo: 'Status' },
  { chave: 'ip', rotulo: 'IP' },
]

const FILTROS_VAZIOS = {
  entidade: '', acao: '', usuario_id: '', de: '', ate: '', search: '',
}

export default function Auditoria() {
  const [filtros, setFiltros] = useState(FILTROS_VAZIOS)
  const [opcoes, setOpcoes] = useState({ entidades: [], acoes: [], usuarios: [] })
  const [items, setItems] = useState([])
  const [meta, setMeta] = useState(null)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(lerPorPaginaSalvo())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  /**
   * A história de UM registro — `GET /auditoria/:entidade/:registroId`.
   *
   * A rota existia e nenhuma tela a chamava (achada em 25/08/2026 pela própria
   * guarda de contrato de rotas). É a que responde a pergunta que se faz de
   * verdade: não "o que aconteceu hoje", mas "o que aconteceu com ESTE
   * cliente / ESTA fatura", que é como a reclamação chega.
   *
   * Ela junta as duas tabelas que a trilha não unifica: `trilha_de_auditoria`
   * (quem fez o quê) e `motivos_de_acao` (por que inativou/excluiu). Ver a
   * seção "o que existia, e por que nenhum dos dois era uma trilha" no
   * histórico do projeto.
   */
  const [ficha, setFicha] = useState(null)
  const [carregandoFicha, setCarregandoFicha] = useState(false)

  const parametros = useCallback(() => {
    const p = { page, per_page: perPage }
    for (const [k, v] of Object.entries(filtros)) if (v !== '') p[k] = v
    return p
  }, [filtros, page, perPage])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const r = await api.get('/auditoria', { params: parametros() })
      setItems(r.data.data || [])
      setMeta(r.data.meta || null)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro')
    } finally { setLoading(false) }
  }, [parametros])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    api.get('/auditoria/filtros')
      .then((r) => setOpcoes(r.data.data))
      // Filtro é conveniência: sem as opções a lista continua servindo, e um
      // erro aqui não pode esconder a trilha.
      .catch(() => {})
  }, [])

  async function abrirFicha(linha) {
    if (!linha.entidade || !linha.registro_id) return
    setCarregandoFicha(true)
    setFicha({ entidade: linha.entidade, registro_id: linha.registro_id, acoes: [], motivos: [] })
    try {
      const r = await api.get(`/auditoria/${encodeURIComponent(linha.entidade)}/${encodeURIComponent(linha.registro_id)}`)
      setFicha(r.data.data)
    } catch (err) {
      setFicha({ erro: err.response?.data?.message || 'Não foi possível abrir o registro.' })
    } finally {
      setCarregandoFicha(false)
    }
  }

  function mudar(campo, valor) {
    setPage(1)
    setFiltros((f) => ({ ...f, [campo]: valor }))
  }

  /**
   * Exporta o que ESTÁ NA TELA, e o botão diz isso.
   *
   * Baixar a trilha inteira em silêncio seria uma consulta sem teto num
   * histórico que só cresce. Quem quer o período fechado escolhe o período e
   * o tamanho da página — a escolha fica visível, em vez de virar surpresa.
   */
  function exportar() {
    baixarCsv('auditoria', COLUNAS_CSV, items)
  }

  const ultimaPagina = meta?.last_page ?? 1

  return (
    <div>
      <PageHeader
        title="Auditoria"
        subtitle="Quem fez o que, e quando"
        icon="AD"
        color="red"
        right={
          <button className="ios-btn" onClick={exportar} disabled={!items.length}
            style={{ whiteSpace: 'nowrap' }}>
            Exportar esta página
          </button>
        }
      />

      <div style={{ ...card, marginBottom: 16, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
        A trilha registra <strong>quem</strong>, <strong>quando</strong>, <strong>em qual registro</strong> e
        {' '}<strong>quais campos</strong> foram enviados — nunca o conteúdo deles. É o que impede a trilha de
        virar uma segunda cópia do cadastro e um depósito de senha em texto puro. Por isso ela não mostra o
        valor anterior de um campo.
        <br />
        Leitura não entra (só ação que muda dado). Tentativa de acesso <strong>negada</strong> entra, em
        vermelho — a de login aparece sem empresa, porque antes da senha conferir o sistema não sabe de quem é.
      </div>

      {ficha && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <strong>
              {nomeDoModulo(ficha.entidade)} #{ficha.registro_id}
              {carregandoFicha && <span style={{ fontWeight: 400, color: 'var(--color-text-secondary)' }}> · carregando…</span>}
            </strong>
            <button className="ios-btn ios-btn-secondary" onClick={() => setFicha(null)}>Fechar</button>
          </div>

          {ficha.erro ? (
            <div style={{ color: '#FF3B30' }}>{ficha.erro}</div>
          ) : (
            <>
              <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 8 }}>
                {(ficha.acoes ?? []).length} ação(ões) na trilha · {(ficha.motivos ?? []).length} motivo(s) registrado(s)
              </div>
              {(ficha.acoes ?? []).map((a) => (
                <div key={`a${a.id}`} style={{ fontSize: 13, padding: '5px 0', borderTop: '1px solid var(--color-separator)' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>{quando(a.criado_em)}</span>
                  {' · '}<strong>{a.usuario_nome || 'sem sessão'}</strong>
                  {' · '}{nomeDaAcao(a.acao)}
                  {a.campos && <span style={{ color: 'var(--color-text-secondary)' }}> ({a.campos})</span>}
                </div>
              ))}
              {(ficha.motivos ?? []).map((m) => (
                <div key={`m${m.id}`} style={{ fontSize: 13, padding: '5px 0', borderTop: '1px solid var(--color-separator)' }}>
                  <span style={{ color: 'var(--color-text-secondary)' }}>{quando(m.criado_em ?? m.created_at)}</span>
                  {' · motivo: '}<strong>{m.motivo_tipo || m.motivo || '—'}</strong>
                  {m.motivo_detalhe && <span style={{ color: 'var(--color-text-secondary)' }}> — {m.motivo_detalhe}</span>}
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {error && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)', marginBottom: 16, padding: 12 }}>
          <div style={{ color: '#FF3B30', fontWeight: 600 }}>{error}</div>
        </div>
      )}

      <div style={{ ...card, marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <input style={{ ...input, flex: '1 1 220px' }} placeholder="Buscar por pessoa, rota ou resumo"
          value={filtros.search} onChange={(e) => mudar('search', e.target.value)} />

        <select style={input} value={filtros.entidade} onChange={(e) => mudar('entidade', e.target.value)}>
          <option value="">Todos os módulos</option>
          {opcoes.entidades.map((e) => (
            <option key={e.valor} value={e.valor}>{nomeDoModulo(e.valor)} ({e.total})</option>
          ))}
        </select>

        <select style={input} value={filtros.acao} onChange={(e) => mudar('acao', e.target.value)}>
          <option value="">Todas as ações</option>
          {opcoes.acoes.map((a) => (
            <option key={a.valor} value={a.valor}>{nomeDaAcao(a.valor)} ({a.total})</option>
          ))}
        </select>

        <select style={input} value={filtros.usuario_id} onChange={(e) => mudar('usuario_id', e.target.value)}>
          <option value="">Qualquer pessoa</option>
          {opcoes.usuarios.filter((u) => u.id).map((u) => (
            <option key={u.id} value={u.id}>{u.nome || `usuário ${u.id}`} ({u.total})</option>
          ))}
        </select>

        <input type="date" style={input} value={filtros.de} onChange={(e) => mudar('de', e.target.value)} title="De" />
        <input type="date" style={input} value={filtros.ate} onChange={(e) => mudar('ate', e.target.value)} title="Até" />

        <button className="ios-btn ios-btn-secondary" onClick={() => { setPage(1); setFiltros(FILTROS_VAZIOS) }}>
          Limpar
        </button>
      </div>

      {loading ? (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando...</div>
        </div>
      ) : items.length === 0 ? (
        <div style={{ ...card, textAlign: 'center', padding: 40, color: 'var(--color-text-secondary)' }}>
          Nenhuma ação registrada com esses filtros.
        </div>
      ) : (
        <div style={card}>
          <TableScroller>
            <table className="ios-table">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Quem</th>
                  <th>Ação</th>
                  <th>Onde</th>
                  <th>Campos enviados</th>
                  <th>Resumo</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {items.map((l) => (
                  <tr key={l.id}>
                    <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{quando(l.criado_em)}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.usuario_nome || '—'}</div>
                      <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
                        {nomeDoPerfil(l.perfil)}
                      </div>
                    </td>
                    <td>
                      <Etiqueta texto={nomeDaAcao(l.acao)} cor={corDoStatus(l.status_http)} />
                      {l.status_http >= 400 && (
                        <div style={{ fontSize: 11, color: '#FF3B30', marginTop: 3 }}>
                          negado ({l.status_http})
                        </div>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 600 }}>{nomeDoModulo(l.entidade)}</div>
                      {/* Só vira link quando HÁ registro: linha de login negado
                          não tem id, e um link morto ali ensina a não clicar. */}
                      {l.registro_id ? (
                        <button
                          onClick={() => abrirFicha(l)}
                          style={{
                            fontSize: 11, color: 'var(--color-blue)', background: 'none',
                            border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline',
                          }}
                        >
                          #{l.registro_id}
                        </button>
                      ) : (
                        <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>{METODO[l.metodo] ?? l.metodo}</div>
                      )}
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--color-text-secondary)', maxWidth: 280 }}>
                      {l.campos || '—'}
                    </td>
                    <td style={{ fontSize: 12, maxWidth: 320 }}>{l.resumo || '—'}</td>
                    <td style={{ fontSize: 12, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
                      {l.ip || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroller>

          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 12, flexWrap: 'wrap', marginTop: 14,
          }}>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {meta?.from ?? 0}-{meta?.to ?? 0} de {meta?.total ?? 0}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <PageSizeSelect
                value={perPage}
                onChange={(n) => { salvarPorPagina(n); setPerPage(n); setPage(1) }}
              />
              <button className="ios-btn ios-btn-secondary" disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}>Anterior</button>
              <span style={{ fontSize: 13 }}>{page} / {ultimaPagina}</span>
              <button className="ios-btn ios-btn-secondary" disabled={page >= ultimaPagina}
                onClick={() => setPage((p) => p + 1)}>Próxima</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
