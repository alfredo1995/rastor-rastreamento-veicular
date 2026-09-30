import { useState, useEffect, useCallback } from 'react'
import MapaDispositivos from '../components/MapaDispositivos'
import api from '../services/api'
import TableScroller from '../components/TableScroller'
import { ignicaoTexto, ignicaoClasse, ignicaoFrase } from '../utils/formatting'

const MAX_MAP_DEVICES = 10

/**
 * Frescor das posições.
 *
 * Um mapa parado tem exatamente a mesma cara de um mapa atual — foi assim que
 * esta tela passou dois dias mostrando onde os veículos estavam anteontem, sem
 * nada avisando. A rotina automática busca posições a cada 120s; quando ela
 * falha (plataforma fora do ar, credencial vencida, worker desligado) o mapa
 * volta a envelhecer em silêncio. Estes limites existem para que isso apareça.
 *
 * `updated_at` é quando NÓS gravamos a posição, não a hora do aparelho. É ele
 * que responde "a sincronização está viva?". Um veículo desligado há uma
 * semana tem `data_hora` antiga e `updated_at` recente — e está tudo certo.
 */
const FRESCOR_EM_DIA_MIN = 5
const FRESCOR_ATRASADO_MIN = 30

/** Com que frequência a tela busca posições novas, em ms. */
const INTERVALO_RECARGA_MS = 60_000
/** Com que frequência o rótulo "há X min" é recalculado, em ms. */
const INTERVALO_RELOGIO_MS = 30_000

/**
 * Tipos de evento da plataforma (Traccar) traduzidos para o português.
 *
 * A tabela `tracking_events` guarda o CÓDIGO cru da plataforma — `ignitionOn`,
 * `deviceOverspeed`, `geofenceEnter`. A tela mostrava esse código em inglês, e
 * quem investiga "o que aconteceu com o carro" lia jargão. Medido na APOLLOSAT
 * em 30/09/2026: os sete tipos abaixo cobrem 7.678 eventos reais.
 *
 * Fallback é o próprio código: um tipo novo da plataforma aparece legível
 * (ainda que em inglês) em vez de sumir — traduzir escondendo o desconhecido
 * seria pior que mostrá-lo cru.
 */
const ROTULO_DE_EVENTO = {
  ignitionOn: 'Ignição ligada',
  ignitionOff: 'Ignição desligada',
  deviceOverspeed: 'Excesso de velocidade',
  deviceMoving: 'Em movimento',
  deviceStopped: 'Parado',
  deviceOnline: 'Comunicando',
  deviceOffline: 'Sem comunicação',
  deviceUnknown: 'Status desconhecido',
  deviceInactive: 'Inativo',
  geofenceEnter: 'Entrou na cerca',
  geofenceExit: 'Saiu da cerca',
  deviceFuelDrop: 'Queda de combustível',
  deviceFuelIncrease: 'Abastecimento',
  commandResult: 'Resposta de comando',
  queuedCommandSent: 'Comando enviado',
  maintenance: 'Manutenção',
  textMessage: 'Mensagem',
  driverChanged: 'Troca de motorista',
  media: 'Mídia',
  alarm: 'Alarme',
}

/**
 * Subtipos de alarme que ainda chegam com o código cru em `descricao`
 * (a maioria já vem em PT: "Bateria Baixa", "Vibrando"). Só os que faltam.
 */
const ROTULO_DE_ALARME = {
  powerCut: 'corte de energia',
  removing: 'violação/remoção',
  sos: 'SOS (pânico)',
  tow: 'reboque',
  lowBattery: 'bateria baixa',
  overspeed: 'excesso de velocidade',
}

function rotuloDeEvento(tipo) {
  if (!tipo) return 'evento'
  return ROTULO_DE_EVENTO[tipo] || tipo
}

/**
 * Detalhe legível do evento a partir de `descricao`.
 *
 * Remove o "alarme: " redundante (o rótulo em negrito já diz "Alarme") e
 * traduz o punhado de subtipos que ainda vêm em inglês. Devolve `null` quando
 * a descrição não acrescenta nada além do que o rótulo já mostra — é o caso de
 * `ignitionOn`, onde `descricao === tipo`.
 */
function detalheDoEvento(ev) {
  const desc = ev.descricao
  if (!desc || desc === ev.tipo) return null
  const semPrefixo = desc.replace(/^alarme:\s*/i, '')
  const traduzido = ROTULO_DE_ALARME[semPrefixo] || semPrefixo
  return traduzido
}

function minutosDesde(iso, agora) {
  if (!iso) return null
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((agora - t) / 60000))
}

function textoDeIdade(minutos) {
  if (minutos === null) return 'sem data'
  if (minutos < 1) return 'agora há pouco'
  if (minutos < 60) return `há ${minutos} min`
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return `há ${horas} h`
  const dias = Math.floor(horas / 24)
  return `há ${dias} dia${dias > 1 ? 's' : ''}`
}

/**
 * Estado da sincronização, a partir da posição gravada mais recentemente.
 * A rota já devolve ordenado por `updated_at` desc, mas o máximo é calculado
 * aqui para não depender dessa ordem continuar valendo.
 */
function frescorDasPosicoes(positions, agora) {
  if (positions.length === 0) return null

  const maisRecente = positions.reduce((maior, p) => {
    const t = p.updated_at ? new Date(p.updated_at).getTime() : 0
    return t > maior ? t : maior
  }, 0)
  if (!maisRecente) return null

  const minutos = minutosDesde(new Date(maisRecente).toISOString(), agora)
  if (minutos <= FRESCOR_EM_DIA_MIN) {
    return { nivel: 'ok', cor: 'var(--color-green)', rotulo: 'Posições em dia', minutos }
  }
  if (minutos <= FRESCOR_ATRASADO_MIN) {
    return { nivel: 'atraso', cor: 'var(--color-orange)', rotulo: 'Posições atrasando', minutos }
  }
  return { nivel: 'parado', cor: 'var(--color-red)', rotulo: 'Posições PARADAS', minutos }
}

export default function Tracking() {
  const [positions, setPositions] = useState([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState(null)
  const [selected, setSelected] = useState([])
  const [showMap, setShowMap] = useState(false)
  const [search, setSearch] = useState('')

  // Relógio próprio. Sem ele o rótulo "há 2 min" congelaria junto com a aba
  // aberta e continuaria dizendo "2 min" uma hora depois — a mesma mentira que
  // o indicador existe para evitar.
  const [agora, setAgora] = useState(() => Date.now())

  /**
   * Eventos do rastreador — `GET /tracking/events`.
   *
   * A rota existia e nenhuma tela a chamava (achado em 25/08/2026 pela guarda
   * de contrato de rotas). É a única leitura de `tracking_events` no sistema:
   * ignição, alarme, cerca virada, bateria. Sem ela, o operador vê ONDE o
   * veículo está e nunca vê O QUE aconteceu com ele — que é a pergunta que
   * vem logo depois de "o cliente ligou reclamando".
   */
  /**
   * Detalhe e Eventos abrem em MODAL, e não em cartão no topo da página.
   *
   * ─── O defeito que originou ───────────────────────────────────────────
   *
   * Filmado no celular em 29/09/2026, na APOLLOSAT (413 veículos): o operador
   * rola a lista, toca em "Detalhe" ou "Eventos" numa linha lá embaixo, e a
   * tela NÃO MUDA — 23 segundos de vídeo, nenhum pixel diferente. Os dois
   * botões pareciam mortos.
   *
   * Eles funcionavam. O painel nascia como cartão no COMEÇO da página, antes
   * do status e da tabela, e ninguém rolava a página de volta para ele. Pior:
   * o Chrome ancora a rolagem quando conteúdo entra acima da área visível,
   * então nem o solavanco que denunciaria a inserção aparecia. Resposta que
   * chega fora do campo de visão é indistinguível de botão quebrado — e o
   * custo foi um chamado de defeito sobre código que estava certo.
   *
   * O modal aparece onde a pessoa está olhando, em qualquer rolagem, e no
   * toque vira sheet de tela cheia (ver `@media` de toque no cupertino.css).
   * `aberto` é separado dos dados de propósito: o modal sobe no gesto, com
   * "Carregando...", em vez de esperar a resposta da API para dar sinal de
   * vida — que é a mesma falha vista de outro ângulo.
   */
  const [eventos, setEventos] = useState(null)
  const [eventosDe, setEventosDe] = useState(null)
  const [eventosAberto, setEventosAberto] = useState(false)
  const [carregandoEventos, setCarregandoEventos] = useState(false)
  // `meta` da API (total, page, last_page). A API pagina de 20 em 20; sem o
  // total real o cabeçalho dizia "(20)" para um veículo com 200 eventos, e não
  // havia como ver os mais antigos. Guardamos o meta e anexamos página a página.
  const [eventosMeta, setEventosMeta] = useState(null)
  const [carregandoMais, setCarregandoMais] = useState(false)

  /** Detalhe da última posição de UM veículo — `GET /tracking/positions/:id`. */
  const [detalhe, setDetalhe] = useState(null)
  const [detalheAberto, setDetalheAberto] = useState(false)

  useEffect(() => {
    Promise.all([
      api.get('/tracking/status').then(r => r.data.data).catch(() => null),
      api.get('/tracking/positions').then(r => r.data.data || []).catch(() => []),
    ]).then(([st, pos]) => {
      setStatus(st)
      setPositions(pos)
    }).finally(() => setLoading(false))
  }, [])

  // Busca posições sem piscar a tela. Usada pela recarga automática; o botão
  // "Atualizar" mostra o estado de carregando porque ali o usuário pediu e
  // espera retorno visível.
  const buscarPosicoes = useCallback(async () => {
    try {
      const r = await api.get('/tracking/positions')
      setPositions(r.data.data || [])
    } catch {
      // Falha de rede não pode limpar o que está na tela: o indicador de
      // frescor vai envelhecer sozinho e denunciar que parou de atualizar.
    }
    setAgora(Date.now())
  }, [])

  useEffect(() => {
    const recarga = setInterval(buscarPosicoes, INTERVALO_RECARGA_MS)
    const relogio = setInterval(() => setAgora(Date.now()), INTERVALO_RELOGIO_MS)
    return () => { clearInterval(recarga); clearInterval(relogio) }
  }, [buscarPosicoes])

  /**
   * Eventos, do veículo escolhido ou de todos.
   *
   * `vehicle_id` é opcional na rota, e a diferença importa: sem ele a lista é
   * do tenant inteiro (o que aconteceu hoje), com ele é a linha do tempo
   * daquele veículo (o que aconteceu com ESTE carro).
   */
  async function verEventos(pos) {
    setEventosAberto(true)
    setEventos(null)
    setEventosMeta(null)
    setCarregandoEventos(true)
    setEventosDe(pos ?? null)
    try {
      const params = { page: 1 }
      if (pos?.vehicle_id) params.vehicle_id = pos.vehicle_id
      const r = await api.get('/tracking/events', { params })
      setEventos(r.data.data || [])
      setEventosMeta(r.data.meta || null)
    } catch {
      setEventos([])
    } finally {
      setCarregandoEventos(false)
    }
  }

  // Anexa a próxima página à lista aberta, sem reabrir o modal e sem perder o
  // que já está na tela. A ordem (data_hora DESC) se mantém porque o backend
  // sempre devolve os mais recentes primeiro e nós só empilhamos ao fim.
  async function carregarMaisEventos() {
    if (!eventosMeta || carregandoMais) return
    const proxima = eventosMeta.page + 1
    if (proxima > eventosMeta.last_page) return
    setCarregandoMais(true)
    try {
      const params = { page: proxima }
      if (eventosDe?.vehicle_id) params.vehicle_id = eventosDe.vehicle_id
      const r = await api.get('/tracking/events', { params })
      setEventos(prev => [...(prev || []), ...(r.data.data || [])])
      setEventosMeta(r.data.meta || null)
    } catch {
      // Silêncio: o botão continua na tela para tentar de novo.
    } finally {
      setCarregandoMais(false)
    }
  }

  function fecharEventos() {
    setEventosAberto(false)
    setEventos(null)
    setEventosMeta(null)
    setEventosDe(null)
  }

  async function verDetalhe(pos) {
    setDetalheAberto(true)
    setDetalhe(null)
    // Posição sem `vehicle_id` existe: o rastreador reporta antes de ser
    // montado num veículo do cadastro. Antes o clique era ENGOLIDO aqui, sem
    // nada na tela — o mesmo sintoma de botão morto, por outra causa. Quem
    // não pode responder ainda deve pelo menos dizer por quê.
    if (!pos?.vehicle_id) {
      setDetalhe({ erro: 'Esta posição ainda não está ligada a um veículo do cadastro.' })
      return
    }
    try {
      const r = await api.get(`/tracking/positions/${pos.vehicle_id}`)
      setDetalhe(r.data.data)
    } catch (err) {
      setDetalhe({ erro: err.response?.data?.message || 'Posição não encontrada.' })
    }
  }

  function fecharDetalhe() {
    setDetalheAberto(false)
    setDetalhe(null)
  }

  function refresh() {
    setLoading(true)
    buscarPosicoes().finally(() => setLoading(false))
  }

  function toggleSelect(pos) {
    setSelected(prev => {
      const exists = prev.find(p => p.id === pos.id || (p.placa && p.placa === pos.placa))
      if (exists) return prev.filter(p => p !== exists)
      if (prev.length >= MAX_MAP_DEVICES) return prev
      return [...prev, pos]
    })
  }

  function isSelected(pos) {
    return selected.some(p => p.id === pos.id || (p.placa && p.placa === pos.placa))
  }

  function openMap() {
    if (selected.length === 0) return
    setShowMap(true)
  }

  const filtered = positions.filter(p => {
    if (!search) return true
    const s = search.toLowerCase()
    return (p.placa || '').toLowerCase().includes(s) ||
      (p.veiculo_modelo || '').toLowerCase().includes(s) ||
      (p.client_nome || '').toLowerCase().includes(s)
  })

  const selectedWithCoords = selected.filter(p => p.latitude && p.longitude)
  const frescor = frescorDasPosicoes(positions, agora)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <h1 className="app-page-title" style={{ marginBottom: 0 }}>Mapa / Posições</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          {selected.length > 0 && (
            <button className="ios-btn ios-btn-primary" onClick={openMap}>
              Ver no Mapa ({selected.length}/{MAX_MAP_DEVICES})
            </button>
          )}
          <button className="ios-btn ios-btn-secondary" onClick={() => verEventos(null)} disabled={carregandoEventos}>
            {carregandoEventos ? 'Carregando...' : 'Eventos'}
          </button>
          <button className="ios-btn ios-btn-secondary" onClick={refresh}>Atualizar</button>
        </div>
      </div>

      {(status || frescor) && (
        <div className="ios-card" style={{ padding: 16, marginBottom: 16, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          {status && (
            <>
              <span className={`ios-badge ${status.connected ? 'ios-badge-green' : 'ios-badge-red'}`}>
                {status.connected ? 'Traccar Conectado' : 'Traccar Desconectado'}
              </span>
              <span style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>{status.message}</span>
            </>
          )}

          {frescor && (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto',
              padding: '6px 12px', borderRadius: 8,
              background: frescor.nivel === 'ok' ? 'rgba(52,199,89,0.10)'
                : frescor.nivel === 'atraso' ? 'rgba(255,149,0,0.12)' : 'rgba(255,59,48,0.12)',
            }}>
              <span style={{ width: 9, height: 9, borderRadius: 5, background: frescor.cor, flexShrink: 0 }} />
              <span style={{ fontSize: 14, fontWeight: 600, color: frescor.cor }}>{frescor.rotulo}</span>
              <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                última {textoDeIdade(frescor.minutos)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Só aparece quando há motivo: mapa parado é o defeito que esta tela
          precisa denunciar, e o operador tem que saber onde olhar. */}
      {frescor?.nivel === 'parado' && (
        <div style={{
          padding: '12px 16px', marginBottom: 16, borderRadius: 10,
          background: 'rgba(255,59,48,0.08)', border: '1px solid rgba(255,59,48,0.25)',
          fontSize: 13, color: 'var(--color-text)', lineHeight: 1.6,
        }}>
          <strong style={{ color: 'var(--color-red)' }}>As posições abaixo não são as atuais.</strong>{' '}
          A última chegou {textoDeIdade(frescor.minutos)} e a busca automática roda a cada 2 minutos —
          ou seja, ela não está conseguindo falar com a plataforma de rastreamento.
          Confira o estado da rotina em <em>Gestão → Automações</em>, e a credencial em <em>Rastreamento → Sincronização</em>.
        </div>
      )}

      {selected.length > 0 && (
        <div style={{
          padding: '10px 14px', marginBottom: 12, borderRadius: 8,
          background: 'rgba(0,122,255,0.08)', fontSize: 14, color: 'var(--color-blue)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <span>{selected.length} dispositivo{selected.length > 1 ? 's' : ''} selecionado{selected.length > 1 ? 's' : ''} (máximo {MAX_MAP_DEVICES})</span>
          <button
            className="ios-btn ios-btn-plain"
            style={{ fontSize: 13, color: 'var(--color-red)' }}
            onClick={() => setSelected([])}
          >
            Limpar seleção
          </button>
        </div>
      )}

      <div className="ios-search" style={{ marginBottom: 16 }}>
        <span className="ios-search-icon">Q</span>
        <input type="text" placeholder="Buscar por placa, modelo, cliente..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : filtered.length === 0 ? (
        <div className="ios-card">
          <div className="ios-empty">
            <div className="ios-empty-icon">0</div>
            <div className="ios-empty-title">Nenhuma posição</div>
            <div className="ios-empty-text">Nenhum veículo com posição registrada.</div>
          </div>
        </div>
      ) : (
        <div className="ios-card">
          <TableScroller>
          <table className="ios-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}></th>
                <th>Placa</th>
                <th>Veículo</th>
                <th>Cliente</th>
                <th>Latitude</th>
                <th>Longitude</th>
                <th>Velocidade</th>
                <th>Ignição</th>
                <th>Última posição</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, i) => {
                const sel = isSelected(p)
                const canSelect = sel || selected.length < MAX_MAP_DEVICES
                return (
                  <tr
                    key={i}
                    style={{
                      background: sel ? 'rgba(0,122,255,0.06)' : undefined,
                      cursor: canSelect ? 'pointer' : 'not-allowed',
                      opacity: !canSelect ? 0.5 : 1,
                    }}
                    onClick={() => canSelect && toggleSelect(p)}
                  >
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={sel}
                        disabled={!canSelect}
                        onChange={() => {}}
                        style={{ width: 18, height: 18, cursor: 'pointer' }}
                      />
                    </td>
                    <td style={{ fontWeight: 600, textTransform: 'uppercase' }}>{p.placa || '-'}</td>
                    <td style={{ textTransform: 'uppercase' }}>{p.veiculo_modelo || '-'}</td>
                    <td>{p.client_nome || '-'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{p.latitude ?? '-'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{p.longitude ?? '-'}</td>
                    <td>{p.velocidade ?? '-'} km/h</td>
                    <td>
                      <span className={`ios-badge ${ignicaoClasse(p.ignicao)}`}>
                        {ignicaoTexto(p.ignicao)}
                      </span>
                    </td>
                    {/* `data_hora` e a hora do APARELHO — quando o veiculo
                        esteve ali. A coluna mostrava `updated_at`, a hora em
                        que a sincronizacao gravou, e por isso TODAS as linhas
                        exibiam o mesmo horario: parecia que a frota inteira
                        havia reportado no mesmo instante. Um veiculo parado ha
                        dias precisa aparecer com data de dias atras; o frescor
                        da sincronizacao vive no indicador do topo. */}
                    <td style={{ fontSize: 13, color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
                      {p.data_hora ? new Date(p.data_hora).toLocaleString('pt-BR') : '-'}
                    </td>
                    {/* `stopPropagation`: o clique na LINHA seleciona para o
                        mapa. Sem isto, ver o detalhe também marcaria o veículo
                        — e o operador ficaria com seleção que não pediu. */}
                    <td style={{ whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => verDetalhe(p)}>
                          Detalhe
                        </button>
                        <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => verEventos(p)}>
                          Eventos
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </TableScroller>
        </div>
      )}

      {/* ======== MODAL DETALHE ======== */}
      {detalheAberto && (
        <div className="ios-modal-overlay" onClick={fecharDetalhe}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={fecharDetalhe}>Fechar</button>
              <h2>{detalhe?.placa || 'Última posição'}</h2>
              <span />
            </div>
            <div className="ios-modal-body">
              {!detalhe ? (
                <div style={{ color: 'var(--color-text-secondary)' }}>Carregando...</div>
              ) : detalhe.erro ? (
                <div style={{ color: 'var(--color-red)' }}>{detalhe.erro}</div>
              ) : (
                <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.9 }}>
                  <div>{detalhe.endereco || '(sem endereço)'}</div>
                  <div style={{ fontFamily: 'monospace' }}>
                    {detalhe.latitude}, {detalhe.longitude}
                  </div>
                  <div>
                    {detalhe.velocidade != null && <>{detalhe.velocidade} km/h</>}
                    {detalhe.ignicao != null && <> · {ignicaoFrase(detalhe.ignicao)}</>}
                  </div>
                  <div>{detalhe.data_hora ? new Date(detalhe.data_hora).toLocaleString('pt-BR') : ''}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======== MODAL EVENTOS ======== */}
      {eventosAberto && (
        <div className="ios-modal-overlay" onClick={fecharEventos}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={fecharEventos}>Fechar</button>
              <h2>
                Eventos {eventosDe ? `— ${eventosDe.placa}` : '— todos os veículos'}
                {/* Total REAL, do meta — não `eventos.length`, que é só o que já
                    foi carregado. Dizer "(20)" para um veículo com 200 eventos
                    escondia 90% do que o operador procura. */}
                {eventosMeta && ` (${eventosMeta.total})`}
              </h2>
              <span />
            </div>
            <div className="ios-modal-body">
              {carregandoEventos || !eventos ? (
                <div style={{ color: 'var(--color-text-secondary)' }}>Carregando...</div>
              ) : eventos.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                  Nenhum evento registrado. A tabela `tracking_events` só recebe linha quando a
                  sincronização traz eventos da plataforma.
                </div>
              ) : (
                <>
                <div className="ios-list">
                  {eventos.map((ev) => (
                    <div key={ev.id} className="ios-list-item" style={{ padding: '8px 10px', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 13 }}>
                      <span>
                        {/* Rótulo em PT (`ignitionOn` → "Ignição ligada"); cai
                            no código cru se a plataforma mandar um tipo novo. */}
                        <strong>{rotuloDeEvento(ev.tipo || ev.evento)}</strong>
                        {ev.placa && <span style={{ color: 'var(--color-text-secondary)' }}> · {ev.placa}</span>}
                        {/* A descrição é o que separa um alarme de outro: `alarm`
                            sozinho pode ser corte de energia, pânico ou reboque. */}
                        {detalheDoEvento(ev) && (
                          <span style={{ color: 'var(--color-text-secondary)' }}> — {detalheDoEvento(ev)}</span>
                        )}
                      </span>
                      <span style={{ color: 'var(--color-text-secondary)', whiteSpace: 'nowrap' }}>
                        {/* `data_hora` é quando o EVENTO aconteceu; `created_at` é
                            quando nós o gravamos. Enquanto a tabela esteve vazia
                            os dois eram indistinguíveis — com a ingestão de 27/08
                            ligada, uma rodada grava centenas de linhas no mesmo
                            instante, e `created_at` fazia a tela inteira mostrar
                            o mesmo horário para eventos de horas diferentes. */}
                        {ev.data_hora
                          ? new Date(ev.data_hora).toLocaleString('pt-BR')
                          : (ev.created_at ? new Date(ev.created_at).toLocaleString('pt-BR') : '')}
                      </span>
                    </div>
                  ))}
                </div>

                {/* "Carregar mais": aparece só enquanto há evento não
                    carregado (o que já está na tela < total real). Sem ele, o
                    modal mostrava as 20 primeiras e emudecia sobre o resto.
                    Fica FORA do `.ios-list` porque a lista tem overflow:hidden
                    e recortaria o botão. */}
                {eventosMeta && eventos.length < eventosMeta.total && (
                  <div style={{ textAlign: 'center', marginTop: 12 }}>
                    <button
                      className="ios-btn ios-btn-secondary"
                      onClick={carregarMaisEventos}
                      disabled={carregandoMais}
                    >
                      {carregandoMais
                        ? 'Carregando...'
                        : `Carregar mais (${eventos.length} de ${eventosMeta.total})`}
                    </button>
                  </div>
                )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======== MODAL MAPA ======== */}
      {showMap && (
        <div className="ios-modal-overlay" onClick={() => setShowMap(false)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 900, width: '95vw' }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setShowMap(false)}>Fechar</button>
              <h2>Mapa - {selected.length} Dispositivo{selected.length > 1 ? 's' : ''}</h2>
              <span />
            </div>
            <div className="ios-modal-body" style={{ padding: 0 }}>
              {selectedWithCoords.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-secondary)' }}>
                  Nenhum dispositivo selecionado possui coordenadas válidas.
                </div>
              ) : (
                <>
                  {/* Antes havia aqui um iframe do Google Maps Embed com a
                      chave vazia — que o Google recusa — e, por cima dele, uma
                      div cinza em position:absolute cobrindo tudo. O mapa nao
                      carregava, e mesmo carregando ninguem veria. */}
                  <MapaDispositivos posicoes={selectedWithCoords} altura={450} />

                  <div style={{ padding: 16 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--color-text-secondary)' }}>
                      DISPOSITIVOS NO MAPA
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedWithCoords.map((p, i) => (
                        <div key={i} style={{
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          padding: '10px 14px', background: 'var(--color-bg-secondary)', borderRadius: 8,
                        }}>
                          <div>
                            <div style={{ fontWeight: 600, textTransform: 'uppercase' }}>{p.placa || 'S/Placa'}</div>
                            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                              {p.veiculo_modelo || '-'} {p.client_nome ? `- ${p.client_nome}` : ''}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 12, fontFamily: 'monospace' }}>
                              {p.latitude}, {p.longitude}
                            </div>
                            <div style={{ fontSize: 12 }}>
                              {p.velocidade ?? 0} km/h
                              <span className={`ios-badge ${ignicaoClasse(p.ignicao)}`} style={{ marginLeft: 6 }}>
                                {ignicaoTexto(p.ignicao)}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: 16, fontSize: 12, color: 'var(--color-text-secondary)' }}>
                      Posições da última sincronização. Clique num pino para ver placa,
                      velocidade e ignição.
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
