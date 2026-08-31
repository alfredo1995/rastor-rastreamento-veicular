/**
 * PRIVACIDADE — o levantamento de dado pessoal e os direitos do titular.
 *
 * As três rotas (`/privacidade/catalogo`, `/privacidade/titular/:id` e a
 * eliminação) nasceram em 24/08/2026 e passaram um dia inteiro sem tela: quem
 * precisasse responder a um titular só conseguia por `curl`. É o mesmo defeito
 * de rota órfã que a entrega das 14:59 daquele dia foi corrigir — criado no
 * mesmo dia, por outra entrega. Esta tela fecha o ciclo.
 *
 * Duas coisas ficam escritas NA TELA, e não só aqui, porque quem atende um
 * pedido de titular precisa saber antes de prometer:
 *
 *  1. As bases legais do levantamento são a leitura de quem escreveu o código.
 *     Elas precisam de revisão jurídica, e a tela diz isso em cima.
 *  2. A eliminação NÃO apaga tudo. Ela anonimiza o cadastro, apaga o que pode
 *     ser apagado e MANTÉM o que a lei obriga a manter (nota fiscal, por
 *     exemplo). Prometer "apagamos tudo" e manter é pior que não prometer.
 */

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../contexts/AuthContext'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import TableScroller from '../components/TableScroller'
import { baixarCsv, nomeDoArquivo } from '../utils/planilha'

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

/**
 * Cada base legal com a sua cor, e `consentimento` destacado de propósito.
 *
 * Consentimento é a única base que o titular pode revogar a qualquer momento,
 * e é a que mais dá trabalho na hora do pedido. Quem olha o levantamento
 * precisa achá-la sem ler linha por linha.
 */
const CORES_DE_BASE = {
  contrato: '#007AFF',
  obrigacao_legal: '#FF9500',
  legitimo_interesse: '#5856D6',
  consentimento: '#FF2D55',
}

function Etiqueta({ texto, cor, titulo }) {
  return (
    <span title={titulo} style={{
      display: 'inline-block', padding: '3px 10px', borderRadius: 999,
      background: `${cor}1A`, color: cor, fontWeight: 700, fontSize: 11,
      textTransform: 'uppercase', letterSpacing: 0.3, whiteSpace: 'nowrap',
    }}>{texto}</span>
  )
}

/**
 * "não apaga" é uma decisão, e a tela não pode mostrá-la como se fosse zero.
 *
 * ─── E há DOIS "não apaga" diferentes, corrigido em 31/08/2026 ────────
 *
 * Antes, as 22 tabelas mostravam a mesma tarja laranja, e isso se lia como 22
 * interruptores desligados. São **seis**: o worker `retencao-de-dados` só
 * apaga histórico de rota, as três de mensagem, leads e NPS.
 *
 * Nas outras 16 não há temporizador — e está certo: o critério não é tempo
 * desde a criação da linha, é o fim da relação ("5 anos após o fim do
 * contrato", "enquanto houver comissão a apurar"). Um prazo fixo ali apagaria
 * a prova de um contrato ainda vigente.
 *
 * Mostrar os dois casos iguais transformava uma decisão de negócio pendente
 * (6) numa lacuna imaginária (22).
 */
function prazo(t) {
  if (!t.tem_descarte_por_prazo) {
    return { texto: 'sem prazo — segue a relação', cor: '#8E8E93' }
  }
  if (!t.retencao_ativa) return { texto: 'desligado', cor: '#FF9500' }
  const d = t.retencao_dias
  if (d % 365 === 0) return { texto: `${d / 365} ano(s)`, cor: '#34C759' }
  return { texto: `${d} dias`, cor: '#34C759' }
}

function quando(iso) {
  if (!iso) return '—'
  const d = new Date(iso)
  return `${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

/**
 * Portabilidade sai em JSON, e não em planilha.
 *
 * O direito é o de receber os dados em "formato estruturado e interoperável"
 * (LGPD art. 18, V). O dossiê é aninhado — veículos, ordens, faturas, mensagens
 * —, e achatá-lo numa única grade de CSV perderia justamente a estrutura que o
 * artigo pede. O CSV continua existindo ao lado, para quem só quer conferir.
 */
function baixarJson(nomeBase, objeto) {
  const blob = new Blob([JSON.stringify(objeto, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeDoArquivo(nomeBase).replace(/\.csv$/i, '') + '.json'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const COLUNAS_CATALOGO = [
  { chave: 'tabela', rotulo: 'Tabela' },
  { chave: 'titular', rotulo: 'Titular' },
  { chave: 'papel', rotulo: 'Papel' },
  { chave: 'base_legal', rotulo: 'Base legal' },
  { chave: 'finalidade', rotulo: 'Finalidade' },
  { chave: 'campos', rotulo: 'Campos', formatar: (v) => (v || []).join(', ') },
  { chave: 'retencao_dias', rotulo: 'Retenção (dias)' },
  // Qual parâmetro do Cadastro da Empresa liga o descarte desta tabela — ou
  // que não há um. É a diferença entre "falta alguém decidir" e "não se
  // apaga por tempo aqui".
  {
    chave: 'parametro_de_descarte',
    rotulo: 'Como se apaga',
    formatar: (v) => v || 'não é por prazo — segue a relação',
  },
  { chave: 'sugestao', rotulo: 'Prazo sugerido' },
  { chave: 'atencao', rotulo: 'Atenção' },
]

// ────────────────────────────────────────────────────────────
// Levantamento
// ────────────────────────────────────────────────────────────

function Levantamento() {
  const [dados, setDados] = useState(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [base, setBase] = useState('')

  useEffect(() => {
    api.get('/privacidade/catalogo')
      .then((r) => setDados(r.data.data))
      .catch((e) => setErro(e.response?.data?.message || e.message || 'Erro'))
  }, [])

  if (erro) {
    return (
      <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)' }}>
        <div style={{ color: '#FF3B30', fontWeight: 600 }}>{erro}</div>
      </div>
    )
  }
  if (!dados) {
    return (
      <div style={{ ...card, textAlign: 'center', padding: 40 }}>
        <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando...</div>
      </div>
    )
  }

  const termo = busca.trim().toLowerCase()
  const linhas = dados.tabelas.filter((t) => {
    if (base && t.base_legal !== base) return false
    if (!termo) return true
    return (
      t.tabela.toLowerCase().includes(termo) ||
      t.titular.toLowerCase().includes(termo) ||
      t.finalidade.toLowerCase().includes(termo) ||
      (t.campos || []).join(' ').toLowerCase().includes(termo)
    )
  })

  /**
   * As que TÊM interruptor e estão desligadas — não as 22.
   *
   * O cartão dizia 22, e esse número virou item de vistoria como se fossem 22
   * proteções desligadas. Só seis tabelas têm descarte por prazo; nas outras o
   * critério é o fim da relação, e contá-las aqui transformava uma decisão de
   * negócio sobre 6 numa lacuna imaginária de 22.
   */
  const desligadas = dados.tabelas.filter((t) => t.tem_descarte_por_prazo && !t.retencao_ativa).length
  const comPrazoPossivel = dados.tabelas.filter((t) => t.tem_descarte_por_prazo).length
  const bases = [...new Set(dados.tabelas.map((t) => t.base_legal))]

  return (
    <div>
      <div style={{
        ...card, marginBottom: 16, borderColor: '#FF9500',
        background: 'rgba(255,149,0,0.06)', fontSize: 13, lineHeight: 1.6,
      }}>
        <strong>{dados.aviso}</strong>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div style={{ ...card, flex: '1 1 180px' }}>
          <div style={{ fontSize: 26, fontWeight: 700 }}>{dados.tabelas.length}</div>
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
            tabelas com dado pessoal
          </div>
        </div>
        <div style={{ ...card, flex: '1 1 180px' }}>
          <div style={{ fontSize: 26, fontWeight: 700 }}>
            {dados.tabelas.filter((t) => t.segue_o_cliente).length}
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
            somem junto com o titular
          </div>
        </div>
        <div style={{ ...card, flex: '1 1 180px', borderColor: desligadas ? '#FF9500' : undefined }}>
          <div style={{ fontSize: 26, fontWeight: 700, color: desligadas ? '#FF9500' : undefined }}>
            {desligadas} <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text-secondary)' }}>de {comPrazoPossivel}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
            com descarte por prazo, ainda desligado
          </div>
        </div>
      </div>

      <div style={{ ...card, marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input style={{ ...input, flex: '1 1 240px' }} placeholder="Buscar por tabela, titular, campo ou finalidade"
          value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select style={input} value={base} onChange={(e) => setBase(e.target.value)}>
          <option value="">Todas as bases legais</option>
          {bases.map((b) => <option key={b} value={b}>{b.replace(/_/g, ' ')}</option>)}
        </select>
        <button className="ios-btn" onClick={() => baixarCsv('levantamento-lgpd', COLUNAS_CATALOGO, linhas)}
          disabled={!linhas.length}>
          Exportar levantamento
        </button>
      </div>

      <div style={card}>
        <TableScroller>
          <table className="ios-table">
            <thead>
              <tr>
                <th>Tabela</th>
                <th>Titular</th>
                <th>Base legal</th>
                <th>Finalidade</th>
                <th>Campos de pessoa</th>
                <th>Retenção</th>
                <th>Eliminação</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((t) => {
                const p = prazo(t)
                return (
                  <tr key={t.tabela}>
                    <td style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {t.tabela}
                      {t.atencao && (
                        <div style={{ fontSize: 11, color: '#FF9500', marginTop: 3, maxWidth: 220, whiteSpace: 'normal' }}>
                          {t.atencao}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {t.titular}
                      <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>{t.papel}</div>
                    </td>
                    <td>
                      <Etiqueta texto={t.base_legal.replace(/_/g, ' ')}
                        cor={CORES_DE_BASE[t.base_legal] || '#8E8E93'} />
                    </td>
                    <td style={{ fontSize: 12, maxWidth: 280 }}>{t.finalidade}</td>
                    <td style={{ fontSize: 12, color: 'var(--color-text-secondary)', maxWidth: 220 }}>
                      {(t.campos || []).join(', ')}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <Etiqueta texto={p.texto} cor={p.cor} titulo={t.sugestao} />
                    </td>
                    <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                      {t.segue_o_cliente
                        ? <span style={{ color: '#34C759' }}>some com o titular</span>
                        : <span style={{ color: 'var(--color-text-secondary)' }}>permanece</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </TableScroller>
        {!linhas.length && (
          <div style={{ textAlign: 'center', padding: 30, color: 'var(--color-text-secondary)' }}>
            Nenhuma tabela com esses filtros.
          </div>
        )}
      </div>
    </div>
  )
}

// ────────────────────────────────────────────────────────────
// Titular
// ────────────────────────────────────────────────────────────

/** Quantos registros há em cada conjunto do dossiê, para o resumo da tela. */
function contarConjuntos(d) {
  const pares = [
    ['Veículos', d.veiculos],
    ['Ordens de serviço', d.ordens_de_servico],
    ['Faturas', d.faturas],
    ['Contratos', d.contratos],
    ['Pesquisas de satisfação', d.pesquisas_de_satisfacao],
    ['Mensagens enviadas', d.mensagens_enviadas],
    ['Posições guardadas', d.posicoes_guardadas],
  ]
  return pares.map(([rotulo, v]) => ({
    rotulo,
    total: Array.isArray(v) ? v.length : (typeof v === 'number' ? v : 0),
  }))
}

function Titular() {
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState([])
  const [procurando, setProcurando] = useState(false)
  const [selecionado, setSelecionado] = useState(null)
  const [dossie, setDossie] = useState(null)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  // Eliminação
  const [abrirEliminacao, setAbrirEliminacao] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [confirmado, setConfirmado] = useState(false)
  const [eliminando, setEliminando] = useState(false)
  const [resultadoEliminacao, setResultadoEliminacao] = useState(null)

  async function procurar(e) {
    e?.preventDefault()
    const termo = busca.trim()
    if (!termo) return
    setProcurando(true)
    setErro('')
    try {
      const r = await api.get('/clients', { params: { search: termo, per_page: 20 } })
      setResultados(r.data.data || [])
    } catch (err) {
      setErro(err.response?.data?.message || err.message || 'Erro')
    } finally { setProcurando(false) }
  }

  const abrir = useCallback(async (cliente) => {
    setSelecionado(cliente)
    setDossie(null)
    setResultadoEliminacao(null)
    setCarregando(true)
    setErro('')
    try {
      const r = await api.get(`/privacidade/titular/${cliente.id}`)
      setDossie(r.data.data)
    } catch (err) {
      setErro(err.response?.data?.message || err.message || 'Erro')
    } finally { setCarregando(false) }
  }, [])

  async function eliminar() {
    setEliminando(true)
    setErro('')
    try {
      const r = await api.post(`/privacidade/titular/${selecionado.id}/eliminar`, {
        motivo: motivo.trim(),
        confirmo_que_e_irreversivel: true,
      })
      setResultadoEliminacao({ ...r.data.data, mensagem: r.data.message })
      setAbrirEliminacao(false)
      setMotivo('')
      setConfirmado(false)
      // O dossiê em tela virou retrato de um cadastro que não existe mais como
      // estava. Recarregar mostra o que sobrou — que é justamente a prova de
      // que a eliminação fez o que diz.
      await abrir(selecionado)
    } catch (err) {
      setErro(err.response?.data?.message || err.message || 'Erro')
    } finally { setEliminando(false) }
  }

  const motivoValido = motivo.trim().length >= 10

  return (
    <div>
      <div style={{ ...card, marginBottom: 16, fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>
        Atende os direitos de <strong>acesso</strong> e <strong>portabilidade</strong> (o dossiê) e o de{' '}
        <strong>eliminação</strong>. O pedido do titular chega pelo canal da empresa e quem atende é alguém
        do painel — por isso não há rota pública aqui: ela daria a qualquer pessoa o poder de apagar o
        cadastro de outra.
      </div>

      <form onSubmit={procurar} style={{ ...card, marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <input style={{ ...input, flex: '1 1 260px' }} placeholder="Nome, CPF/CNPJ, e-mail ou telefone do titular"
          value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="ios-btn" type="submit" disabled={procurando || !busca.trim()}>
          {procurando ? 'Procurando...' : 'Procurar'}
        </button>
      </form>

      {erro && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)', marginBottom: 16 }}>
          <div style={{ color: '#FF3B30', fontWeight: 600 }}>{erro}</div>
        </div>
      )}

      {resultados.length > 0 && !dossie && (
        <div style={{ ...card, marginBottom: 16 }}>
          <TableScroller>
            <table className="ios-table">
              <thead>
                <tr><th>Nome</th><th>CPF/CNPJ</th><th>E-mail</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {resultados.map((c) => (
                  <tr key={c.id}>
                    <td style={{ fontWeight: 600 }}>{c.nome}</td>
                    <td>{c.cpf_cnpj || '—'}</td>
                    <td style={{ fontSize: 12 }}>{c.email || '—'}</td>
                    <td style={{ fontSize: 12 }}>{c.status}</td>
                    <td><button className="ios-btn ios-btn-secondary" onClick={() => abrir(c)}>Abrir dossiê</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroller>
        </div>
      )}

      {carregando && (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Reunindo os dados do titular...</div>
        </div>
      )}

      {resultadoEliminacao && (
        <div style={{ ...card, marginBottom: 16, borderColor: '#34C759', background: 'rgba(52,199,89,0.06)' }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>{resultadoEliminacao.mensagem}</div>
          <div style={{ fontSize: 13, lineHeight: 1.7 }}>
            <div style={{ marginBottom: 6 }}><strong>Apagado:</strong>{' '}
              {Object.entries(resultadoEliminacao.apagado || {})
                .filter(([, n]) => n > 0)
                .map(([t, n]) => `${t} (${n})`).join(', ') || 'nada'}
            </div>
            <div><strong>Mantido por obrigação legal:</strong></div>
            <ul style={{ margin: '4px 0 0 18px' }}>
              {(resultadoEliminacao.mantido || []).map((m) => (
                <li key={m.tabela}><strong>{m.tabela}</strong> — {m.motivo}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {dossie && selecionado && (
        <div>
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700 }}>{dossie.cadastro.nome}</div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  {dossie.cadastro.cpf_cnpj || 'sem documento'} · cadastrado em {quando(dossie.cadastro.cadastrado_em)}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="ios-btn" onClick={() => baixarJson(`titular-${selecionado.id}`, dossie)}>
                  Baixar dossiê (JSON)
                </button>
                <button className="ios-btn ios-btn-secondary" onClick={() => { setDossie(null); setSelecionado(null) }}>
                  Voltar
                </button>
              </div>
            </div>

            <div style={{
              marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--color-separator)',
              fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6,
            }}>
              {dossie.aviso}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            {contarConjuntos(dossie).map((c) => (
              <div key={c.rotulo} style={{ ...card, flex: '1 1 150px', minWidth: 140 }}>
                <div style={{ fontSize: 24, fontWeight: 700 }}>{c.total}</div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{c.rotulo}</div>
              </div>
            ))}
          </div>

          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ fontWeight: 700, marginBottom: 10 }}>Cadastro</div>
            <TableScroller>
              <table className="ios-table">
                <tbody>
                  {Object.entries(dossie.cadastro).map(([k, v]) => (
                    <tr key={k}>
                      <td style={{ width: 180, color: 'var(--color-text-secondary)', fontSize: 12 }}>
                        {k.replace(/_/g, ' ')}
                      </td>
                      <td style={{ fontWeight: 500 }}>
                        {k.endsWith('_em') ? quando(v) : (v ?? '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroller>
          </div>

          <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.04)' }}>
            <div style={{ fontWeight: 700, color: '#FF3B30', marginBottom: 6 }}>
              Eliminar os dados deste titular
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
              Anonimiza o cadastro e apaga o que pode ser apagado. <strong>Não é tudo</strong>: o que a lei
              obriga a guardar permanece, e a resposta ao final diz exatamente o que ficou e por quê. Não há
              desfazer.
            </div>
            <button className="ios-btn" style={{ background: '#FF3B30', borderColor: '#FF3B30', color: '#fff' }}
              onClick={() => setAbrirEliminacao(true)}>
              Eliminar dados do titular
            </button>
          </div>
        </div>
      )}

      {abrirEliminacao && selecionado && (
        <div className="ios-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) setAbrirEliminacao(false) }}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setAbrirEliminacao(false)}>X</button>
              <h2>Eliminar dados de {selecionado.nome}</h2>
              <div style={{ width: 44 }} />
            </div>
            <div className="ios-modal-body">
              <div style={{
                background: 'rgba(255,59,48,0.08)', border: '1px solid #FF3B30',
                borderRadius: 10, padding: 12, fontSize: 13, lineHeight: 1.6, marginBottom: 14,
              }}>
                Esta ação é <strong>irreversível</strong>. O cadastro é anonimizado e os registros que seguem o
                titular são apagados. Fica registrado na trilha de auditoria quem fez, quando, quanto sumiu e
                por quê.
              </div>

              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Motivo (mínimo 10 caracteres)
              </label>
              <textarea
                style={{ ...input, width: '100%', minHeight: 90, resize: 'vertical' }}
                placeholder="Ex.: pedido de eliminação enviado pelo titular por e-mail em 25/08/2026, protocolo 123."
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
              <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                Sem motivo registrado, seis meses depois não há como distinguir pedido do titular de erro de
                operação.
              </div>

              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginTop: 14, fontSize: 13 }}>
                <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)}
                  style={{ marginTop: 3 }} />
                <span>Confirmo que esta ação é irreversível e que o pedido do titular está documentado.</span>
              </label>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 20 }}>
              <button className="ios-btn ios-btn-secondary" onClick={() => setAbrirEliminacao(false)}>
                Cancelar
              </button>
              <button
                className="ios-btn"
                style={{ background: '#FF3B30', borderColor: '#FF3B30', color: '#fff' }}
                disabled={!motivoValido || !confirmado || eliminando}
                onClick={eliminar}
              >
                {eliminando ? 'Eliminando...' : 'Eliminar definitivamente'}
              </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ────────────────────────────────────────────────────────────

export default function Privacidade() {
  const { user } = useAuth()
  const ehAdmin = user?.perfil === 'admin' || user?.perfil === 'super_admin'
  const [aba, setAba] = useState('levantamento')

  return (
    <div>
      <PageHeader
        title="Privacidade"
        subtitle="Levantamento de dado pessoal e direitos do titular"
        icon="PV"
        color="purple"
      />

      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button
          className={aba === 'levantamento' ? 'ios-btn' : 'ios-btn ios-btn-secondary'}
          onClick={() => setAba('levantamento')}
        >
          Levantamento
        </button>
        <button
          className={aba === 'titular' ? 'ios-btn' : 'ios-btn ios-btn-secondary'}
          onClick={() => setAba('titular')}
          disabled={!ehAdmin}
          title={ehAdmin ? undefined : 'Somente o administrador da empresa atende pedidos de titular.'}
        >
          Direitos do titular
        </button>
      </div>

      {aba === 'levantamento' ? <Levantamento /> : <Titular />}

      {!ehAdmin && (
        <div style={{ ...card, marginTop: 16, fontSize: 12, color: 'var(--color-text-secondary)' }}>
          O dossiê e a eliminação são restritos ao administrador da empresa. O levantamento fica aberto a
          qualquer perfil de propósito: quem opera precisa saber o que está manuseando.
        </div>
      )}
    </div>
  )
}
