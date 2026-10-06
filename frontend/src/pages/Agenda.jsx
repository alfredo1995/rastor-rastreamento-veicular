// Agenda + Roteirizacao de Tecnicos (item 4 do roadmap).
//
// Endpoints:
//   GET  /agenda?date_from=&date_to=&installer_id=
//   GET  /agenda/week?date=YYYY-MM-DD
//   POST /agenda/optimize   { date, installer_id }
//   POST /agenda/reorder    { date, installer_id, ordered_so_ids }
//   POST /agenda/confirm-d1 { date? }

import { useState, useEffect, useCallback, useMemo } from 'react'
import api from '../services/api'
import { useAuth } from '../contexts/AuthContext'
import PageHeader from '../components/PageHeader'
import { dataBr, paraCampoDeData } from '../utils/formatting'
import IconeDoVeiculo from '../components/IconeDoVeiculo'
import ConversaDaOrdem from '../components/ConversaDaOrdem'
import { rotuloDoTipo } from '../utils/tipoDoVeiculo'

const STATUS_COLOR = {
  aberta:           '#5AC8FA',
  agendada:         '#5856D6',
  em_andamento:     '#FF9500',
  aguardando_peca:  '#B8860B',
  concluida:        '#34C759',
  cancelada:        '#8E8E93',
}

const fmtDate = (d) => dataBr(d, '-')
const todayISO = () => new Date().toISOString().slice(0, 10)
const addDaysISO = (iso, n) => { const d = new Date(iso); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10) }

const card = { background: 'var(--color-bg-elevated, #fff)', borderRadius: 12, border: '1px solid var(--color-separator)', padding: '16px 18px' }

function StatusPill({ status }) {
  const c = STATUS_COLOR[status] ?? '#5AC8FA'
  return (
    <span style={{
      padding: '2px 10px', borderRadius: 999, background: `${c}1A`, color: c,
      fontWeight: 700, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.4,
    }}>{status?.replace(/_/g, ' ')}</span>
  )
}

/* Concluida e cancelada nao se editam — a API recusa (`exigirOrdemAberta`), e
 * oferecer o botao era mandar a pessoa bater numa porta fechada. Em 06/10/2026
 * a Agenda do dia mostrava tres ordens, as tres canceladas, e os tres botoes
 * Editar devolviam erro: era o "nao consigo editar a agenda". Reabrir ordem
 * encerrada tem porta propria, na tela de Ordens de Servico. */
const ENCERRADAS = ['concluida', 'cancelada']

/**
 * A ORDEM COMO CARTÃO — a agenda deixou de ser planilha.
 *
 * Pedido do dono em 06/10/2026, o mesmo que já tinha transformado Clientes,
 * Veículos, Chamados, NPS e Notificações: o painel inteiro fala em cartões, e a
 * agenda era a última fileira de linhas largas sobrando meia tela de branco à
 * direita. Numa faixa de 1.200px cabem três ordens lado a lado; a hora, que é o
 * que se procura aqui, ganha o canto superior e um tamanho que se lê de longe.
 *
 * O cartão segue o padrão das outras telas: borda esquerda na cor da situação,
 * chips coloridos por tipo de informação (serviço, placa), ações no pé
 * centralizadas.
 */
function OsCard({ os, onAction, onVerObs, rota }) {
  const encerrada = ENCERRADAS.includes(os.status)
  const temObs = !!String(os.observacoes ?? '').trim()
  const quantasMensagens = Number(os.mensagens ?? 0)
  const cor = STATUS_COLOR[os.status] ?? '#5AC8FA'

  return (
    <div className="ios-card" style={{
      padding: 14, display: 'flex', flexDirection: 'column', gap: 8,
      height: '100%', boxSizing: 'border-box', overflow: 'hidden',
      borderLeft: `4px solid ${cor}`,
    }}>
      {/* Topo: a HORA e a situação. As duas coisas que se olham antes de ler
          qualquer nome — a que horas é, e se ainda está de pé. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{
          fontWeight: 700, fontSize: 22, color: '#007AFF', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1,
        }}>{os.hora_agendada || '--:--'}</span>
        <StatusPill status={os.status} />
      </div>

      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700, overflowWrap: 'anywhere' }}>
          {os.numero_os || `OS ${os.id}`}
        </div>
        <div style={{ fontSize: 13, overflowWrap: 'anywhere' }}>{os.client_nome || '-'}</div>
      </div>

      {/* Chips por tipo de informação, como no resto do painel: o serviço e a
          placa. Endereço fica em texto — ele é longo e não cabe em pastilha. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {os.tipo_servico && (
          <span className="ios-badge ios-badge-blue" style={{ maxWidth: '100%' }}>
            🔧 {os.tipo_servico.replace(/_/g, ' ')}
          </span>
        )}
        {os.vehicle_placa && (
          /* O VEICULO DESENHADO, e nao o emoji de carro: a forma diz o tipo
             (moto, van, caminhao) e o preenchimento diz a cor cadastrada — o
             mesmo desenho de Veiculos, Clientes e do detalhe da OS. O emoji
             dizia "carro" para todo mundo, inclusive para a moto. Pedido do
             dono em 06/10/2026, apontando a pastilha da placa neste cartao. */
          <span className="ios-badge ios-badge-gray" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <IconeDoVeiculo veiculo={os} tamanho={15}
              title={[rotuloDoTipo(os), os.vehicle_cor].filter(Boolean).join(' ') || 'Veículo'} />
            {os.vehicle_placa}
          </span>
        )}
      </div>

      {os.endereco && (
        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', overflowWrap: 'anywhere' }}>
          📍 {os.endereco}
        </div>
      )}
      {os.client_telefone && (
        <div style={{ fontSize: 12 }}>
          <a href={`tel:${String(os.client_telefone).replace(/\D/g, '')}`}>📞 {os.client_telefone}</a>
        </div>
      )}
      {temObs && (
        <div style={{
          fontSize: 12, color: 'var(--color-text-secondary)', fontStyle: 'italic',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
        }} title={os.observacoes}>💬 {os.observacoes}</div>
      )}

      {/* Ações no PÉ, centralizadas e coladas embaixo (`marginTop: auto`), que
          é o padrão de botão do painel desde 02/10/2026. */}
      <div style={{
        marginTop: 'auto', paddingTop: 4, display: 'flex', gap: 6,
        alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap',
      }}>
        {/* As setas movem a ordem NA ROTA. Num quadro elas apontam para os
            lados, e não para cima e para baixo: o que está "antes" fica à
            esquerda. Só aparecem em ordem viva e com rota de mais de uma
            parada — seta que não pode mover nada é clique sem resposta. */}
        {rota && (
          <>
            <button className="ios-btn ios-btn-secondary ios-btn-sm"
              onClick={rota.antes} disabled={rota.ehPrimeira} title="Passar antes"
              style={{ opacity: rota.ehPrimeira ? 0.35 : 1 }}>◀</button>
            <button className="ios-btn ios-btn-secondary ios-btn-sm"
              onClick={rota.depois} disabled={rota.ehUltima} title="Passar depois"
              style={{ opacity: rota.ehUltima ? 0.35 : 1 }}>▶</button>
          </>
        )}
        {/* A CONVERSA da ordem. Aparece SEMPRE, e nao so quando ja ha
            recado: e por aqui que o escritorio responde o tecnico, e botao
            que so existe depois que o outro lado falou nao serve de canal.
            O numero diz se ha algo para ler antes do clique. */}
        <button className="ios-btn ios-btn-secondary ios-btn-sm"
          onClick={() => onVerObs(os)}
          title={quantasMensagens ? `Ver e responder — ${quantasMensagens} mensagem(ns)` : 'Abrir a conversa da ordem'}>
          💬{quantasMensagens ? ` ${quantasMensagens}` : ''}
        </button>
        {encerrada ? (
          <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
            {os.status === 'concluida' ? 'concluída' : 'cancelada'} — não se edita
          </span>
        ) : (
          <button className="ios-btn ios-btn-sm" onClick={() => onAction(os)}
            style={{ background: 'var(--color-orange)', color: '#fff', border: 'none', fontWeight: 600 }}>
            Editar
          </button>
        )}
      </div>
    </div>
  )
}

export default function Agenda() {
  // O tecnico ve so a agenda DELE (a API ja recorta, 26/09/2026). O seletor de
  // instaladores e a confirmacao da D-1 sao da gestao: para ele, o primeiro
  // nao tem o que listar e o segundo responde 403.
  const { user } = useAuth()
  const ehTecnico = user?.perfil === 'instalador'
  const [view, setView] = useState('day')   // 'day' | 'week'
  const [date, setDate] = useState(todayISO)
  const [installerId, setInstallerId] = useState('')
  const [installers, setInstallers] = useState([])
  const [items, setItems] = useState([])
  const [weekData, setWeekData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)
  const [editForm, setEditForm] = useState({})
  const [toast, setToast] = useState('')
  /** A ordem cuja observação está sendo lida (quadro só de leitura). */
  const [vendoObs, setVendoObs] = useState(null)
  /* Fechar a conversa recarrega o dia: a contagem no botao do cartao vem da
     consulta da agenda, e sem isto ela ficaria para tras justamente para quem
     acabou de escrever. */
  const fecharConversa = () => { setVendoObs(null); void loadDay() }

  const flash = (msg) => { setToast(msg); setTimeout(() => setToast(''), 1800) }

  const loadInstallers = useCallback(async () => {
    try {
      const r = await api.get('/installers')
      setInstallers((r.data.data || []).filter((i) => i.status === 'ativo'))
    } catch { /* ok */ }
  }, [])

  const loadDay = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { date_from: date, date_to: date }
      if (installerId) params.installer_id = installerId
      const r = await api.get('/agenda', { params })
      setItems(r.data.data || [])
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro')
    } finally { setLoading(false) }
  }, [date, installerId])

  const loadWeek = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const r = await api.get('/agenda/week', { params: { date } })
      setWeekData(r.data.data)
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Erro')
    } finally { setLoading(false) }
  }, [date])

  useEffect(() => { loadInstallers() }, [loadInstallers])
  useEffect(() => {
    if (view === 'day') loadDay()
    else loadWeek()
  }, [view, loadDay, loadWeek])

  const itemsByInstaller = useMemo(() => {
    const map = {}
    for (const os of items) {
      const key = os.installer_nome || 'Sem instalador'
      if (!map[key]) map[key] = { installer_id: os.installer_id, items: [] }
      map[key].items.push(os)
    }
    // A ROTA de cada técnico são as ordens em aberto. As encerradas continuam
    // na lista do dia (é o que aconteceu naquele dia), mas não são parada: não
    // contam para "vale a pena reordenar" nem definem quem é a primeira e a
    // última — uma cancelada no fim deixava a seta ▼ ativa na última visita de
    // verdade, prometendo um movimento que não existe.
    for (const g of Object.values(map)) {
      const rota = g.items.filter((o) => !ENCERRADAS.includes(o.status))
      g.naRota = rota.length
      g.primeiraDaRota = rota[0]?.id ?? null
      g.ultimaDaRota = rota[rota.length - 1]?.id ?? null
    }
    return map
  }, [items])

  /**
   * Mover uma OS para cima ou para baixo na rota do dia.
   *
   * `POST /agenda/reorder` existia desde que o modulo nasceu, e o cabecalho
   * DESTE arquivo o listava entre os endpoints usados — mas nenhuma linha o
   * chamava. A guarda de contrato de rotas achou em 25/08/2026; o comentario
   * mentia havia meses, o que e pior que nao ter comentario.
   *
   * "Otimizar Rota" ordena por endereco e resolve o caso geral. Este resolve o
   * que sobra e e o mais comum na pratica: o tecnico pede para passar antes
   * num cliente, e quem monta a agenda precisa mexer em UMA parada sem
   * refazer o dia inteiro.
   *
   * A lista INTEIRA vai junto porque a ordem da rota e a lista toda, e nao a
   * posicao de uma OS. O backend PERMUTA os horarios do dia nessa ordem: os
   * relogios combinados com os clientes ficam, muda quem atende em cada um.
   *
   * Ate 05/10/2026 ele reescrevia tudo com `08:00 + indice` — mover uma visita
   * trocava o horario de todas as outras, e foi o que o cliente relatou como
   * "a agenda se altera sozinho". Ver `horarios-da-rota.ts` no backend.
   */
  async function moverOs(group, index, direcao) {
    const destino = index + direcao
    if (destino < 0 || destino >= group.items.length) return
    // A ROTA sao as ordens em aberto: cancelada e concluida aparecem na lista
    // do dia como historico, mas nao ocupam parada nenhuma. Mandando-as junto,
    // uma visita cancelada recebia um horario combinado e empurrava uma viva
    // para outro — e a hora de uma ordem CONCLUIDA, que e o registro de quando
    // o servico foi feito, era reescrita. "Otimizar Rota" ja as ignorava
    // (`agenda.routes.ts`), e as setas nao.
    const ids = group.items.filter((o) => !ENCERRADAS.includes(o.status)).map((o) => o.id)
    const atual = ids.indexOf(group.items[index].id)
    const alvo = ids.indexOf(group.items[destino].id)
    if (atual < 0 || alvo < 0) return
    const [movida] = ids.splice(atual, 1)
    ids.splice(alvo, 0, movida)

    setBusy(true)
    try {
      await api.post('/agenda/reorder', {
        date,
        installer_id: group.installer_id,
        ordered_so_ids: ids,
      })
      await loadDay()
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao reordenar')
    } finally { setBusy(false) }
  }

  async function handleOptimize(installerId) {
    if (!installerId) {
      setError('Otimizar exige selecionar um instalador específico')
      return
    }
    setBusy(true)
    try {
      const r = await api.post('/agenda/optimize', { date, installer_id: installerId })
      flash(`${r.data.data.total} OS reordenadas`)
      await loadDay()
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao otimizar')
    } finally { setBusy(false) }
  }

  async function handleConfirmD1() {
    if (!confirm(`Disparar lembretes WhatsApp para clientes com OS em ${addDaysISO(date, 1)}?`)) return
    setBusy(true)
    try {
      const r = await api.post('/agenda/confirm-d1', { date: addDaysISO(date, 1) })
      flash(`${r.data.data.enfileirados} lembretes enfileirados de ${r.data.data.total_os} OS`)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro')
    } finally { setBusy(false) }
  }

  /** O formulario nasce com o que a ordem JA tem — e isto, recalculado no
   *  Salvar, e o que permite mandar somente o campo que a pessoa mexeu. */
  function valoresDaOs(os) {
    return {
      data_agendada: os.data_agendada ? String(os.data_agendada).slice(0, 10) : date,
      hora_agendada: os.hora_agendada || '',
      installer_id: os.installer_id ? String(os.installer_id) : '',
      status: os.status,
      observacoes: os.observacoes || '',
    }
  }

  function openEdit(os) {
    setEditing(os)
    setEditForm(valoresDaOs(os))
  }

  /**
   * Salvar manda SO o campo que mudou — e isso nao e economia de rede, e o
   * conserto de tres recusas medidas em producao em 06/10/2026:
   *
   *   · ordem SEM instalador: o modal mandava `installer_id: ''` e a API
   *     respondia "Dados invalidos" (campo em branco virava 0). Nao havia
   *     como marcar a hora de uma ordem que ainda nao tinha tecnico.
   *   · ordem em "aguardando peca": o modal reenviava o status atual, que a
   *     API nao aceitava gravar — nem para corrigir so a observacao.
   *   · o TECNICO levava 403 em TODA edicao ("sem permissao para alterar:
   *     installer_id"), porque quem atribui tecnico e a gestao e o modal
   *     mandava o campo mesmo sem ele ter tocado nele.
   *
   * `''` no instalador vira `null` de proposito: e assim que se DESATRIBUI,
   * e a API trata nulo como limpar o vinculo.
   */
  function corpoDaEdicao() {
    const original = valoresDaOs(editing)
    const corpo = {}
    for (const campo of ['data_agendada', 'hora_agendada', 'installer_id', 'status', 'observacoes']) {
      const atual = editForm[campo] ?? ''
      if (String(atual) === String(original[campo] ?? '')) continue
      corpo[campo] = campo === 'installer_id' && atual === '' ? null : atual
    }
    return corpo
  }

  async function saveEdit() {
    if (!editing) return
    const corpo = corpoDaEdicao()
    if (!Object.keys(corpo).length) { setEditing(null); flash('Nada mudou'); return }
    setBusy(true)
    try {
      await api.put(`/service-orders/${editing.id}`, corpo)
      setEditing(null)
      flash('OS atualizada')
      await loadDay()
    } catch (err) {
      setError(err.response?.data?.message || 'Erro')
    } finally { setBusy(false) }
  }

  return (
    <div>
      {/* O subtítulo dizia "confirmação AUTOMÁTICA D-1", e era falso:
          `POST /agenda/confirm-d1` só roda pelo botão à direita — não está no
          agendador (`workers/agendador.ts`), então ninguém dispara isso sozinho.
          Quem lesse "automática" deixaria de clicar, e o cliente não receberia
          confirmação de véspera nenhuma. Mesmo defeito que o site vendia. */}
      <PageHeader
        title={ehTecnico ? 'Minha Agenda' : 'Agenda de Técnicos'}
        subtitle={ehTecnico ? 'Suas ordens do dia e da semana' : 'Ordenação da rota e confirmação D-1 por WhatsApp'}
        icon="📅"
        color="orange"
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <input type="date" className="ios-input" value={paraCampoDeData(date)} onChange={(e) => setDate(e.target.value)}
              style={{ minWidth: 160, maxWidth: 190 }} />
            {view === 'day' && !ehTecnico && (
              <select className="ios-input" value={installerId} onChange={(e) => setInstallerId(e.target.value)}
                style={{ minWidth: 180, maxWidth: 220 }}>
                <option value="">Todos instaladores</option>
                {installers.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
              </select>
            )}
            <button className="ios-btn ios-btn-secondary" onClick={() => setView(view === 'day' ? 'week' : 'day')}>
              {view === 'day' ? 'Ver Semana' : 'Ver Dia'}
            </button>
            {!ehTecnico && (
              <button className="ios-btn ios-btn-primary" onClick={handleConfirmD1} disabled={busy}>
                {busy ? '...' : 'Confirmar D-1 (lembretes WhatsApp)'}
              </button>
            )}
          </div>
        }
      />

      {error && (
        <div style={{ ...card, borderColor: '#FF3B30', background: 'rgba(255,59,48,0.06)', marginBottom: 16, padding: 12 }}>
          <div style={{ color: '#FF3B30', fontWeight: 600 }}>{error}</div>
        </div>
      )}

      {loading ? (
        <div style={{ ...card, textAlign: 'center', padding: 40 }}>
          <div className="ios-spinner" style={{ margin: '0 auto 12px' }} />
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Carregando agenda...</div>
        </div>
      ) : view === 'week' && weekData ? (
        <WeekView data={weekData} onSelectDate={(d) => { setDate(d); setView('day') }} />
      ) : view === 'day' ? (
        Object.keys(itemsByInstaller).length === 0 ? (
          <div style={{ ...card, textAlign: 'center', padding: '44px 20px' }}>
            <div style={{ fontSize: 42, marginBottom: 10 }}>📅</div>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>Nenhuma OS agendada</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              Nada marcado para {fmtDate(date)}. {ehTecnico ? 'Aproveite o dia livre.' : 'Escolha outra data ou agende uma ordem.'}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {Object.entries(itemsByInstaller).map(([nome, group]) => (
              <div key={nome} style={card}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', marginBottom: 12, paddingBottom: 12, borderBottom: '1px solid var(--color-separator)' }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{nome}</div>
                    <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                      {group.items.length} OS · {fmtDate(date)}
                    </div>
                  </div>
                  {group.installer_id && (
                    <button className="ios-btn" onClick={() => handleOptimize(group.installer_id)} disabled={busy}
                      style={{ background: 'rgba(0,122,255,0.1)', color: '#007AFF', border: '1px solid #007AFF', borderRadius: 8, fontWeight: 600, cursor: 'pointer' }}>
                      Otimizar Rota
                    </button>
                  )}
                </div>
                {/* QUADRO: três cartões por faixa numa tela de 1.200px, um
                    por faixa no celular. `align-items: stretch` é o que faz os
                    cartões da mesma linha terminarem juntos — sem ele, uma
                    ordem sem endereço fica mais curta e a faixa sai
                    escalonada. */}
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(min(300px, 100%), 1fr))',
                  gap: 12, alignItems: 'stretch',
                }}>
                  {group.items.map((os, idx) => (
                    <OsCard
                      key={os.id}
                      os={os}
                      onAction={openEdit}
                      onVerObs={setVendoObs}
                      rota={group.installer_id && group.naRota > 1 && !ENCERRADAS.includes(os.status)
                        ? {
                            antes: () => moverOs(group, idx, -1),
                            depois: () => moverOs(group, idx, 1),
                            ehPrimeira: busy || os.id === group.primeiraDaRota,
                            ehUltima: busy || os.id === group.ultimaDaRota,
                          }
                        : null}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}

      <div className="ios-list-header" style={{ padding: '18px 2px 8px', display: 'flex', alignItems: 'center', gap: 7 }}>
        <span style={{ fontSize: 15 }}>📖</span>Como estes dois botões funcionam
      </div>
      <div className="ios-card" style={{ padding: 16, fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.7 }}>
        {/* Escrito para o DONO da empresa, e nao para quem programa. A versao
          * anterior dizia "basta plugar o cálculo nos handlers do backend",
          * "enfileira em whatsapp_queue" e "o worker WhatsApp ativo nas
          * integrações do tenant" — tres termos que so existem dentro do
          * codigo, numa tela que quem opera a agenda le. Texto que o leitor nao
          * entende nao e explicacao: e ruido que ensina a pular o quadro. */}
        {/* Este paragrafo descrevia "distribui os horarios a partir das 08:00,
          * 1 hora para cada" — e era verdade ate 05/10/2026, quando reordenar
          * reescrevia todos os horarios do dia. Texto de ajuda que descreve o
          * comportamento antigo e pior que nenhum: ensina a esperar o errado. */}
        <strong style={{ color: 'var(--color-text)' }}>Otimização de Rota:</strong> coloca as ordens do dia em ordem de endereço e troca entre elas os horários que já estavam marcados — os horários combinados com os clientes continuam os mesmos, muda só quem é atendido em cada um. Ordem sem horário recebe o próximo horário livre. É uma ordenação por nome de rua, não por distância real — então confira o roteiro antes de mandar o técnico, principalmente quando o dia tem bairros distantes.
        <br /><br />
        <strong style={{ color: 'var(--color-text)' }}>Setas ◀ ▶:</strong> mudam a ordem da rota e trocam os horários entre as duas ordens envolvidas — no quadro, quem vem antes fica à esquerda. Para marcar um horário novo, use <strong>Editar</strong> na própria ordem.
        <br /><br />
        <strong style={{ color: 'var(--color-text)' }}>Confirmação D-1:</strong> pega as ordens agendadas para o dia seguinte e prepara, para cada cliente, uma mensagem de WhatsApp com a hora, o técnico e o endereço. As mensagens ficam numa fila de saída e são enviadas em seguida — <strong>se o WhatsApp da sua empresa estiver conectado</strong> em Comunicação → WhatsApp. Sem essa conexão, elas ficam esperando e ninguém é avisado.
      </div>

      {/* MODAL EDIT */}
      {editing && (
        <div className="ios-modal-overlay" onClick={() => setEditing(null)}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setEditing(null)}>Cancelar</button>
              {/* `numero_os` ja vem como "OS-000064" — o prefixo daqui escrevia
                  "OS OS-000064" no titulo do modal. */}
              <h2>{editing.numero_os || `OS ${editing.id}`}</h2>
              <button className="ios-btn ios-btn-plain" style={{ fontWeight: 600 }} onClick={saveEdit} disabled={busy}>
                {busy ? '...' : 'Salvar'}
              </button>
            </div>
            <div className="ios-modal-body">
              <div style={{ marginBottom: 14, fontSize: 13, color: 'var(--color-text-secondary)' }}>
                {editing.client_nome} · {editing.endereco || '-'}
              </div>
              {!ehTecnico && (
                <>
                  <div className="ios-list-header" style={{ paddingLeft: 4 }}>📅 Quando</div>
                  <div className="ios-list" style={{ background: 'var(--color-surface-secondary)' }}>
                    <div className="ios-form-row"><label>Data</label><input type="date" value={paraCampoDeData(editForm.data_agendada || '')} onChange={(e) => setEditForm({ ...editForm, data_agendada: e.target.value })} /></div>
                    <div className="ios-form-row"><label>Hora</label><input type="time" value={paraCampoDeData(editForm.hora_agendada || '', 'time')} onChange={(e) => setEditForm({ ...editForm, hora_agendada: e.target.value })} /></div>
                  </div>
                </>
              )}
              {ehTecnico && (
                <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', margin: '0 4px 12px' }}>
                  {editing.data_agendada ? `Agendada para ${fmtDate(editing.data_agendada)}` : 'Sem data marcada'}
                  {editing.hora_agendada ? ` às ${editing.hora_agendada}` : ''} — para remarcar, fale com o escritório.
                </div>
              )}

              <div className="ios-list-header" style={{ marginTop: 12, paddingLeft: 4 }}>🔧 Atendimento</div>
              <div className="ios-list" style={{ background: 'var(--color-surface-secondary)' }}>
                {/* Quem atribui tecnico e a gestao: para o perfil instalador a
                    API recusa o campo (403), entao mostra-lo so produzia erro. */}
                {/* DATA E HORA tambem sao da gestao (decisao do dono,
                    06/10/2026): "do lado do tecnico o botao editar deve servir
                    apenas para ele mudar o status e adicionar a observacao
                    dele". Remarcar visita e combinar com o cliente, e quem fala
                    com o cliente e o escritorio — por isso os dois campos
                    somem para ele, e a API tambem recusa. */}
                {!ehTecnico && (
                  <div className="ios-form-row">
                    <label>Instalador</label>
                    <select value={editForm.installer_id || ''} onChange={(e) => setEditForm({ ...editForm, installer_id: e.target.value })}>
                      <option value="">-</option>
                      {installers.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}
                    </select>
                  </div>
                )}
                {/* Concluir e cancelar NAO sao status que se escolhe aqui: cada
                    um tem porta propria, com check-list, assinatura, ativacao da
                    placa e rastro. A lista oferecia os seis e a API grava estes
                    quatro — as outras duas escolhas davam "Dados invalidos". */}
                <div className="ios-form-row">
                  <label>Status</label>
                  <select value={editForm.status || 'agendada'} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
                    <option value="aberta">Aberta</option>
                    <option value="agendada">Agendada</option>
                    <option value="em_andamento">Em andamento</option>
                    <option value="aguardando_peca">Aguardando peça</option>
                  </select>
                </div>
              </div>
              <div style={{ fontSize: 11, color: 'var(--color-text-secondary)', margin: '6px 4px 0' }}>
                Concluir ou cancelar a ordem é feito na tela de Ordens de Serviço.
              </div>

              {/* A OBSERVACAO e a NOTA da ordem, e e da GESTAO.
                  O tecnico escreve na CONVERSA, logo abaixo. Ate 06/10/2026 os
                  dois escreviam nesta mesma caixa: quem salvasse por ultimo
                  apagava o recado do outro, sem erro e sem historico. */}
              {!ehTecnico && (
                <>
                  <div className="ios-list-header" style={{ marginTop: 12, paddingLeft: 4 }}>📝 Observação da ordem</div>
                  <div className="ios-list" style={{ background: 'var(--color-surface-secondary)' }}>
                    <div className="ios-form-row"><label>Observação</label><textarea rows={3} value={editForm.observacoes || ''} onChange={(e) => setEditForm({ ...editForm, observacoes: e.target.value })} /></div>
                  </div>
                </>
              )}

              {/* A CONVERSA dentro do proprio modal de edicao: e aqui que o
                  tecnico esta quando tem algo a dizer, e mandar ele fechar o
                  modal para escrever noutro lugar seria o mesmo que nao ter
                  canal. Ela grava sozinha, no botao Enviar — nao depende do
                  Salvar do cabecalho. */}
              <div className="ios-list-header" style={{ marginTop: 12, paddingLeft: 4 }}>💬 Mensagens</div>
              <ConversaDaOrdem ordemId={editing.id} altura={220} />
            </div>
          </div>
        </div>
      )}

      {/* A CONVERSA da ordem — modal, e nao um painel no topo: no celular a
          agenda e longa, e resposta que nasce fora da tela e indistinguivel de
          botao quebrado (29/09/2026).

          Ate 06/10/2026 isto era um quadro de LEITURA da observacao, e o
          escritorio nao tinha por onde responder: tecnico e gestao escreviam na
          mesma caixa de texto, e quem salvasse por ultimo apagava o recado do
          outro em silencio. */}
      {vendoObs && (
        <div className="ios-modal-overlay" onClick={() => fecharConversa()}>
          <div className="ios-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => fecharConversa()}>Fechar</button>
              <h2>{vendoObs.numero_os || `OS ${vendoObs.id}`}</h2>
              <span style={{ width: 60 }} />
            </div>
            <div className="ios-modal-body">
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 10 }}>
                {[vendoObs.client_nome, vendoObs.installer_nome && `técnico ${vendoObs.installer_nome}`]
                  .filter(Boolean).join(' · ')}
              </div>

              {/* A OBSERVACAO da ordem continua aparecendo, em leitura: ela e a
                  NOTA (o que o escritorio quer que apareca na ordem), e nao a
                  conversa. Sao coisas diferentes, e misturar as duas foi o
                  defeito. */}
              {String(vendoObs.observacoes ?? '').trim() && (
                <div style={{ marginBottom: 14 }}>
                  <div className="ios-list-header" style={{ paddingLeft: 4 }}>📝 Observação da ordem</div>
                  <div style={{
                    whiteSpace: 'pre-wrap', fontSize: 14, lineHeight: 1.5,
                    background: 'var(--color-surface-secondary)', borderRadius: 10, padding: '10px 12px',
                    overflowWrap: 'anywhere',
                  }}>{vendoObs.observacoes}</div>
                </div>
              )}

              <div className="ios-list-header" style={{ paddingLeft: 4 }}>💬 Mensagens</div>
              <ConversaDaOrdem ordemId={vendoObs.id} />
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

/**
 * A semana por instalador, em CARTÕES.
 *
 * Era uma matriz de instaladores × sete dias numa tabela de 800px de largura
 * mínima: no celular ela rolava para o lado, e a primeira coluna (o NOME do
 * instalador) ficava grudada enquanto os dias passavam — ver um número sem
 * saber de quem era exigia rolar de volta. Agora cada instalador é um cartão e
 * os sete dias são botões dentro dele, com o nome sempre à vista.
 *
 * O dia com OS fica azul e é tocável (leva para o dia); o dia vazio fica
 * apagado e inerte — botão que não faz nada ensina a não clicar.
 */
function WeekView({ data, onSelectDate }) {
  const grid = data.grid
  const installers = data.installers
  const days = data.days

  // Mapa: installer_id -> date -> qtd
  const map = {}
  for (const g of grid) {
    if (!map[g.installer_id]) map[g.installer_id] = {}
    map[g.installer_id][g.date] = g.qtd
  }

  const rotuloDoDia = (d) =>
    new Date(d).toLocaleDateString('pt-BR', { timeZone: 'UTC', weekday: 'short', day: '2-digit' }).replace('.', '')

  if (installers.length === 0) {
    return (
      <div className="ios-empty">
        <div style={{ fontSize: 46, marginBottom: 10, lineHeight: 1 }}>🔧</div>
        <div className="ios-empty-title">Nenhum instalador cadastrado</div>
        <div className="ios-empty-text">Cadastre a equipe de campo em Operação › Instaladores para montar a semana.</div>
      </div>
    )
  }

  return (
    <div>
      {/* A grade da semana conta so o que esta EM ABERTO (o backend tira
        * cancelada e concluida), e a visao de Dia mostra tudo. Medido em
        * 05/10/2026 no mesmo dia: Dia 4 ordens, Semana 3. Quem troca de visao
        * ve uma ordem "sumir" e conclui que o sistema perdeu a agenda — o
        * numero esta certo nas duas, o que faltava era dizer o que ele conta. */}
      {/* Sem `display:flex` aqui. Com flex + gap, CADA pedaco do texto vira um
        * item da caixa — o <strong> se separa do resto e o ponto final ganha um
        * espaco antes ("em aberto ."). Foi o print que pegou, depois de o build
        * e o lint passarem. Ver [[li-em-grid-sobrepoe-o-texto]]: o mesmo
        * defeito, em outro elemento. Frase e frase: fica num bloco de texto. */}
      <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginBottom: 10, lineHeight: 1.6 }}>
        📊 A semana conta só as ordens <strong>em aberto</strong>. Concluídas e canceladas não entram aqui, mas continuam aparecendo na visão de Dia.
      </div>
      {installers.map((i) => {
        const total = days.reduce((s, d) => s + (map[i.id]?.[d] || 0), 0)
        return (
          <div key={i.id} className="ios-card" style={{
            padding: 14, paddingLeft: 16, marginBottom: 10,
            borderLeft: `4px solid ${total > 0 ? 'var(--color-orange)' : 'var(--color-text-tertiary)'}`,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>{i.nome}</span>
              <span style={{
                display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                color: total > 0 ? 'var(--color-orange)' : 'var(--color-text-secondary)',
                background: total > 0 ? 'rgba(255,149,0,0.14)' : 'var(--color-surface-tertiary)',
              }}>📋 {total} OS na semana</span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {days.map((d) => {
                const qtd = map[i.id]?.[d] || 0
                const temOs = qtd > 0
                return (
                  <button className="ios-btn"
                    key={d}
                    type="button"
                    onClick={temOs ? () => onSelectDate(d) : undefined}
                    disabled={!temOs}
                    title={temOs ? `Ver o dia ${rotuloDoDia(d)}` : 'Sem ordem neste dia'}
                    style={{ minWidth: 62, borderRadius: 10,
                      border: temOs ? '1px solid var(--color-blue)' : '1px dashed var(--color-separator)',
                      background: temOs ? 'rgba(0,122,255,0.12)' : 'transparent',
                      color: temOs ? 'var(--color-blue)' : 'var(--color-text-tertiary)',
                      cursor: temOs ? 'pointer' : 'default',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}
                  >
                    <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'capitalize' }}>{rotuloDoDia(d)}</span>
                    <span style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {temOs ? qtd : '—'}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
