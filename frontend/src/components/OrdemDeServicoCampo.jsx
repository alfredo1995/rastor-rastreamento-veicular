/**
 * O painel de campo da ordem de serviço: check-list, fotos e assinatura.
 *
 * A API destas três coisas existia e nenhuma tela a alcançava — `addPhoto`
 * chegou a existir por meses recebendo um caminho de arquivo em texto, sem
 * nenhuma rota capaz de gravar um byte de imagem.
 *
 * ─── Por que a foto não é um <img src="/uploads/..."> ─────────────────
 *
 * Porque a foto da instalação mostra ONDE o rastreador foi escondido no
 * veículo. O nginx nega a pasta e o download passa pela API, que confere a
 * empresa dona da OS. Um `<img src>` não manda o cabeçalho de autenticação,
 * então a imagem é buscada como blob e exibida por object URL — que é revogado
 * ao fechar, senão cada abertura do painel vaza memória do navegador.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import api from '../services/api'

/** 0 não funciona · 1 funciona · 2 não se aplica. Espelha checklist.catalogo.ts. */
const ESTADOS = [
  { valor: 1, rotulo: 'OK', cor: '#34C759' },
  { valor: 0, rotulo: 'Falha', cor: '#FF3B30' },
  { valor: 2, rotulo: 'N/A', cor: '#8E8E93' },
]

export default function OrdemDeServicoCampo({ ordem, aoMudar, avisar }) {
  const id = ordem.id

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <Checklist id={id} aoMudar={aoMudar} avisar={avisar} />
      <Fotos id={id} aoMudar={aoMudar} avisar={avisar} />
      <Itens id={id} aoMudar={aoMudar} avisar={avisar} />
      <Assinatura ordem={ordem} aoMudar={aoMudar} avisar={avisar} />
    </div>
  )
}

// ============================================================
// ITENS E PEÇAS
// ============================================================

const dinheiro = (v) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`

/**
 * Peças e materiais gastos na ordem.
 *
 * `POST /service-orders/:id/items` existia desde o início e nenhuma tela a
 * alcançava — o custo real da instalação (chicote, fusível, sirene, hora
 * técnica) não tinha por onde ser lançado, e a OS só carregava o valor
 * cobrado. Sem os itens, "quanto essa instalação custou" não tem resposta.
 */
function Itens({ id, aoMudar, avisar }) {
  const [itens, setItens] = useState([])
  const [novo, setNovo] = useState({ descricao: '', quantidade: '1', valor: '' })
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async () => {
    try {
      const { data } = await api.get(`/service-orders/${id}`)
      setItens(data?.data?.items ?? [])
    } catch { /* o painel continua util sem a lista */ }
  }, [id])

  useEffect(() => { void carregar() }, [carregar])

  const total = itens.reduce((s, i) => s + Number(i.valor ?? 0) * Number(i.quantidade ?? 1), 0)

  async function adicionar(e) {
    e.preventDefault()
    if (!novo.descricao.trim()) { avisar('Descreva o item.'); return }
    setSalvando(true)
    try {
      await api.post(`/service-orders/${id}/items`, {
        descricao: novo.descricao.trim(),
        quantidade: Number(novo.quantidade) || 1,
        valor: novo.valor === '' ? 0 : Number(novo.valor),
      })
      setNovo({ descricao: '', quantidade: '1', valor: '' })
      await carregar()
      aoMudar?.()
    } catch (e2) {
      avisar(e2.response?.data?.message ?? 'Falha ao adicionar o item.')
    } finally { setSalvando(false) }
  }

  async function remover(item) {
    try {
      await api.delete(`/service-orders/${id}/items/${item.id}`)
      await carregar()
      aoMudar?.()
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Falha ao remover.')
    }
  }

  return (
    <Bloco titulo="Itens e peças" acao={
      <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
        {itens.length ? dinheiro(total) : '—'}
      </span>
    }>
      {itens.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
          Nada lançado. Sem os itens, o custo real da instalação não tem resposta.
        </p>
      )}

      {itens.map((i) => (
        <div key={i.id} style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          gap: 12, padding: '8px 0', borderBottom: '1px solid var(--color-separator)',
        }}>
          <span style={{ fontSize: 14, flex: 1 }}>
            {i.descricao}
            {Number(i.quantidade ?? 1) !== 1 && (
              <span style={{ color: 'var(--color-text-secondary)' }}> × {i.quantidade}</span>
            )}
          </span>
          <span style={{ fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>
            {dinheiro(Number(i.valor ?? 0) * Number(i.quantidade ?? 1))}
          </span>
          <button type="button" onClick={() => remover(i)}
            style={{ border: 'none', background: 'none', color: '#FF3B30', fontSize: 12, cursor: 'pointer' }}>
            Remover
          </button>
        </div>
      ))}

      <form onSubmit={adicionar} style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <input className="ios-input" style={{ flex: '2 1 180px' }} placeholder="Peça ou serviço"
          value={novo.descricao} onChange={(e) => setNovo({ ...novo, descricao: e.target.value })} />
        <input className="ios-input" style={{ flex: '0 1 80px' }} type="number" min="1" placeholder="Qtd"
          value={novo.quantidade} onChange={(e) => setNovo({ ...novo, quantidade: e.target.value })} />
        <input className="ios-input" style={{ flex: '0 1 110px' }} type="number" step="0.01" min="0" placeholder="Valor un."
          value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} />
        <button type="submit" className="ios-btn ios-btn-secondary" disabled={salvando}>
          {salvando ? '...' : 'Adicionar'}
        </button>
      </form>
    </Bloco>
  )
}

// ============================================================
// CHECK-LIST
// ============================================================

function Checklist({ id, aoMudar, avisar }) {
  const [forma, setForma] = useState('carro')
  const [itens, setItens] = useState([])
  const [respostas, setRespostas] = useState({})
  const [salvando, setSalvando] = useState(false)

  const carregar = useCallback(async (formaPedida) => {
    try {
      const { data } = await api.get(`/service-orders/${id}/checklist-modelo`, {
        params: formaPedida ? { forma: formaPedida } : undefined,
      })
      setForma(data.data.forma)
      setItens(data.data.itens)
      if (formaPedida) {
        // Trocar de modelo zera as respostas: as chaves de carro e de moto são
        // diferentes, e aproveitar as antigas guardaria resposta de item que o
        // novo modelo nem tem.
        setRespostas({})
        return
      }
      // Respostas já gravadas voltam para a tela — quem reabre a OS precisa ver
      // o que já foi respondido, não uma lista em branco.
      const detalhe = await api.get(`/service-orders/${id}`)
      const gravadas = {}
      for (const linha of detalhe.data?.data?.checklists ?? []) {
        if (linha.chave) gravadas[linha.chave] = linha.status
      }
      setRespostas(gravadas)
    } catch {
      avisar('Não foi possível carregar o checklist.')
    }
  }, [id, avisar])

  useEffect(() => { void carregar() }, [carregar])

  const respondidos = itens.filter((i) => respostas[i.chave] !== undefined).length

  async function salvar() {
    const lista = itens
      .filter((i) => respostas[i.chave] !== undefined)
      .map((i) => ({ chave: i.chave, status: respostas[i.chave] }))
    if (!lista.length) { avisar('Responda ao menos um item.'); return }
    setSalvando(true)
    try {
      await api.post(`/service-orders/${id}/checklist`, { forma, respostas: lista })
      avisar('Checklist salvo.')
      aoMudar?.()
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Falha ao salvar o checklist.')
    } finally { setSalvando(false) }
  }

  /** Responde todos de uma vez. O caso comum é um veículo sem nenhuma avaria. */
  function marcarTodos(valor) {
    const todos = {}
    for (const i of itens) todos[i.chave] = valor
    setRespostas(todos)
  }

  let grupoAnterior = null

  return (
    <Bloco titulo="Check-list da instalação" acao={
      <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
        {respondidos} de {itens.length}
      </span>
    }>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {['carro', 'moto'].map((f) => (
          <button key={f} type="button"
            className={`ios-btn ${forma === f ? 'ios-btn-primary' : 'ios-btn-secondary'}`}
            style={{ padding: '5px 14px', fontSize: 13 }}
            onClick={() => { if (f !== forma) void carregar(f) }}>
            {f === 'carro' ? 'Carro' : 'Moto'}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <button type="button" className="ios-btn ios-btn-secondary"
          style={{ padding: '5px 12px', fontSize: 13 }}
          onClick={() => marcarTodos(1)}>Tudo OK</button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {itens.map((item) => {
          const cabecalho = item.grupo !== grupoAnterior ? item.grupo : null
          grupoAnterior = item.grupo
          return (
            <div key={item.chave}>
              {cabecalho && (
                <div style={{
                  fontSize: 11, fontWeight: 700, letterSpacing: '.06em',
                  textTransform: 'uppercase', color: 'var(--color-text-secondary)',
                  marginTop: 14, marginBottom: 4,
                }}>{cabecalho}</div>
              )}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                gap: 12, padding: '7px 0',
                borderBottom: '1px solid var(--color-separator)',
              }}>
                <span style={{ fontSize: 14 }}>{item.rotulo}</span>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  {ESTADOS.map((e) => {
                    const ativo = respostas[item.chave] === e.valor
                    return (
                      <button key={e.valor} type="button"
                        onClick={() => setRespostas((p) => ({ ...p, [item.chave]: e.valor }))}
                        style={{
                          minWidth: 52, padding: '4px 8px', fontSize: 12, fontWeight: 600,
                          borderRadius: 8, cursor: 'pointer',
                          border: `1px solid ${ativo ? e.cor : 'var(--color-separator)'}`,
                          background: ativo ? e.cor : 'transparent',
                          color: ativo ? '#FFF' : 'var(--color-text-secondary)',
                        }}>{e.rotulo}</button>
                    )
                  })}
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <button type="button" className="ios-btn ios-btn-primary"
        style={{ marginTop: 14 }} disabled={salvando} onClick={salvar}>
        {salvando ? 'Salvando...' : 'Salvar checklist'}
      </button>
    </Bloco>
  )
}

// ============================================================
// FOTOS
// ============================================================

function Fotos({ id, aoMudar, avisar }) {
  const [fotos, setFotos] = useState([])
  const [enviando, setEnviando] = useState(false)
  const entrada = useRef(null)

  const carregar = useCallback(async () => {
    try {
      const { data } = await api.get(`/service-orders/${id}`)
      setFotos(data?.data?.photos ?? [])
    } catch { /* o painel continua util sem a lista */ }
  }, [id])

  useEffect(() => { void carregar() }, [carregar])

  async function enviar(arquivos) {
    if (!arquivos?.length) return
    setEnviando(true)
    try {
      // Uma por vez: a rota aceita um arquivo por chamada (`files: 1`), e mandar
      // tudo junto faria o servidor ler N imagens na memória para usar uma.
      for (const arquivo of arquivos) {
        const corpo = new FormData()
        corpo.append('file', arquivo)
        await api.post(`/service-orders/${id}/photos`, corpo, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
      }
      avisar(arquivos.length > 1 ? `${arquivos.length} fotos enviadas.` : 'Foto enviada.')
      await carregar()
      aoMudar?.()
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Falha ao enviar a foto.')
    } finally {
      setEnviando(false)
      if (entrada.current) entrada.current.value = ''
    }
  }

  async function remover(foto) {
    try {
      await api.delete(`/service-orders/${id}/photos/${foto.id}`)
      await carregar()
      aoMudar?.()
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Falha ao remover.')
    }
  }

  return (
    <Bloco titulo="Fotos da instalação" acao={
      <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{fotos.length}</span>
    }>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <label className="ios-btn ios-btn-secondary" style={{ cursor: 'pointer', margin: 0 }}>
          {enviando ? 'Enviando...' : 'Escolher arquivo'}
          <input ref={entrada} type="file" accept="image/png,image/jpeg,image/webp" multiple
            style={{ display: 'none' }} disabled={enviando}
            onChange={(e) => void enviar(Array.from(e.target.files ?? []))} />
        </label>
        {/*
          `capture` faz o celular abrir a câmera direto em vez da galeria. No
          computador o atributo é ignorado e o campo continua sendo um seletor
          de arquivo comum — por isso os dois botões convivem.
        */}
        <label className="ios-btn ios-btn-secondary" style={{ cursor: 'pointer', margin: 0 }}>
          Tirar foto
          <input type="file" accept="image/*" capture="environment"
            style={{ display: 'none' }} disabled={enviando}
            onChange={(e) => void enviar(Array.from(e.target.files ?? []))} />
        </label>
      </div>

      {fotos.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: 0 }}>
          Nenhuma foto. Em disputa com o cliente, a foto é a prova da instalação.
        </p>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {fotos.map((f) => (
          <Miniatura key={f.id} url={`/service-orders/${id}/photos/${f.id}`}
            descricao={f.descricao} onRemover={() => remover(f)} />
        ))}
      </div>
    </Bloco>
  )
}

/**
 * A imagem vem por `fetch` autenticado e vira object URL.
 *
 * Sem revogar no desmonte, cada abertura do painel deixa o blob preso na
 * memória do navegador até a aba fechar — e o técnico abre dezenas de OS por dia.
 */
function Miniatura({ url, descricao, onRemover }) {
  const [src, setSrc] = useState(null)
  const [erro, setErro] = useState(false)

  useEffect(() => {
    let objectUrl = null
    let cancelado = false
    api.get(url, { responseType: 'blob' })
      .then(({ data }) => {
        if (cancelado) return
        objectUrl = URL.createObjectURL(data)
        setSrc(objectUrl)
      })
      .catch(() => { if (!cancelado) setErro(true) })
    return () => {
      cancelado = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  return (
    <figure style={{ margin: 0, width: 120 }}>
      <div style={{
        width: 120, height: 120, borderRadius: 10, overflow: 'hidden',
        background: 'var(--color-surface-secondary)', display: 'flex',
        alignItems: 'center', justifyContent: 'center',
      }}>
        {src
          ? <img src={src} alt={descricao || 'Foto da instalação'}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
              {erro ? 'indisponível' : '...'}
            </span>}
      </div>
      <figcaption style={{ fontSize: 11, color: 'var(--color-text-secondary)', marginTop: 4 }}>
        {descricao || ' '}
      </figcaption>
      <button type="button" onClick={onRemover}
        style={{
          border: 'none', background: 'none', color: '#FF3B30',
          fontSize: 12, cursor: 'pointer', padding: 0,
        }}>Remover</button>
    </figure>
  )
}

// ============================================================
// ASSINATURA
// ============================================================

/**
 * Assinatura desenhada, e não digitada.
 *
 * O aplicativo do técnico pedia ao cliente DIGITAR o nome e guardava o texto na
 * coluna `assinatura`. Nome digitado por quem está segurando o celular do
 * técnico não prova nada.
 */
function Assinatura({ ordem, aoMudar, avisar }) {
  const canvas = useRef(null)
  const desenhando = useRef(false)
  const temTraco = useRef(false)
  const [nome, setNome] = useState(ordem.assinatura_nome ?? '')
  const [salvando, setSalvando] = useState(false)
  const [existente, setExistente] = useState(ordem.assinatura ?? null)

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    // O canvas é redimensionado para a densidade da tela: sem isso o traço sai
    // borrado no celular, que é onde a assinatura é colhida.
    const escala = window.devicePixelRatio || 1
    const largura = c.clientWidth
    c.width = largura * escala
    c.height = 160 * escala
    const ctx = c.getContext('2d')
    ctx.scale(escala, escala)
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#111'
  }, [])

  function ponto(evento) {
    const r = canvas.current.getBoundingClientRect()
    return { x: evento.clientX - r.left, y: evento.clientY - r.top }
  }

  function comecar(evento) {
    evento.preventDefault()
    canvas.current.setPointerCapture(evento.pointerId)
    const ctx = canvas.current.getContext('2d')
    const p = ponto(evento)
    ctx.beginPath()
    ctx.moveTo(p.x, p.y)
    desenhando.current = true
  }

  function mover(evento) {
    if (!desenhando.current) return
    evento.preventDefault()
    const ctx = canvas.current.getContext('2d')
    const p = ponto(evento)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    temTraco.current = true
  }

  function terminar() { desenhando.current = false }

  function limpar() {
    const c = canvas.current
    c.getContext('2d').clearRect(0, 0, c.width, c.height)
    temTraco.current = false
  }

  async function salvar() {
    if (!temTraco.current) { avisar('Peça ao cliente para assinar no quadro.'); return }
    setSalvando(true)
    try {
      // Fundo branco por baixo do traço: o canvas é transparente, e um PNG
      // transparente aberto num visualizador de fundo escuro fica ilegível —
      // justamente no dia em que a assinatura precisar ser mostrada.
      const c = canvas.current
      const plano = document.createElement('canvas')
      plano.width = c.width
      plano.height = c.height
      const ctx = plano.getContext('2d')
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, plano.width, plano.height)
      ctx.drawImage(c, 0, 0)

      const { data } = await api.post(`/service-orders/${ordem.id}/assinatura`, {
        imagem: plano.toDataURL('image/png'),
        nome: nome || undefined,
      })
      setExistente(data?.data?.assinatura ?? '1')
      avisar('Assinatura registrada.')
      aoMudar?.()
    } catch (e) {
      avisar(e.response?.data?.message ?? 'Falha ao registrar a assinatura.')
    } finally { setSalvando(false) }
  }

  return (
    <Bloco titulo="Assinatura do cliente" acao={
      existente
        ? <span className="ios-badge ios-badge-green">assinada</span>
        : <span className="ios-badge ios-badge-gray">pendente</span>
    }>
      <input className="ios-input" placeholder="Nome de quem assinou"
        value={nome} onChange={(e) => setNome(e.target.value)}
        style={{ marginBottom: 10 }} />

      <canvas ref={canvas}
        onPointerDown={comecar} onPointerMove={mover}
        onPointerUp={terminar} onPointerLeave={terminar}
        style={{
          width: '100%', height: 160, borderRadius: 10,
          border: '1px dashed var(--color-separator)', background: '#FFFFFF',
          touchAction: 'none', cursor: 'crosshair', display: 'block',
        }} />

      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button type="button" className="ios-btn ios-btn-primary"
          disabled={salvando} onClick={salvar}>
          {salvando ? 'Salvando...' : existente ? 'Substituir assinatura' : 'Salvar assinatura'}
        </button>
        <button type="button" className="ios-btn ios-btn-secondary" onClick={limpar}>
          Limpar
        </button>
      </div>
    </Bloco>
  )
}

// ============================================================

function Bloco({ titulo, acao, children }) {
  return (
    <section className="ios-card" style={{ padding: 16 }}>
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        gap: 12, marginBottom: 12,
      }}>
        <h3 style={{
          margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '.06em',
          textTransform: 'uppercase', color: 'var(--color-text-secondary)',
        }}>{titulo}</h3>
        {acao}
      </header>
      {children}
    </section>
  )
}
