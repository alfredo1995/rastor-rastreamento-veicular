/* eslint-disable react-hooks/set-state-in-effect --
 * Marcar "carregando" antes de ir a rede e efeito colateral de verdade: nao
 * ha como obte-lo durante o render. Mesmo motivo e mesma redacao de
 * `pages/Cashflow.jsx` — ver o cabecalho de la.
 */
/**
 * NOTIFICAÇÕES — a tela que nunca funcionou.
 *
 * ─── Os quatro desencontros ───────────────────────────────────────────
 *
 * Achados em 25/08/2026, pela guarda de contrato de rotas
 * (`rotas-com-tela.test.ts`). Cada um sozinho já quebrava alguma coisa; juntos
 * faziam a tela inteira mentir, e **nenhum deles produzia erro visível**:
 *
 * | a tela lia            | o backend manda        | efeito                     |
 * |-----------------------|------------------------|----------------------------|
 * | `n.titulo`            | `assunto`              | título em branco, sempre   |
 * | `n.lida`              | `status` (`lido`)      | tudo aparecia como não lida|
 * | `data.data?.count`    | `{ unread }`           | crachá travado em zero     |
 * | `PUT /notifications/:id` | `POST /:id/read`    | o botão dava 404           |
 *
 * O `catch` de cada chamada engolia o 404, o `?.` devolvia `undefined` e a
 * interface caía no valor padrão — que é sempre plausível. É o mesmo modo de
 * falha descrito em `contrato-do-painel.test.ts`: "o painel lê um campo, a API
 * manda outro, e os dois continuam funcionando".
 *
 * ─── Por que ninguém percebeu ─────────────────────────────────────────
 * A tabela `notifications` está VAZIA em produção (conferido: 0 linhas). A
 * tela nunca teve o que mostrar, então nunca teve como parecer errada. Tela
 * que existe não prova comportamento que acontece.
 *
 * ─── O desenho, em 01/10/2026 ─────────────────────────────────────────
 * Era uma LISTA de `ios-list-item` dentro de um cartão só — linha de planilha,
 * com `tipo` e `canal` em dois crachás cinzas idênticos e a data num
 * `toLocaleString` cru. No celular o `space-between` sem quebra espremia o
 * texto contra o botão "Marcar lida".
 *
 * Agora: um CARTÃO por aviso, borda na cor do CANAL (que é a resposta de "por
 * onde isso saiu?"), chips com ícone, e a data em "há 3 h" — porque numa tela
 * ordenada do mais recente para o mais antigo o que se quer saber é se o aviso
 * é de agora ou da semana passada, não o minuto exato.
 *
 * ─── Em GRADE, desde 02/10/2026 ───────────────────────────────────────
 * Os cartões eram faixas de largura cheia, uma por aviso: o conteúdo ocupava o
 * terço da esquerda de 1.200px e vinte avisos viravam vinte telas de rolagem.
 * Agora vão lado a lado, como Clientes, Indicações e o Funil.
 */

import { useCallback, useState, useEffect, useMemo } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'
import { tempoDecorrido } from '../utils/formatting'

/**
 * O backend guarda `status`, não um booleano.
 *
 * `pendente` e `enviado` contam como não lida — é exatamente o critério que
 * `/notifications/unread-count` usa do outro lado. Repetir o critério aqui de
 * outro jeito faria o crachá e a lista discordarem.
 */
const naoLida = (n) => n?.status !== 'lido'

/**
 * Cor e ícone por CANAL (`tipo` e `canal` guardam o mesmo valor: a rota de
 * criação copia um no outro para manter compatível o dashboard, que filtra por
 * `canal`). Os quatro valores possíveis estão no `z.enum` de
 * `notifications.routes.ts` — mudar lá sem mudar aqui cai no fallback cinza,
 * que é feio mas não quebra.
 */
const CANAL = {
  whatsapp: { icone: '💬', rotulo: 'WhatsApp', cor: '#25D366' },
  email:    { icone: '✉️', rotulo: 'E-mail',   cor: '#FF9500' },
  sms:      { icone: '📱', rotulo: 'SMS',      cor: '#007AFF' },
  sistema:  { icone: '⚙️', rotulo: 'Sistema',  cor: '#5856D6' },
}
const CANAL_PADRAO = { icone: '🔔', rotulo: 'Aviso', cor: '#8E8E93' }
const doCanal = (n) => CANAL[String(n?.canal ?? n?.tipo ?? '').toLowerCase()] ?? CANAL_PADRAO

/**
 * O estado do ENVIO, que não é o mesmo que lida/não lida.
 *
 * `pendente` significa que o aviso existe e ainda não saiu — e isso importa
 * para quem pergunta "o cliente recebeu?". Os três vinham com a mesma cara.
 */
const ESTADO = {
  pendente: { icone: '⏳', rotulo: 'na fila',  cor: '#FF9500', fundo: 'rgba(255,149,0,0.14)' },
  enviado:  { icone: '📤', rotulo: 'enviado',  cor: '#007AFF', fundo: 'rgba(0,122,255,0.10)' },
  lido:     { icone: '✅', rotulo: 'lido',     cor: '#34C759', fundo: 'rgba(52,199,89,0.14)' },
}

function Chip({ icone, children, cor, fundo, title }) {
  return (
    <span title={title} style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 10px', borderRadius: 999,
      fontSize: 12, fontWeight: 600, lineHeight: 1.4,
      color: cor ?? 'var(--color-text-secondary)',
      background: fundo ?? 'var(--color-surface-tertiary)',
    }}>
      {icone && <span aria-hidden="true">{icone}</span>}
      {children}
    </span>
  )
}

const FILTROS = [
  { chave: 'nao_lidas', rotulo: 'Não lidas', icone: '🔵' },
  { chave: 'todas',     rotulo: 'Todas',     icone: '📋' },
]

export default function Notifications() {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [unread, setUnread] = useState(0)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState('todas')
  const [marcandoTodas, setMarcandoTodas] = useState(false)
  /** Quantos avisos a empresa tem ao todo — o rotulo da aba "Todas". */
  const [totalGeral, setTotalGeral] = useState(0)

  /**
   * QUEM FILTRA E O SERVIDOR — o quinto desencontro, achado em 09/10/2026.
   *
   * A tela baixava a PRIMEIRA PAGINA (20 linhas, o padrao da API), e o filtro
   * "Nao lidas" peneirava essas 20 na memoria. Medido em producao na empresa
   * 66: 35 avisos, 12 nao lidos, e entre os 20 mais recentes apenas 4. O
   * cracha do cabecalho dizia "Marcar 12 como lida(s)", o filtro mostrava 4, e
   * o botao marcava essas 4 e dava a tarefa por encerrada — com 8 avisos nao
   * lidos invisiveis, que nenhuma acao da tela alcancava.
   *
   * Agora `nao_lidas=1` vai ao servidor, que aplica a MESMA definicao da
   * contagem (`STATUS_NAO_LIDO`, em `notifications.routes.ts`). Pedir 1000 e
   * o teto do `per_page`: avisos sao poucos por empresa, e meia lista e
   * exatamente o que produziu o defeito.
   */
  const carregar = useCallback(async (qual) => {
    setLoading(true)
    const params = qual === 'nao_lidas' ? { per_page: 1000, nao_lidas: 1 } : { per_page: 1000 }
    const [resposta, count] = await Promise.all([
      api.get('/notifications', { params })
        .then(r => ({ itens: r.data.data || [], total: r.data.meta?.total ?? null }))
        .catch(() => ({ itens: [], total: null })),
      api.get('/notifications/unread-count').then(r => r.data.data?.unread ?? 0).catch(() => 0),
    ])
    setNotifications(resposta.itens)
    setUnread(count)
    // O total de "Todas" so se aprende numa resposta SEM filtro. Na aba "Nao
    // lidas" ele e o ultimo conhecido, e nao o tamanho da lista em maos — foi
    // assim que a aba "Todas" passou a dizer (9) numa empresa com 35 avisos.
    if (qual !== 'nao_lidas' && resposta.total != null) setTotalGeral(resposta.total)
    setLoading(false)
  }, [])

  useEffect(() => { carregar(filtro) }, [carregar, filtro])

  // O filtro ja veio aplicado do servidor. A peneira local continua aqui so
  // para o caso de a pessoa marcar uma lida sem sair da aba "Nao lidas" — a
  // linha some na hora, em vez de esperar uma nova ida ao servidor.
  const visiveis = useMemo(
    () => (filtro === 'nao_lidas' ? notifications.filter(naoLida) : notifications),
    [notifications, filtro],
  )

  async function markAsRead(id) {
    setErro('')
    try {
      await api.post(`/notifications/${id}/read`)
      setNotifications(prev => prev.map(n => (n.id === id ? { ...n, status: 'lido' } : n)))
      setUnread(prev => Math.max(0, prev - 1))
    } catch (err) {
      // O erro aparece. Engolir a falha foi metade do motivo de o defeito
      // anterior ter durado tanto: o botão não fazia nada e não dizia nada.
      setErro(err.response?.data?.message || 'Não foi possível marcar como lida.')
    }
  }

  /**
   * Marcar todas: não existe rota em lote, então são N chamadas.
   *
   * Vale a pena de todo modo — com vinte avisos acumulados, limpar o crachá
   * vermelho exigia vinte toques, um por cartão. O que falhar continua não
   * lido e o erro aparece, em vez de a tela afirmar que limpou tudo.
   */
  async function marcarTodas() {
    const pendentes = notifications.filter(naoLida)
    if (pendentes.length === 0) return
    setErro('')
    setMarcandoTodas(true)
    const falhas = []
    for (const n of pendentes) {
      try {
        await api.post(`/notifications/${n.id}/read`)
        setNotifications(prev => prev.map(x => (x.id === n.id ? { ...x, status: 'lido' } : x)))
        setUnread(prev => Math.max(0, prev - 1))
      } catch {
        falhas.push(n.id)
      }
    }
    setMarcandoTodas(false)
    if (falhas.length) setErro(`${falhas.length} de ${pendentes.length} não puderam ser marcadas.`)
  }

  return (
    <div>
      <PageHeader
        title="Notificações"
        icon="🔔"
        color="orange"
        subtitle="O que o sistema avisou, do mais recente para o mais antigo."
        right={
          unread > 0 ? (
            <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={marcarTodas} disabled={marcandoTodas}>
              {marcandoTodas ? '⏳ Marcando...' : `✅ Marcar ${unread} como lida(s)`}
            </button>
          ) : null
        }
      />

      {erro && (
        <div className="ios-card" style={{
          marginBottom: 16, padding: 14, borderLeft: '4px solid var(--color-red)',
          color: 'var(--color-red)', fontWeight: 600,
        }}>⚠️ {erro}</div>
      )}

      {/* Filtro por estado: a tela mostrava tudo misturado, e quem abre por
          causa do crachá vermelho quer ver só o que ainda não leu. */}
      {!loading && notifications.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {FILTROS.map(f => {
            // Em "Nao lidas" o numero e o da TABELA (`unread`), nao o da lista
            // em maos: era a contagem parcial que fazia a aba dizer 4 com o
            // cabecalho dizendo 12.
            const quantos = f.chave === 'nao_lidas' ? unread : totalGeral
            const ativo = filtro === f.chave
            return (
              <button
                key={f.chave}
                // Marca para o roteiro de tela achar o botao sem depender do
                // rotulo: o rotulo carrega a CONTAGEM, que e justamente o que o
                // roteiro esta la para medir.
                data-filtro={f.chave}
                onClick={() => setFiltro(f.chave)}
                className={`ios-btn ios-btn-sm ${ativo ? 'ios-btn-primary' : 'ios-btn-secondary'}`}
              >
                <span aria-hidden="true" style={{ marginRight: 5 }}>{f.icone}</span>
                {f.rotulo} ({quantos})
              </button>
            )
          })}
        </div>
      )}

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : notifications.length === 0 ? (
        <div className="ios-empty">
          <div style={{ fontSize: 46, marginBottom: 10, lineHeight: 1 }}>🔔</div>
          <div className="ios-empty-title">Nenhuma notificação</div>
          <div className="ios-empty-text">
            Aqui chega o que o sistema avisou: contrato enviado para assinar, cobrança
            {' '}disparada pela régua, mensagem que saiu por WhatsApp, SMS ou e-mail.
            {' '}Nada ainda — e isso é uma boa notícia.
          </div>
        </div>
      ) : visiveis.length === 0 ? (
        <div className="ios-empty">
          <div style={{ fontSize: 46, marginBottom: 10, lineHeight: 1 }}>✅</div>
          <div className="ios-empty-title">Tudo lido</div>
          <div className="ios-empty-text">
            Nenhum aviso pendente. Toque em <strong>Todas</strong> para ver o histórico.
          </div>
        </div>
      ) : (
        /* GRADE de cartões, e não uma faixa de largura cheia por aviso. Um
           aviso tem assunto, uma linha de mensagem e quatro chips — numa faixa
           de 1.200px isso ocupava o terço da esquerda, e vinte avisos viravam
           vinte telas de rolagem. Em grade cabem três por faixa, e a lista
           encolhe à terça parte: o mesmo desenho de Clientes e Indicações.
           O `min(330px, 100%)` é o que deixa a faixa encolher abaixo de 330px:
           sem ele a PÁGINA rola de lado num celular de 320px. */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(330px, 100%), 1fr))', gap: 12 }}>
          {visiveis.map(n => {
            const canal = doCanal(n)
            const nova = naoLida(n)
            const estado = ESTADO[n.status] ?? null
            const t = tempoDecorrido(n.created_at)
            return (
              /* Um cartão por aviso, com a borda na cor do CANAL — e mais
                 grossa quando não lido. Antes a borda era azul de 3px para
                 "não lida" e transparente para o resto: o canal, que é a
                 pergunta seguinte ("por onde saiu?"), não tinha cor nenhuma. */
              <div key={n.id} className="ios-card" style={{
                padding: 14, paddingLeft: 16,
                borderLeft: `${nova ? 5 : 4}px solid ${nova ? canal.cor : 'var(--color-text-tertiary)'}`,
                background: nova ? `${canal.cor}0D` : undefined,
                // `height: 100%` numa célula da grade: os cartões da mesma
                // faixa terminam na mesma linha, senão o aviso sem mensagem
                // fica mais curto e a faixa sai escalonada. A coluna de flex é
                // o que permite ao botão descer para o pé (`marginTop: auto`).
                height: '100%', boxSizing: 'border-box',
                display: 'flex', flexDirection: 'column',
              }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <div style={{
                    width: 38, height: 38, flexShrink: 0, borderRadius: 10,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 19, lineHeight: 1,
                    background: `${canal.cor}1F`,
                  }} aria-hidden="true">{canal.icone}</div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{
                      fontWeight: nova ? 650 : 500, fontSize: 15, lineHeight: 1.35,
                      wordBreak: 'break-word',
                    }}>
                      {nova && (
                        <span aria-label="não lida" title="Não lida" style={{
                          display: 'inline-block', width: 8, height: 8, borderRadius: '50%',
                          background: canal.cor, marginRight: 7, verticalAlign: 'middle',
                        }} />
                      )}
                      {n.assunto || '(sem assunto)'}
                    </div>

                    {n.mensagem && (
                      <div style={{
                        fontSize: 13, color: 'var(--color-text-secondary)',
                        marginTop: 4, lineHeight: 1.5, wordBreak: 'break-word',
                      }}>{n.mensagem}</div>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
                      <Chip icone={canal.icone} cor={canal.cor} fundo={`${canal.cor}1A`}>{canal.rotulo}</Chip>
                      {estado && <Chip icone={estado.icone} cor={estado.cor} fundo={estado.fundo}>{estado.rotulo}</Chip>}
                      {n.destinatario && <Chip icone="👤" title="Para quem foi">{n.destinatario}</Chip>}
                      <Chip icone="🕒" title={t.completo}>{t.curto}</Chip>
                    </div>
                  </div>
                </div>

                {/* `acoes-cartao` centraliza em qualquer largura. Antes o botão
                    ficava no outro extremo de um `space-between` sem quebra: o
                    texto do aviso era espremido contra ele numa tela de 360px.

                    `flexBasis: auto` desfaz AQUI o `flex-basis: 100%` da
                    classe: num cartão em COLUNA aquele 100% vale como ALTURA, e
                    o botão esticava até o pé do cartão mais alto da faixa.
                    `marginTop: auto` é o que empurra a linha para baixo. */}
                {nova && (
                  <div className="acoes-cartao" style={{
                    display: 'flex', gap: 6, flexWrap: 'wrap',
                    marginTop: 'auto', paddingTop: 10, flexBasis: 'auto', alignItems: 'center',
                  }}>
                    <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => markAsRead(n.id)}>
                      ✅ Marcar lida
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
