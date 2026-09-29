import { useState, useEffect, useCallback, useRef } from 'react'
import api, { carregarTodos } from '../services/api'
import PageHeader from '../components/PageHeader'
import TableScroller from '../components/TableScroller'
import useJanelaVirtual from '../hooks/useJanelaVirtual'
import PageSizeSelect, { lerPorPaginaSalvo, salvarPorPagina } from '../components/PageSizeSelect'
import { removeAccents, copyToClipboard, MOTIVO_OPTIONS, actionBtnStyle } from '../utils/formatting'
import { getStatusBadge, Toast } from '../utils/ui'
import { erroAoSalvar } from '../utils/erroDeValidacao'
import EstadoDoVeiculo from '../components/EstadoDoVeiculo'

// Helper: normaliza input de texto (remove acentos + UPPERCASE)
const up = (v) => removeAccents(v || '').toUpperCase()

/**
 * O formulario desta tela e escrito a mao, entao o rotulo nao sai de
 * `formFields` como no `CrudPage`. Sao os mesmos textos que a tela desenha —
 * nomear pela coluna do banco (`plan_id`, `client_id`) mandaria procurar um
 * campo por um nome que nao aparece em lugar nenhum.
 */
const ROTULO_DO_CAMPO = {
  placa: 'Placa',
  marca: 'Marca',
  modelo: 'Modelo',
  tipo_veiculo: 'Tipo Veículo',
  ano_fabricacao: 'Ano Fab.',
  ano_modelo: 'Ano Modelo',
  cor: 'Cor',
  chassi: 'Chassi',
  combustivel: 'Combustível',
  municipio: 'Município',
  uf: 'UF',
  client_id: 'Cliente',
  plan_id: 'Plano',
  renavam: 'Renavam',
}

/**
 * O ano como se escreve: "2010/2011" quando ha fabricacao e modelo, so o ano
 * quando ha um.
 *
 * Importacoes antigas gravaram ZERO em `ano_modelo` no lugar de deixar em
 * branco, e "0" e string nao vazia — a coluna vinha mostrando "1987/0" em toda
 * a frota de caminhoes. Ano de veiculo tem quatro digitos; o que nao tiver nao
 * e ano e nao entra no par.
 */
const anoValido = (v) => /^\d{4}$/.test(String(v ?? '')) && Number(v) > 1900
const anoExibido = (item) => {
  const fab = anoValido(item.ano_fabricacao) ? String(item.ano_fabricacao) : null
  const mod = anoValido(item.ano_modelo) ? String(item.ano_modelo) : null
  if (fab && mod) return fab === mod ? fab : `${fab}/${mod}`
  return fab || mod || (anoValido(item.ano) ? String(item.ano) : '')
}

/**
 * O que a consulta de placa sabe preencher, na ordem em que aparece na
 * revisao. Sao os campos que a wdapi2 devolve E que o cadastro de veiculo
 * aceita — o resto do retorno (especie, cilindradas, situacao) nao tem onde
 * ser gravado.
 */
const CAMPOS_DA_CONSULTA = [
  { campo: 'marca', rotulo: 'Marca' },
  { campo: 'modelo', rotulo: 'Modelo' },
  { campo: 'ano_fabricacao', rotulo: 'Ano fab.' },
  { campo: 'ano_modelo', rotulo: 'Ano mod.' },
  { campo: 'cor', rotulo: 'Cor' },
  { campo: 'tipo_veiculo', rotulo: 'Tipo' },
  { campo: 'combustivel', rotulo: 'Combustivel' },
  { campo: 'chassi', rotulo: 'Chassi' },
  { campo: 'municipio', rotulo: 'Municipio' },
  { campo: 'uf', rotulo: 'UF' },
]

/** A placa como a API quer: so letra e numero, em maiuscula. */
const placaLimpa = (v) => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()

/** Sem placa nao ha o que perguntar ao Detran — a linha nao pode ser marcada. */
const consultavel = (item) => placaLimpa(item.placa).length >= 7

/**
 * Vazio para efeito de preenchimento — a consulta COMPLETA o cadastro, nunca
 * sobrescreve o que ja esta la: o dado que alguem digitou olhando o documento
 * vale mais que o do Detran, que atrasa.
 *
 * Os anos tem regra propria porque importacao antiga gravou ZERO onde devia
 * ficar em branco, e um "0" contado como preenchido bloquearia justamente o
 * veiculo que a consulta viria consertar.
 */
const precisaPreencher = (item, campo) => {
  if (campo === 'ano_fabricacao' || campo === 'ano_modelo') return !anoValido(item[campo])
  return !String(item[campo] ?? '').trim()
}

const STATUS_FILTERS = [
  { key: 'todos', label: 'Todos' },
  { key: 'ativo', label: 'Ativos' },
  { key: 'inativo', label: 'Inativos' },
  { key: 'suspenso', label: 'Suspensos' },
  { key: 'cancelado', label: 'Cancelados' },
  // Nao e um status, e sim "o cadastro esta pronto?". Viaja pelo mesmo
  // parametro porque, para quem usa, e mais um botao na mesma fileira. Traz o
  // veiculo a que falta placa, cliente, marca, modelo ou ano — os campos sem
  // os quais nao da para identificar em campo, cobrar nem atender chamado.
  { key: 'incompleto', label: 'Incompletos' },
  // O outro pseudo-status, e hoje o mais importante desta tela: 403 veículos
  // ativos e ZERO com plano (medido em 28/08). Enquanto `plan_vehicle` estiver
  // vazia o preço sai do cadastro do CLIENTE, e 93 dos 103 clientes com placa
  // ativa não têm valor nenhum — é o maior buraco de receita do sistema.
  { key: 'sem_plano', label: 'Sem plano' },
]

export default function Vehicles() {
  // Qual placa esta com o quadro de estado aberto (posicao, ignicao, os dois
  // bloqueios). `null` = fechado.
  const [estadoDe, setEstadoDe] = useState(null)
  const [items, setItems] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [perPage, setPerPageState] = useState(lerPorPaginaSalvo)
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('todos')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({})
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  const [lookupResult, setLookupResult] = useState(null)
  const [clients, setClients] = useState([])
  const [clientsErro, setClientsErro] = useState('')
  // Os planos da empresa, para a etapa 1 do fluxo: escolher o plano da placa.
  // Ate 26/08/2026 nao havia onde escolher — `plan_vehicle` tinha zero linhas
  // e o preco morava num campo digitado a mao no cadastro do CLIENTE.
  const [plans, setPlans] = useState([])
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteWarning, setDeleteWarning] = useState(null) // 'excluir' | 'excluir_api'
  const [tenantMode, setTenantMode] = useState('manual')
  const [motivoTipo, setMotivoTipo] = useState('')
  const [motivoDetalhe, setMotivoDetalhe] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  // Consulta de placas em lote: marcar -> Consultar -> conferir -> Salvar.
  const [marcados, setMarcados] = useState(() => new Set())
  const [confirmando, setConfirmando] = useState(false)
  const [consulta, setConsulta] = useState(null)   // {total, feitos, placa} enquanto roda
  const [resultados, setResultados] = useState([]) // a revisao, antes de gravar
  // Atribuição de plano em lote: o modal e o que ele já sabe.
  const [planoLote, setPlanoLote] = useState(null) // { plan_id, substituir }
  const [aplicandoPlano, setAplicandoPlano] = useState(false)
  const [erroLote, setErroLote] = useState('')
  const [salvandoLote, setSalvandoLote] = useState(false)
  const pararConsulta = useRef(false)
  const refCorpo = useRef(null)
  const janela = useJanelaVirtual({ total: items.length, refCorpo })

  // Trocar o tamanho da pagina volta para a primeira: quem esta na pagina 8 e
  // passa de 15 para 50 cairia numa pagina 8 que nao existe mais, e a lista
  // apareceria vazia como se o filtro tivesse quebrado.
  const setPerPage = useCallback((n) => {
    setPerPageState(n)
    salvarPorPagina(n)
    setPage(1)
  }, [])

  const fetchItems = useCallback(async () => {
    setLoading(true)
    try {
      const params = { page, per_page: perPage }
      if (search) params.search = search
      if (activeFilter !== 'todos') params.status = activeFilter
      const { data } = await api.get('/vehicles', { params })
      setItems(data.data || [])
      setMeta(data.meta || null)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [page, perPage, search, activeFilter])

  useEffect(() => { fetchItems() }, [fetchItems])

  useEffect(() => {
    // Lista completa para o seletor de cliente. Pedia per_page=500, que a API
    // recusa com 422 (teto de 100): o erro caia num catch vazio e o seletor
    // ficava sem nenhum cliente, sem avisar.
    carregarTodos('/clients')
      .then(setClients)
      .catch((e) => setClientsErro(e?.response?.data?.message || 'Nao foi possivel carregar os clientes.'))
    // Só planos ATIVOS: o inativo continua precificando quem já o tem, mas
    // oferecê-lo numa venda nova é vender o que a empresa parou de vender.
    carregarTodos('/plans', { params: { status: 'ativo' } })
      .then(setPlans)
      .catch(() => setPlans([]))
    api.get('/auth/me').then(r => {
      const mode = r.data?.data?.tenant?.modo_operacao
      if (mode) setTenantMode(mode)
    }).catch(() => {})
  }, [])

  function openCreate() {
    setEditing(null)
    setForm({ placa: '' })
    setFormError('')
    setLookupResult(null)
    setShowModal(true)
  }

  function openEdit(item) {
    setEditing(item)
    setForm({ ...item })
    setFormError('')
    setLookupResult(null)
    setShowModal(true)
  }

  async function handleLookup() {
    const placa = (form.placa || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
    if (!placa || placa.length < 7) {
      setFormError('Digite uma placa válida (7 caracteres).')
      return
    }
    setLookingUp(true)
    setFormError('')
    setLookupResult(null)
    try {
      const { data } = await api.get('/plates/lookup', { params: { placa } })
      const fields = data.data?.fields || {}
      setLookupResult({
        source: data.data?.source,
        cached_at: data.data?.cached_at,
      })
      // Preenche campos mantendo placa digitada
      setForm(prev => ({
        ...prev,
        placa: fields.placa || prev.placa,
        marca: fields.marca || prev.marca || '',
        modelo: fields.modelo || prev.modelo || '',
        ano: fields.ano || prev.ano || '',
        ano_fabricacao: fields.ano_fabricacao || prev.ano_fabricacao || '',
        ano_modelo: fields.ano_modelo || prev.ano_modelo || '',
        cor: fields.cor || prev.cor || '',
        chassi: fields.chassi || prev.chassi || '',
        tipo_veículo: fields.tipo_veículo || prev.tipo_veículo || '',
        combustivel: fields.combustivel || prev.combustivel || '',
        municipio: fields.municipio || prev.municipio || '',
        uf: fields.uf || prev.uf || '',
      }))
    } catch (err) {
      const msg = err.response?.data?.message || 'Erro ao consultar placa.'
      setFormError(msg)
      if (err.response?.status === 429) {
        setFormError('Limite de consultas atingido! Tente novamente amanhã.')
      }
    } finally {
      setLookingUp(false)
    }
  }

  async function handleSave(e) {
    if (e) e.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      const payload = { ...form }
      // ano = ano_fabricacao (max 4 chars)
      if (payload.ano_fabricacao) {
        payload.ano = payload.ano_fabricacao.substring(0, 4)
      }
      // client_id vazio = null
      if (!payload.client_id) payload.client_id = null
      const endpoint = editing ? `/vehicles/${editing.id}` : '/vehicles'
      const method = editing ? 'put' : 'post'
      const { data } = await api[method](endpoint, payload)
      if (data.success) {
        setShowModal(false)
        fetchItems()
      } else {
        setFormError(data.message || 'Erro ao salvar')
      }
    } catch (err) {
      setFormError(erroAoSalvar(err, ROTULO_DO_CAMPO))
    } finally {
      setSaving(false)
    }
  }

  function openDeleteModal(item) {
    setDeleteTarget(item)
    setDeleteWarning(null)
    setMotivoTipo('')
    setMotivoDetalhe('')
  }

  async function handleDeleteAction(action) {
    if (!deleteTarget || !motivoTipo) return
    setDeleting(true)
    try {
      await api.delete(`/vehicles/${deleteTarget.id}?action=${action}`)
      setDeleteTarget(null)
      setDeleteWarning(null)
      fetchItems()
    } catch (err) {
      alert(err.response?.data?.message || 'Erro ao processar.')
    } finally {
      setDeleting(false)
    }
  }

  function handleField(key, value) {
    setForm(prev => ({ ...prev, [key]: value }))
  }

  // useRef, e nao `let`: uma variavel do corpo do componente e reinicializada
  // a cada render, entao `clearTimeout` sempre limpava `null` e o debounce
  // nunca debouncava — cada tecla disparava uma listagem.
  const searchTimer = useRef(null)
  function handleSearch(value) {
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => {
      setPage(1)
      setSearch(value)
    }, 400)
  }

  const copy = (text) => copyToClipboard(text, setToastMsg)

  /** Dinheiro em pt-BR. Local porque esta tela não formatava valor até agora. */
  const fmtBRL = (v) =>
    `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  /** O plano escolhido no modal do lote, para mostrar o valor antes de aplicar. */
  const planoDoLote = plans.find(p => String(p.id) === String(planoLote?.plan_id))

  function applyFilter(key) {
    setActiveFilter(key)
    setPage(1)
  }

  // ===================== CONSULTA DE PLACAS EM LOTE =====================
  //
  // Trocar de pagina, de filtro ou de busca zera a selecao. Manter marcado o
  // que saiu da tela levaria a consultar — e gravar — veiculo que quem clicou
  // nao esta mais vendo.
  useEffect(() => {
    setMarcados(new Set())
    setResultados([])
    setErroLote('')
  }, [page, perPage, search, activeFilter])

  const selecionaveis = items.filter(consultavel)
  const marcadosVisiveis = selecionaveis.filter((i) => marcados.has(i.id))
  const todosMarcados = selecionaveis.length > 0 && marcadosVisiveis.length === selecionaveis.length
  // O que o Salvar de fato gravaria: marcado na revisao E com campo a preencher.
  // Linha que voltou vazia ou com erro fica na lista para ser vista, mas nao conta.
  const aplicaveis = resultados.filter((r) => r.aplicar && Object.keys(r.preencher).length)

  function alternarMarca(id) {
    setMarcados((antes) => {
      const agora = new Set(antes)
      if (agora.has(id)) agora.delete(id); else agora.add(id)
      return agora
    })
  }

  function alternarTodos() {
    setMarcados(todosMarcados ? new Set() : new Set(selecionaveis.map((i) => i.id)))
  }

  function limparLote() {
    setMarcados(new Set())
    setResultados([])
    setErroLote('')
  }

  /**
   * Atribui um plano às placas marcadas.
   *
   * O servidor devolve o que ACONTECEU — quantas passaram a ter plano, quantas
   * já tinham, quantas ficaram de fora por não ter cliente. A mensagem é essa
   * resposta, e não um "pronto": quem manda 400 placas precisa saber o que
   * sobrou, senão a operação parece completa e o buraco continua, invisível.
   */
  async function aplicarPlanoEmLote() {
    setAplicandoPlano(true)
    setErroLote('')
    try {
      const { data } = await api.post('/vehicles/plano-em-lote', {
        plan_id: Number(planoLote.plan_id),
        vehicle_ids: marcadosVisiveis.map(v => Number(v.id)),
        substituir: !!planoLote.substituir,
      })
      setToastMsg(data?.message ?? 'Plano atribuído.')
      setPlanoLote(null)
      limparLote()
      await fetchItems()
    } catch (e) {
      setErroLote(e.response?.data?.message ?? 'Não foi possível atribuir o plano.')
    } finally { setAplicandoPlano(false) }
  }

  /**
   * Consulta uma placa de cada vez, de proposito.
   *
   * Em paralelo seria mais rapido, mas cada placa inedita gasta um credito na
   * wdapi2 e o teto de requisicoes e por minuto: disparar cinquenta juntas
   * derruba a rodada inteira no 429 e queima credito sem trazer dado. Uma de
   * cada vez tambem deixa parar no meio sem perder o que ja veio.
   */
  async function consultarLote() {
    const alvos = items.filter((i) => marcados.has(i.id) && consultavel(i))
    if (!alvos.length) return

    setConfirmando(false)
    setErroLote('')
    setResultados([])
    pararConsulta.current = false

    const saida = []
    let interrompido = ''
    for (let n = 0; n < alvos.length; n++) {
      if (pararConsulta.current) { interrompido = 'Consulta interrompida.'; break }
      const item = alvos[n]
      const placa = placaLimpa(item.placa)
      setConsulta({ total: alvos.length, feitos: n, placa })
      try {
        const { data } = await api.get('/plates/lookup', { params: { placa } })
        const campos = data.data?.fields || {}
        const preencher = {}
        for (const { campo } of CAMPOS_DA_CONSULTA) {
          const valor = String(campos[campo] ?? '').trim()
          if (valor && precisaPreencher(item, campo)) preencher[campo] = valor
        }
        // `ano` acompanha o ano de fabricacao: e a coluna que a listagem, os
        // relatorios e o filtro "Incompletos" leem.
        if (preencher.ano_fabricacao && !String(item.ano ?? '').trim()) {
          preencher.ano = preencher.ano_fabricacao.slice(0, 4)
        }
        saida.push({
          id: item.id, placa, origem: data.data?.source, preencher,
          aplicar: Object.keys(preencher).length > 0,
        })
      } catch (err) {
        const codigo = err.response?.status
        const msg = codigo === 429
          ? 'Limite de consultas da API atingido.'
          : (err.response?.data?.message || 'Falha ao consultar.')
        saida.push({ id: item.id, placa, erro: msg, preencher: {}, aplicar: false })
        // O 429 nao e problema desta placa, e da conta: insistir nas seguintes
        // so gasta tempo e devolve o mesmo erro.
        if (codigo === 429) { interrompido = 'Parou no limite de consultas da API. O que ja veio esta abaixo.'; break }
      }
      setResultados([...saida])
    }

    setConsulta(null)
    setResultados(saida)
    if (interrompido) setErroLote(interrompido)
  }

  function alternarAplicar(id) {
    setResultados((antes) => antes.map((r) => (r.id === id ? { ...r, aplicar: !r.aplicar } : r)))
  }

  async function salvarLote() {
    if (!aplicaveis.length) return
    setSalvandoLote(true)
    setErroLote('')
    let gravados = 0
    const falhas = []
    for (const r of aplicaveis) {
      try {
        await api.put(`/vehicles/${r.id}`, r.preencher)
        gravados++
      } catch (err) {
        falhas.push(`${r.placa}: ${err.response?.data?.message || 'falha ao salvar'}`)
      }
    }
    setSalvandoLote(false)
    if (falhas.length) setErroLote(`${gravados} salvo(s). Falhou: ${falhas.join('; ')}`)
    else {
      setResultados([])
      setMarcados(new Set())
      setToastMsg(`${gravados} veiculo(s) atualizado(s)`)
      setTimeout(() => setToastMsg(''), 2200)
    }
    fetchItems()
  }


  return (
    <div>
      <PageHeader
        title="Veículos"
        icon="V"
        color="orange"
        right={
          <button className="ios-btn ios-btn-primary" onClick={openCreate}>+ Novo Veículo</button>
        }
      />

      <div className="ios-search">
        <span className="ios-search-icon">Q</span>
        <input type="text" placeholder="Buscar por placa, marca, modelo..." defaultValue={search} onChange={e => handleSearch(e.target.value)} />
      </div>

      {/* Filtros de status */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
        {STATUS_FILTERS.map(f => (
          <button
            key={f.key}
            className={`ios-btn ios-btn-sm ${activeFilter === f.key ? 'ios-btn-primary' : 'ios-btn-secondary'}`}
            onClick={() => applyFilter(f.key)}
            style={{ fontSize: 12, padding: '4px 12px' }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Barra do lote. O botao Consultar so existe depois que ha algo marcado:
          antes disso ele nao teria o que consultar, e um botao que so serve
          para dizer "marque alguma coisa" e um passo a mais, nao uma ajuda. */}
      {!loading && items.length > 0 && (
        <div style={{
          display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
          padding: '10px 14px', marginBottom: 12, borderRadius: 10,
          background: marcadosVisiveis.length ? 'rgba(0,122,255,0.08)' : 'var(--color-bg-secondary, rgba(120,120,128,0.06))',
          border: marcadosVisiveis.length ? '1px solid rgba(0,122,255,0.25)' : '1px solid transparent',
        }}>
          <span style={{ fontSize: 13, fontWeight: marcadosVisiveis.length ? 600 : 400, color: marcadosVisiveis.length ? 'var(--color-blue, #007AFF)' : 'var(--color-text-secondary)' }}>
            {marcadosVisiveis.length
              ? `${marcadosVisiveis.length} veículo(s) marcado(s)`
              : 'Marque os veículos para consultar a placa e completar o cadastro'}
          </span>

          {marcadosVisiveis.length > 0 && (
            <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
              <button
                className="ios-btn ios-btn-sm ios-btn-primary"
                onClick={() => setConfirmando(true)}
                disabled={!!consulta || salvandoLote}
                style={{ fontSize: 13, padding: '5px 14px' }}
              >
                Consultar ({marcadosVisiveis.length})
              </button>
              {/* Atribuir plano vive na MESMA barra que consultar placa: as
                  duas respondem "o que faço com as marcadas?", e separar em
                  dois lugares faria o operador marcar tudo duas vezes. */}
              <button
                className="ios-btn ios-btn-sm ios-btn-primary"
                onClick={() => setPlanoLote({ plan_id: '', substituir: false })}
                disabled={!!consulta || salvandoLote || plans.length === 0}
                title={plans.length === 0 ? 'Nenhum plano ativo cadastrado' : undefined}
                style={{ fontSize: 13, padding: '5px 14px' }}
              >
                Atribuir plano ({marcadosVisiveis.length})
              </button>
              <button
                className="ios-btn ios-btn-sm ios-btn-secondary"
                onClick={limparLote}
                disabled={!!consulta || salvandoLote}
                style={{ fontSize: 13, padding: '5px 14px' }}
              >
                Limpar
              </button>
            </div>
          )}
        </div>
      )}

      {/* Erro que sobra da consulta quando nao ha revisao aberta para mostra-lo. */}
      {erroLote && resultados.length === 0 && !consulta && (
        <div style={{ padding: '10px 14px', marginBottom: 12, borderRadius: 8, fontSize: 13, background: 'rgba(255,59,48,0.08)', color: 'var(--color-red)' }}>
          {erroLote}
        </div>
      )}

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : items.length === 0 ? (
        <div className="ios-card">
          <div className="ios-empty">
            <div className="ios-empty-icon">0</div>
            <div className="ios-empty-title">Nenhum veículo</div>
            <div className="ios-empty-text">Clique em "+ Novo Veículo" para cadastrar</div>
          </div>
        </div>
      ) : (
        <div className="ios-card">
          <TableScroller>
          {/* Sem `nowrap`: era ele que impedia a tabela de encolher. Cada
              coluna tem largura minima legivel no CSS — ate ela a tabela
              acompanha a tela, depois dela entra a barra horizontal, e o
              tamanho da letra nao muda em largura nenhuma. `data-label` e o
              rotulo do cartao do celular, onde o cabecalho nao aparece. */}
          <table className="ios-table" style={{ width: '100%', tableLayout: 'auto' }}>
            <thead>
              <tr>
                {/* `data-label` tambem no cabecalho: a largura de uma coluna e
                    a MAIOR entre suas celulas, entao um `th` sem o piso menor
                    anularia o ajuste feito nos `td`. */}
                {/* Sem `data-label`: no cartao do celular a caixa de marcar
                    aparece solta no topo, sem rotulo, como no iOS. */}
                <th style={{ width: 34, textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    checked={todosMarcados}
                    ref={(el) => { if (el) el.indeterminate = marcadosVisiveis.length > 0 && !todosMarcados }}
                    onChange={alternarTodos}
                    disabled={selecionaveis.length === 0 || !!consulta}
                    title="Marcar todos da pagina"
                    style={{ width: 18, height: 18, cursor: 'pointer' }}
                  />
                </th>
                <th data-label="Placa">Placa</th>
                <th data-label="Na Plataforma">Na Plataforma</th>
                <th data-label="Marca/Modelo">Marca/Modelo</th>
                <th data-label="Ano">Ano</th>
                <th data-label="Cor">Cor</th>
                <th data-label="Tipo">Tipo</th>
                <th data-label="Cliente">Cliente</th>
                <th data-label="Plano">Plano</th>
                <th data-label="Status">Status</th>
                <th data-label="">Acoes</th>
              </tr>
            </thead>
            {/* Object pooling — ver hooks/useJanelaVirtual.js */}
            <tbody ref={refCorpo}>
              {janela.alturaAcima > 0 && (
                <tr aria-hidden="true"><td style={{ height: janela.alturaAcima, padding: 0, border: 0 }} colSpan={11} /></tr>
              )}
              {items.slice(janela.inicio, janela.fim).map((item, i) => (
                <tr key={janela.chaveDoSlot(janela.inicio + i)} data-linha>
                  <td style={{ textAlign: 'center' }}>
                    <input
                      type="checkbox"
                      checked={marcados.has(item.id)}
                      onChange={() => alternarMarca(item.id)}
                      disabled={!consultavel(item) || !!consulta}
                      title={consultavel(item) ? 'Marcar para consultar a placa' : 'Sem placa para consultar'}
                      style={{ width: 18, height: 18, cursor: consultavel(item) ? 'pointer' : 'not-allowed' }}
                    />
                  </td>
                  <td data-label="Placa" style={{ fontWeight: 600, textTransform: 'uppercase', cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy(item.placa)}>{item.placa || '-'}</td>
                  {/* O valor exato que a plataforma mostra, sem traducao. E por
                      esta coluna que se confere as duas listas — e, para o
                      veiculo sem placa, e o unico nome que ele tem. */}
                  <td data-label="Na Plataforma" style={{ cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy([item.nome_plataforma, item.descricao_plataforma].filter(Boolean).join(' '))}>
                    <div>{item.nome_plataforma || '-'}</div>
                    <div className="ios-cell-sub">{item.descricao_plataforma || ''}</div>
                  </td>
                  <td data-label="Marca/Modelo" style={{ textTransform: 'uppercase', cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy([item.marca, item.modelo].filter(Boolean).join(' '))}>
                    <div>{item.marca || '-'}</div>
                    <div className="ios-cell-sub">{item.modelo || ''}</div>
                  </td>
                  <td data-label="Ano" style={{ cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy(anoExibido(item))}>{anoExibido(item) || '-'}</td>
                  <td data-label="Cor" style={{ textTransform: 'uppercase', cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy(item.cor)}>{item.cor || '-'}</td>
                  {/* A API grava em `tipo_veiculo`; a coluna lia so a versao
                      acentuada e por isso o tipo trazido pela consulta nao
                      aparecia aqui. */}
                  <td data-label="Tipo" style={{ textTransform: 'uppercase', cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy(item.tipo_veiculo || item.tipo_veículo || item.tipo)}>{item.tipo_veiculo || item.tipo_veículo || item.tipo || '-'}</td>
                  <td data-label="Cliente" style={{ cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy(item.client_nome)}>{item.client_nome || '-'}</td>
                  {/* Placa sem plano aparece em VERMELHO, e nao como um traco
                      discreto: e dela que sai o preco da fatura, e uma placa no
                      ar sem preco nao gera cobranca nenhuma — receita que nao
                      entra sem ninguem perceber. Uma por uma ninguem nota; e
                      olhando a frota inteira que a falha salta. */}
                  <td data-label="Plano" style={{ cursor: 'pointer' }} title="Clique para copiar" onClick={() => copy(item.plano_nome)}>
                    {item.plano_nome
                      ? (<>
                          <div>{item.plano_nome}</div>
                          <div className="ios-cell-sub">R$ {Number(item.plano_valor || 0).toFixed(2)}</div>
                        </>)
                      : (<span style={{ color: 'var(--color-red)' }} title="Sem plano: esta placa nao tem preco proprio">sem plano</span>)}
                  </td>
                  <td data-label="Status">{getStatusBadge(item.status)}</td>
                  <td data-label="">
                    <div style={{ display: 'flex', gap: 5 }}>
                      {/* Onde esta, ignicao, motor e rastreamento — lido AO VIVO
                          na plataforma. Fica ANTES de editar porque e leitura:
                          e a pergunta que se faz antes de mexer em qualquer
                          coisa ("o cliente disse que o carro nao aparece"). */}
                      <button className="crud-action-btn" onClick={() => setEstadoDe(item)} title="Estado do rastreador" style={actionBtnStyle('var(--color-blue)')}>R</button>
                      <button className="crud-action-btn" onClick={() => openEdit(item)} title="Editar" style={actionBtnStyle('var(--color-orange)')}>E</button>
                      <button className="crud-action-btn" onClick={() => openDeleteModal(item)} title="Excluir" style={actionBtnStyle('var(--color-red)')}>X</button>
                    </div>
                  </td>
                </tr>
              ))}
              {janela.alturaAbaixo > 0 && (
                <tr aria-hidden="true"><td style={{ height: janela.alturaAbaixo, padding: 0, border: 0 }} colSpan={11} /></tr>
              )}
            </tbody>
          </table>
          </TableScroller>
        </div>
      )}

      {/* A barra aparece sempre que houver registro, e nao so quando ha mais de
          uma pagina: com 50 por pagina uma lista de 30 cabe inteira, e se a
          barra sumisse nao haveria como voltar para 10. */}
      {meta && meta.total > 0 && (
        <div className="ios-pagination">
          <span>{meta.from}-{meta.to} de {meta.total}</span>
          <div className="ios-pagination-buttons">
            <PageSizeSelect value={perPage} onChange={setPerPage} />
            {meta.last_page > 1 && (
              <>
                <button className="ios-pagination-btn" disabled={meta.current_page <= 1} onClick={() => setPage(meta.current_page - 1)}>Anterior</button>
                <button className="ios-pagination-btn" disabled={meta.current_page >= meta.last_page} onClick={() => setPage(meta.current_page + 1)}>Próximo</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ======== MODAL CADASTRO/EDIÇÃO ======== */}
      {showModal && (
        <div className="ios-modal-overlay">
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setShowModal(false)}>Cancelar</button>
              <h2>{editing ? 'Editar Veículo' : 'Novo Veículo'}</h2>
              <button className="ios-btn ios-btn-plain" style={{ fontWeight: 600 }} onClick={handleSave} disabled={saving}>
                {saving ? '...' : 'Salvar'}
              </button>
            </div>
            <div className="ios-modal-body">
              {editing && editing.status && editing.status !== 'ativo' && (
                <div style={{
                  padding: '10px 14px', marginBottom: 16, borderRadius: 8, fontSize: 14, fontWeight: 600,
                  background: editing.status === 'inativo' ? 'rgba(142,142,147,0.1)' : 'rgba(255,59,48,0.08)',
                  color: editing.status === 'inativo' ? 'var(--color-text-secondary)' : 'var(--color-red)',
                }}>
                  Status atual: {editing.status.toUpperCase()}
                </div>
              )}

              {formError && (
                <div style={{ padding: '10px 14px', marginBottom: 16, background: 'rgba(255,59,48,0.08)', borderRadius: 8, fontSize: 14, color: 'var(--color-red)' }}>
                  {formError}
                </div>
              )}

              {/* Placa + Consultar */}
              <div className="ios-list-header">Placa do Veículo</div>
              <div className="ios-list">
                <div className="ios-form-row" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <label style={{ minWidth: 50 }}>Placa</label>
                  <input
                    type="text"
                    placeholder="ABC1D23"
                    value={form.placa || ''}
                    onChange={e => handleField('placa', up(e.target.value))}
                    style={{ flex: 1, textTransform: 'uppercase', fontWeight: 600, fontSize: 16 }}
                    maxLength={7}
                    required
                  />
                  <button
                    className="ios-btn ios-btn-primary ios-btn-sm"
                    onClick={handleLookup}
                    disabled={lookingUp || !form.placa}
                    type="button"
                    style={{ whiteSpace: 'nowrap' }}
                  >
                    {lookingUp ? 'Consultando...' : 'Consultar'}
                  </button>
                </div>
              </div>

              {/* Resultado da consulta */}
              {lookupResult && (
                <div style={{
                  padding: '8px 14px', margin: '8px 0', borderRadius: 8,
                  background: 'rgba(52,199,89,0.08)', fontSize: 13, color: 'var(--color-green)',
                }}>
                  Dados preenchidos automaticamente
                  {lookupResult.source === 'cache' && ' (cache - sem custo)'}
                  {lookupResult.source === 'api' && ' (consulta nova)'}
                </div>
              )}

              {/* Dados do Veículo */}
              <div className="ios-list-header" style={{ marginTop: 12 }}>Dados do Veículo</div>
              <div className="ios-list">
                <div className="ios-form-row">
                  <label>Marca</label>
                  <input type="text" placeholder="Ex: CHEVROLET" value={form.marca || ''} onChange={e => handleField('marca', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="ios-form-row">
                  <label>Modelo</label>
                  <input type="text" placeholder="Ex: S10 LS DD4" value={form.modelo || ''} onChange={e => handleField('modelo', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="ios-form-row">
                  <label>Tipo Veículo</label>
                  <input type="text" placeholder="Ex: CAMINHONETE" value={form.tipo_veículo || ''} onChange={e => handleField('tipo_veículo', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="ios-form-row">
                  <label>Ano Fab.</label>
                  <input type="text" placeholder="2021" value={form.ano_fabricacao || ''} onChange={e => handleField('ano_fabricacao', e.target.value)} maxLength={4} />
                </div>
                <div className="ios-form-row">
                  <label>Ano Modelo</label>
                  <input type="text" placeholder="2022" value={form.ano_modelo || ''} onChange={e => handleField('ano_modelo', e.target.value)} maxLength={4} />
                </div>
                <div className="ios-form-row">
                  <label>Cor</label>
                  <input type="text" placeholder="Ex: PRATA" value={form.cor || ''} onChange={e => handleField('cor', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="ios-form-row">
                  <label>Chassi</label>
                  <input type="text" placeholder="CHASSI" value={form.chassi || ''} onChange={e => handleField('chassi', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="ios-form-row">
                  <label>Combustível</label>
                  <input type="text" placeholder="Ex: DIESEL" value={form.combustivel || ''} onChange={e => handleField('combustivel', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
              </div>

              {/* Localização */}
              <div className="ios-list-header" style={{ marginTop: 12 }}>Localização</div>
              <div className="ios-list">
                <div className="ios-form-row">
                  <label>Município</label>
                  <input type="text" placeholder="Ex: SÃO PAULO" value={form.municipio || ''} onChange={e => handleField('municipio', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
                <div className="ios-form-row">
                  <label>UF</label>
                  <input type="text" placeholder="SP" value={form.uf || ''} onChange={e => handleField('uf', up(e.target.value))} maxLength={2} style={{ textTransform: 'uppercase' }} />
                </div>
              </div>

              {/* Vínculo */}
              <div className="ios-list-header" style={{ marginTop: 12 }}>Vínculo</div>
              <div className="ios-list">
                <div className="ios-form-row">
                  <label>Cliente</label>
                  <select value={form.client_id || ''} onChange={e => handleField('client_id', e.target.value || null)}>
                    <option value="">
                      {clientsErro
                        ? 'Erro ao carregar clientes'
                        : clients.length === 0
                          ? 'Nenhum cliente cadastrado'
                          : 'Sem cliente (vincular depois)'}
                    </option>
                    {clients.map(c => (
                      <option key={c.id} value={c.id}>{c.nome} {c.cpf_cnpj ? `(${c.cpf_cnpj})` : ''}</option>
                    ))}
                  </select>
                </div>
                <div className="ios-form-row">
                  <label>Plano</label>
                  <select
                    value={form.plan_id || ''}
                    onChange={e => handleField('plan_id', e.target.value || null)}
                    disabled={!form.client_id}
                    title={form.client_id ? '' : 'Vincule um cliente antes: o plano é o preço acordado com alguém.'}
                  >
                    <option value="">
                      {!form.client_id
                        ? 'Vincule o cliente primeiro'
                        : plans.length === 0
                          ? 'Nenhum plano ativo cadastrado'
                          : 'Sem plano'}
                    </option>
                    {plans.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.nome} — R$ {Number(p.valor || 0).toFixed(2)}
                      </option>
                    ))}
                  </select>
                </div>
                {/* É daqui que sai o preço da fatura desta placa, com o
                    pró-rata contado da ativação. Sem plano, a cobrança cai no
                    valor mensal digitado no cadastro do cliente — que é como
                    cinco clientes acabaram com o mesmo R$ 280 para frotas de
                    1 a 12 veículos. */}
                <div style={{ padding: '6px 16px', fontSize: 12, color: 'var(--ios-gray)' }}>
                  O plano define quanto esta placa custa na fatura. A primeira
                  cobrança é proporcional aos dias a partir da ativação.
                </div>
                <div className="ios-form-row">
                  <label>Renavam</label>
                  <input type="text" placeholder="RENAVAM" value={form.renavam || ''} onChange={e => handleField('renavam', up(e.target.value))} style={{ textTransform: 'uppercase' }} />
                </div>
              </div>

              {/* Reativar - aparece ao editar veículo que não está ativo */}
              {editing && editing.status && editing.status !== 'ativo' && (
                <div style={{ marginTop: 16 }}>
                  <button
                    className="ios-btn"
                    style={{
                      width: '100%', padding: '14px', fontSize: 15,
                      background: 'rgba(52,199,89,0.1)', color: 'var(--color-green)',
                      border: '1px solid rgba(52,199,89,0.3)', borderRadius: 10, fontWeight: 600,
                    }}
                    onClick={async () => {
                      setSaving(true)
                      try {
                        await api.put(`/vehicles/${editing.id}`, { status: 'ativo' })
                        setShowModal(false)
                        fetchItems()
                      } catch (err) {
                        setFormError(err.response?.data?.message || 'Erro ao reativar')
                      } finally {
                        setSaving(false)
                      }
                    }}
                    disabled={saving}
                    type="button"
                  >
                    {saving ? 'Reativando...' : 'Reativar Veículo'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======== MODAL EXCLUIR ======== */}
      {deleteTarget && !deleteWarning && (
        <div className="ios-modal-overlay" onClick={() => !deleting && setDeleteTarget(null)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setDeleteTarget(null)} disabled={deleting}>X</button>
              <h2>Remover Veículo</h2>
              <div style={{ width: 44 }} />
            </div>
            <div className="ios-modal-body">
              <div style={{ textAlign: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 4 }}>{deleteTarget.placa}</div>
                <div style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
                  {[deleteTarget.marca, deleteTarget.modelo].filter(Boolean).join(' ') || 'Veículo'}
                </div>
              </div>

              {/* Motivo obrigatorio */}
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', display: 'block', marginBottom: 8 }}>Motivo *</label>
                {MOTIVO_OPTIONS.map(opt => (
                  <label key={opt.value} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', cursor: 'pointer', fontSize: 14 }}>
                    <input type="radio" name="motivo_tipo_v" value={opt.value} checked={motivoTipo === opt.value} onChange={() => setMotivoTipo(opt.value)} />
                    {opt.label}
                  </label>
                ))}
              </div>
              {motivoTipo === 'outros' && (
                <div style={{ marginBottom: 12 }}>
                  <textarea value={motivoDetalhe} onChange={e => setMotivoDetalhe(up(e.target.value))} placeholder="Descreva o motivo..." rows={3}
                    style={{ width: '100%', borderRadius: 8, border: '1px solid var(--color-separator)', padding: 10, fontSize: 14, resize: 'vertical', textTransform: 'uppercase' }} />
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  className="ios-btn ios-btn-secondary"
                  style={{ width: '100%', padding: '14px', fontSize: 15 }}
                  onClick={() => handleDeleteAction('inativar')}
                  disabled={deleting || !motivoTipo}
                >
                  {deleting ? 'Processando...' : 'Inativar'}
                  <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                    Mantém no banco, muda status para inativo
                  </div>
                </button>

                <button
                  className="ios-btn ios-btn-destructive"
                  style={{ width: '100%', padding: '14px', fontSize: 15 }}
                  onClick={() => { if (motivoTipo) setDeleteWarning('excluir') }}
                  disabled={deleting || !motivoTipo}
                >
                  Excluir do Banco
                  <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>
                    Remove permanentemente do sistema RASTOR
                  </div>
                </button>

                {tenantMode === 'api' && (
                  <button
                    className="ios-btn"
                    style={{
                      width: '100%', padding: '14px', fontSize: 15,
                      background: '#1a1a1a', color: 'white', borderRadius: 10,
                    }}
                    onClick={() => { if (motivoTipo) setDeleteWarning('excluir_api') }}
                    disabled={deleting || !motivoTipo}
                  >
                    Excluir Banco + Plataforma API
                    <div style={{ fontSize: 12, opacity: 0.7, marginTop: 2 }}>
                      Remove do RASTOR e da plataforma (TrackMax/Traccar)
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======== CONFIRMAR A CONSULTA EM LOTE ======== */}
      {/* Cada placa inedita gasta credito da wdapi2. Quem marcou cinquenta
          linhas precisa ver o numero antes, nao depois da fatura. */}
      {/* Atribuir plano em lote.
          `--acima` porque este overlay pode abrir com outro na tela, e entre
          overlays de mesmo z-index quem pinta por cima é quem vem depois no
          DOM — a armadilha documentada na v6.6.2. */}
      {planoLote && (
        <div className="ios-modal-overlay ios-modal-overlay--acima" onClick={() => setPlanoLote(null)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setPlanoLote(null)}>Cancelar</button>
              <div className="ios-modal-title">Atribuir plano</div>
              <div style={{ width: 70 }} />
            </div>
            <div className="ios-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: 14 }}>
                {marcadosVisiveis.length} veículo(s) marcado(s).
              </div>

              <div>
                <label className="ios-label">Plano</label>
                <select
                  className="ios-input"
                  value={planoLote.plan_id}
                  onChange={e => setPlanoLote({ ...planoLote, plan_id: e.target.value })}
                >
                  <option value="">Selecione...</option>
                  {plans.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.nome} — {fmtBRL(p.valor)}
                    </option>
                  ))}
                </select>
              </div>

              {/* O DINHEIRO, antes de aplicar. Atribuir plano é decidir o que o
                  cliente paga; fazer isso em 400 placas sem ver o total é a
                  definição de decidir no escuro. */}
              {planoLote.plan_id && (
                <div style={{
                  padding: '10px 14px', borderRadius: 10, fontSize: 14,
                  background: 'rgba(52,199,89,0.10)', color: 'var(--color-green, #34C759)', fontWeight: 600,
                }}>
                  {marcadosVisiveis.length} × {fmtBRL(planoDoLote?.valor)} ={' '}
                  {fmtBRL(marcadosVisiveis.length * Number(planoDoLote?.valor ?? 0))} por mês
                </div>
              )}

              <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={!!planoLote.substituir}
                  onChange={e => setPlanoLote({ ...planoLote, substituir: e.target.checked })}
                  style={{ marginTop: 3 }}
                />
                <span>
                  Trocar o plano de quem já tem.
                  <span style={{ display: 'block', color: 'var(--color-text-secondary)' }}>
                    Sem isto, placas que já têm plano são deixadas como estão — trocar
                    em massa reprecifica cliente que já está sendo faturado, e o erro
                    só aparece na fatura seguinte.
                  </span>
                </span>
              </label>

              {erroLote && (
                <div style={{ fontSize: 13, color: 'var(--color-red)' }}>{erroLote}</div>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', padding: 16 }}>
              <button
                className="ios-btn ios-btn-primary"
                disabled={!planoLote.plan_id || aplicandoPlano}
                onClick={aplicarPlanoEmLote}
              >
                {aplicandoPlano ? 'Atribuindo...' : 'Atribuir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {estadoDe && (
        <EstadoDoVeiculo veiculo={estadoDe} onFechar={() => setEstadoDe(null)} />
      )}

      {confirmando && (
        <div className="ios-modal-overlay" onClick={() => setConfirmando(false)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setConfirmando(false)}>Cancelar</button>
              <h2>Consultar placas</h2>
              <span />
            </div>
            <div className="ios-modal-body">
              <div style={{ fontSize: 15, lineHeight: 1.6, marginBottom: 16 }}>
                Serão consultadas <strong>{marcadosVisiveis.length} placa(s)</strong> no Detran.
              </div>
              <div style={{ padding: '10px 14px', marginBottom: 20, borderRadius: 8, fontSize: 13, background: 'rgba(255,149,0,0.08)', color: 'var(--color-orange)', lineHeight: 1.5 }}>
                Placa já consultada antes vem do cache, sem custo. As demais gastam
                crédito da API. Nada é gravado agora — você confere e decide o que salvar.
              </div>
              <button
                className="ios-btn ios-btn-primary"
                style={{ width: '100%', padding: '14px', fontSize: 15 }}
                onClick={consultarLote}
              >
                Consultar agora
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======== CONSULTA EM ANDAMENTO ======== */}
      {consulta && (
        <div className="ios-modal-overlay">
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 380 }}>
            <div className="ios-modal-body" style={{ textAlign: 'center', padding: '28px 20px' }}>
              <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>
                Consultando {consulta.feitos + 1} de {consulta.total}
              </div>
              <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 1, marginBottom: 16 }}>{consulta.placa}</div>
              <div style={{ height: 6, borderRadius: 3, background: 'rgba(120,120,128,0.16)', overflow: 'hidden', marginBottom: 20 }}>
                <div style={{
                  height: '100%', borderRadius: 3, background: 'var(--color-blue, #007AFF)',
                  width: `${Math.round((consulta.feitos / consulta.total) * 100)}%`, transition: 'width .2s',
                }} />
              </div>
              <button
                className="ios-btn ios-btn-secondary"
                style={{ width: '100%', padding: '12px', fontSize: 14 }}
                onClick={() => { pararConsulta.current = true }}
              >
                Parar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======== REVISÃO ANTES DE SALVAR ======== */}
      {resultados.length > 0 && !consulta && (
        <div className="ios-modal-overlay">
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 620 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={limparLote} disabled={salvandoLote}>Descartar</button>
              <h2>Conferir e salvar</h2>
              <button
                className="ios-btn ios-btn-plain"
                style={{ fontWeight: 600 }}
                onClick={salvarLote}
                disabled={salvandoLote || aplicaveis.length === 0}
              >
                {salvandoLote ? '...' : 'Salvar'}
              </button>
            </div>
            <div className="ios-modal-body">
              {erroLote && (
                <div style={{ padding: '10px 14px', marginBottom: 14, borderRadius: 8, fontSize: 13, background: 'rgba(255,59,48,0.08)', color: 'var(--color-red)' }}>
                  {erroLote}
                </div>
              )}

              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 14, lineHeight: 1.5 }}>
                Só aparecem os campos que estão <strong>vazios</strong> no cadastro — a consulta
                completa, nunca sobrescreve o que já foi preenchido.
                {' '}{aplicaveis.length} de {resultados.length} serão gravados.
              </div>

              {resultados.map((r) => {
                const campos = CAMPOS_DA_CONSULTA.filter(({ campo }) => r.preencher[campo])
                const nada = !r.erro && campos.length === 0
                return (
                  <div key={r.id} style={{
                    padding: '10px 12px', marginBottom: 8, borderRadius: 10,
                    border: '1px solid var(--color-separator, rgba(120,120,128,0.2))',
                    background: r.erro ? 'rgba(255,59,48,0.05)' : nada ? 'rgba(120,120,128,0.05)' : 'transparent',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <input
                        type="checkbox"
                        checked={!!r.aplicar}
                        onChange={() => alternarAplicar(r.id)}
                        disabled={salvandoLote || campos.length === 0}
                        style={{ width: 18, height: 18, cursor: campos.length ? 'pointer' : 'not-allowed' }}
                      />
                      <span style={{ fontWeight: 700, letterSpacing: 0.5 }}>{r.placa}</span>
                      {r.origem === 'cache' && (
                        <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>cache — sem custo</span>
                      )}
                      {r.erro && (
                        <span style={{ fontSize: 12, color: 'var(--color-red)', marginLeft: 'auto' }}>{r.erro}</span>
                      )}
                      {nada && (
                        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginLeft: 'auto' }}>
                          Cadastro já está completo
                        </span>
                      )}
                    </div>

                    {campos.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', marginTop: 8, paddingLeft: 28 }}>
                        {campos.map(({ campo, rotulo }) => (
                          <span key={campo} style={{ fontSize: 12.5 }}>
                            <span style={{ color: 'var(--color-text-secondary)' }}>{rotulo}: </span>
                            <strong style={{ textTransform: 'uppercase' }}>{r.preencher[campo]}</strong>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}

              <button
                className="ios-btn ios-btn-primary"
                style={{ width: '100%', padding: '14px', fontSize: 15, marginTop: 12 }}
                onClick={salvarLote}
                disabled={salvandoLote || aplicaveis.length === 0}
              >
                {salvandoLote ? 'Salvando...' : `Salvar ${aplicaveis.length} veículo(s)`}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast message={toastMsg} />

      {/* ======== TELA DE AVISO ANTES DE EXCLUIR ======== */}
      {deleteTarget && deleteWarning && (
        <div className="ios-modal-overlay" onClick={() => !deleting && setDeleteWarning(null)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setDeleteWarning(null)} disabled={deleting}>Voltar</button>
              <h2>ATENÇÃO</h2>
              <span />
            </div>
            <div className="ios-modal-body">
              <div style={{
                textAlign: 'center', padding: '20px 16px', marginBottom: 20,
                background: 'rgba(255,59,48,0.08)', borderRadius: 12, border: '2px solid rgba(255,59,48,0.3)',
              }}>
                <div style={{ fontSize: 40, marginBottom: 12 }}>&#9888;</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-red)', marginBottom: 8 }}>
                  EXCLUSÃO PERMANENTE
                </div>
                <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>
                  Veículo: {deleteTarget.placa}
                </div>
                <div style={{ fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                  {deleteWarning === 'excluir_api'
                    ? 'O veículo será excluído permanentemente do banco de dados E da plataforma de rastreamento (TrackMax/Traccar).'
                    : 'O veículo será excluído permanentemente do banco de dados.'
                  }
                </div>
                <div style={{
                  fontSize: 15, fontWeight: 700, color: 'var(--color-red)',
                  marginTop: 16, padding: '10px', background: 'rgba(255,59,48,0.06)', borderRadius: 8,
                }}>
                  OS DADOS NÃO PODERÃO SER RECUPERADOS!
                </div>
              </div>

              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  className="ios-btn ios-btn-secondary"
                  style={{ flex: 1, padding: '14px', fontSize: 15 }}
                  onClick={() => setDeleteWarning(null)}
                  disabled={deleting}
                >
                  Cancelar
                </button>
                <button
                  className="ios-btn ios-btn-destructive"
                  style={{ flex: 1, padding: '14px', fontSize: 15 }}
                  onClick={() => handleDeleteAction(deleteWarning)}
                  disabled={deleting}
                >
                  {deleting ? 'Excluindo...' : 'Sim, Excluir'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
