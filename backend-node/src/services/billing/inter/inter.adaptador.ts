/**
 * Banco Inter falando a lingua do RASTOR.
 *
 * ─── ATENCAO: escrito contra a documentacao, ainda NAO exercitado ─────
 *
 * Nao havia conta PJ no Inter quando este arquivo foi escrito (23/08/2026).
 * Os testes o exercitam sobre cliente FALSO e provam a TRADUCAO; nao provam os
 * nomes de campo. `registro.ts` o marca `exercitado: false`.
 *
 * ─── O que o Inter faz diferente ──────────────────────────────────────
 *
 * - **`seuNumero` e a chave de reconciliacao.** E o nosso identificador dentro
 *   do Inter, e cabe 15 caracteres. E onde a `referenciaExterna` da porta mora.
 * - **Reais decimais**, como o Mercado Pago — e nao centavos, como Cora e Efi.
 * - **Endereco do pagador e obrigatorio**, inteiro.
 * - **Cancelar chama-se "baixar"**, e exige um MOTIVO. Sem ele o Inter recusa.
 * - **Sem carne e sem assinatura** nesta API. Cartao e produto separado.
 */

import {
  type AssinaturaNoGateway, type Capacidades, type CobrancaNoGateway, type ConsultaNecessaria,
  type EventoDeCobranca, type GatewayDeCobranca, type LeituraDeWebhook,
  type Pagador, type PedidoDeAssinatura, type PedidoDeCobranca, type Resultado,
  type StatusDeCobranca, naoSuportado,
} from '../porta.js'
import { InterCliente, type ConfigInter } from './inter-cliente.js'
import { carregarConfigInter } from './inter-config.js'

const CAPACIDADES: Capacidades = {
  boleto: true, pix: true,
  cartao: false, assinatura: false, carne: false,
  cancelamento: true, consulta: true, webhook: true,
}

/**
 * Status do Inter -> status do RASTOR.
 *
 * `EXPIRADO` e `CANCELADO` sao coisas diferentes para o Inter e a mesma para
 * o RASTOR: nos dois casos a cobranca morreu sem ter sido paga. `EM_PROCESSAMENTO`
 * e o estado logo apos a emissao, antes de o boleto existir no banco — e
 * pendente, e nao erro.
 */
const STATUS_PARA_RASTOR: Record<string, StatusDeCobranca> = {
  EM_PROCESSAMENTO: 'pendente',
  A_RECEBER: 'pendente',
  EMITIDO: 'pendente',
  ATRASADO: 'atrasado',
  VENCIDO: 'atrasado',
  RECEBIDO: 'pago',
  PAGO: 'pago',
  MARCADO_RECEBIDO: 'pago',
  CANCELADO: 'cancelado',
  EXPIRADO: 'cancelado',
}

const so = (v: string | null | undefined): string => (v ?? '').replace(/\D/g, '')

/** O Inter espera AAAA-MM-DD. */
const dia = (d: Date): string => d.toISOString().slice(0, 10)

/**
 * `seuNumero` cabe 15 caracteres.
 *
 * Referencia maior e recusada pelo Inter — e cortar no fim (e nao no comeco)
 * preserva o prefixo, que e o que identifica a origem. Uma referencia cortada
 * ainda reconcilia; uma recusada nem chega a existir.
 */
function seuNumero(referencia: string): string {
  return referencia.slice(0, 15)
}

function corpoDoPagador(pagador: Pagador): Record<string, unknown> {
  const doc = so(pagador.documento)
  return {
    cpfCnpj: doc,
    tipoPessoa: doc.length === 14 ? 'JURIDICA' : 'FISICA',
    nome: pagador.nome.slice(0, 100),
    endereco: (pagador.endereco ?? '').slice(0, 100),
    numero: pagador.numero ?? undefined,
    bairro: pagador.bairro ?? undefined,
    cidade: (pagador.cidade ?? '').slice(0, 60),
    uf: pagador.uf ?? '',
    cep: so(pagador.cep),
    email: pagador.email ?? undefined,
    ddd: so(pagador.telefone).slice(0, 2) || undefined,
    telefone: so(pagador.telefone).slice(2) || undefined,
  }
}

/**
 * O Inter exige endereco completo. Recusar aqui, dizendo o que falta, evita um
 * 400 com mensagem generica que ninguem consegue agir sobre.
 */
function faltaNoPagador(pagador: Pagador): string | null {
  if (!so(pagador.documento)) return 'CPF/CNPJ'
  if (!pagador.nome?.trim()) return 'nome'
  if (!pagador.endereco) return 'endereço'
  if (!pagador.cidade) return 'cidade'
  if (!pagador.uf) return 'UF'
  if (so(pagador.cep).length !== 8) return 'CEP'
  return null
}

interface CobrancaInter {
  codigoSolicitacao?: string
  seuNumero?: string
  situacao?: string
  valorNominal?: number
  dataVencimento?: string
  cobranca?: { codigoSolicitacao?: string; situacao?: string; valorNominal?: number; dataVencimento?: string; seuNumero?: string }
  boleto?: { linhaDigitavel?: string; codigoBarras?: string; nossoNumero?: string }
  pix?: { pixCopiaECola?: string; txid?: string }
}

class AdaptadorInter implements GatewayDeCobranca {
  readonly chave = 'inter'
  readonly nome = 'Banco Inter'
  readonly capacidades = CAPACIDADES

  constructor(private readonly api: InterCliente) {}

  // ── Pagador ─────────────────────────────────────────────────

  /**
   * Autentica contra o gateway, sem criar nada. Ver `testarConexao` na porta.
   */
  async testarConexao(): Promise<Resultado<{ ambiente: string; detalhe?: string }>> {
    const r = await this.api.testarConexao()
    if (!r.ok) return { ok: false, erro: r.erro ?? 'credencial recusada' }
    return { ok: true, dados: { ambiente: r.ambiente } }
  }

  /** O Inter tambem nao tem cadastro de cliente: o pagador vai em cada cobranca. */
  async garantirPagador(pagador: Pagador): Promise<Resultado<string>> {
    const falta = faltaNoPagador(pagador)
    if (falta) return { ok: false, erro: `Banco Inter exige ${falta} do pagador.` }
    return { ok: true, dados: so(pagador.documento) }
  }

  // ── Cobranca ────────────────────────────────────────────────

  async criarCobranca(pedido: PedidoDeCobranca, _pagadorId: string): Promise<Resultado<CobrancaNoGateway>> {
    const impedimento = impedimentoParaEmitir(pedido)
    if (impedimento) return impedimento

    const corpo = {
      seuNumero: seuNumero(pedido.referenciaExterna),
      // Reais decimais, como o Mercado Pago — e NAO centavos, como Cora e Efi.
      valorNominal: Number(pedido.valor.toFixed(2)),
      dataVencimento: dia(pedido.vencimento),
      // Dias apos o vencimento em que o boleto ainda pode ser pago. Zero faria
      // o boleto morrer no dia seguinte ao vencimento, e cliente que paga com
      // um dia de atraso e a regra, nao a excecao.
      numDiasAgenda: 30,
      pagador: corpoDoPagador(pedido.pagador),
      mensagem: { linha1: pedido.descricao.slice(0, 78) },
    }

    const r = await this.api.chamar<CobrancaInter>('POST', '/cobranca/v3/cobrancas', corpo)
    if (!r.success || !r.data?.codigoSolicitacao) {
      return { ok: false, erro: r.error ?? 'Falha ao emitir cobrança no Banco Inter.' }
    }

    // A emissao devolve SO o `codigoSolicitacao`: linha digitavel e Pix vem na
    // consulta, porque o registro do boleto e assincrono. Consultar aqui evita
    // devolver uma cobranca sem nada que o cliente possa pagar.
    const detalhe = await this.consultarCobranca(String(r.data.codigoSolicitacao))
    if (detalhe.ok) return detalhe

    return {
      ok: true,
      dados: {
        id: String(r.data.codigoSolicitacao),
        status: 'pendente',
        meio: pedido.meio === 'indefinido' ? 'boleto' : pedido.meio,
        valor: pedido.valor,
        vencimento: dia(pedido.vencimento),
        // Cobranca recem-criada nao esta paga.
        pagoEm: null,
        linkPagamento: null, linkBoleto: null, linhaDigitavel: null, pix: null,
      },
    }
  }

  async consultarCobranca(chargeId: string): Promise<Resultado<CobrancaNoGateway>> {
    const r = await this.api.chamar<CobrancaInter>(
      'GET',
      `/cobranca/v3/cobrancas/${encodeURIComponent(chargeId)}`
    )
    if (!r.success || !r.data) {
      return { ok: false, erro: r.error ?? 'Cobrança não encontrada no Banco Inter.' }
    }
    return { ok: true, dados: montarCobranca(r.data, chargeId) }
  }

  /**
   * "Cancelar" no Inter chama-se BAIXAR, e exige um motivo.
   *
   * `ACERTOS` e o motivo generico para baixa administrativa. Sem o campo, o
   * Inter recusa a requisicao — e o erro fala de campo obrigatorio, nao de
   * cancelamento.
   */
  async cancelarCobranca(chargeId: string): Promise<Resultado<void>> {
    const r = await this.api.chamar(
      'POST',
      `/cobranca/v3/cobrancas/${encodeURIComponent(chargeId)}/cancelar`,
      { motivoCancelamento: 'ACERTOS' }
    )
    if (!r.success) return { ok: false, erro: r.error ?? 'Falha ao cancelar cobrança no Banco Inter.' }
    return { ok: true, dados: undefined }
  }

  // ── Assinatura ──────────────────────────────────────────────

  async criarAssinatura(_p: PedidoDeAssinatura, _id: string): Promise<Resultado<AssinaturaNoGateway>> {
    return naoSuportado('Banco Inter', 'assinatura recorrente gerida pelo gateway')
  }

  async cancelarAssinatura(_id: string): Promise<Resultado<void>> {
    return naoSuportado('Banco Inter', 'assinatura recorrente gerida pelo gateway')
  }

  // ── Webhook ─────────────────────────────────────────────────

  /**
   * O Inter manda o evento com situacao e valor, mas o identificador que ele
   * cita e o `codigoSolicitacao` — o mesmo que a emissao devolveu. Nao ha
   * segunda chamada necessaria no caso comum.
   *
   * Quando falta a situacao (ha eventos de aviso sem ela), devolve
   * `ConsultaNecessaria` em vez de adivinhar: dizer "pago" por omissao
   * marcaria como paga uma cobranca que so mudou de mensagem.
   */
  interpretarWebhook(payload: Record<string, unknown>): LeituraDeWebhook {
    const cobranca = (payload.cobranca ?? payload) as Record<string, unknown>
    const id = cobranca.codigoSolicitacao ?? payload.codigoSolicitacao
    if (!id) return null

    const situacao = String(cobranca.situacao ?? payload.situacao ?? '')
    const status = STATUS_PARA_RASTOR[situacao]
    if (!status) return { referencia: String(id), eventoOriginal: `inter.${situacao || 'sem_situacao'}` }

    return {
      chargeId: String(id),
      status,
      valorPago: valorRecebido(status, cobranca),
      pagoEm: dataDoRecebimento(cobranca),
      eventoOriginal: `inter.${situacao}`,
    }
  }

  /** Consulta quando o evento nao trouxe situacao reconhecivel. */
  async resolverWebhook(pendencia: ConsultaNecessaria): Promise<EventoDeCobranca | null> {
    const r = await this.consultarCobranca(pendencia.referencia)
    if (!r.ok) return null
    return {
      chargeId: r.dados.id,
      status: r.dados.status,
      valorPago: r.dados.status === 'pago' ? r.dados.valor : null,
      pagoEm: null,
      eventoOriginal: pendencia.eventoOriginal,
    }
  }
}

/**
 * O que o Inter recusa ANTES de tentar emitir.
 *
 * Reunido num lugar so para que a razao de cada recusa seja legivel: carne e
 * cartao nao existem nesta API, e endereco incompleto volta como 400
 * generico que ninguem consegue agir sobre.
 */
function impedimentoParaEmitir(pedido: PedidoDeCobranca): Resultado<CobrancaNoGateway> | null {
  if (pedido.parcelas && pedido.parcelas > 1) {
    return naoSuportado('Banco Inter', 'carnê (a API de cobrança não parcela)')
  }
  if (pedido.meio === 'cartao') return naoSuportado('Banco Inter', 'cobrança por cartão')

  const falta = faltaNoPagador(pedido.pagador)
  if (falta) return { ok: false, erro: `Banco Inter exige ${falta} do pagador.` }
  return null
}

/** A cobranca vem aninhada na consulta e no primeiro nivel na emissao. */
function nucleoDaCobranca(r: CobrancaInter): NonNullable<CobrancaInter['cobranca']> {
  return r.cobranca ?? r
}
/** Quanto entrou. `null` fora de `pago`: zero diria que pagou nada. */
function valorRecebido(status: StatusDeCobranca, cobranca: Record<string, unknown>): number | null {
  if (status !== 'pago') return null
  const valor = cobranca.valorTotalRecebido ?? cobranca.valorNominal
  return valor == null ? null : Number(valor)
}

/** Quando o Inter registrou o recebimento. */
function dataDoRecebimento(cobranca: Record<string, unknown>): Date | null {
  const quando = cobranca.dataHoraSituacao ?? cobranca.dataSituacao
  if (typeof quando !== 'string' || !quando) return null
  return quando.length === 10 ? new Date(`${quando}T12:00:00Z`) : new Date(quando)
}

/**
 * A consulta do Inter devolve a cobranca ANINHADA em `cobranca`, com `boleto`
 * e `pix` ao lado. A emissao devolve tudo no primeiro nivel. Aceitar os dois
 * formatos evita um adaptador que so funciona num dos caminhos.
 */
function montarCobranca(r: CobrancaInter, idPedido: string): CobrancaNoGateway {
  const c = nucleoDaCobranca(r)
  const copiaECola = r.pix?.pixCopiaECola

  return {
    id: String(c.codigoSolicitacao ?? idPedido),
    status: STATUS_PARA_RASTOR[c.situacao ?? ''] ?? 'pendente',
    meio: 'boleto',
    valor: Number(c.valorNominal ?? 0),
    vencimento: c.dataVencimento ?? null,
    // `null` de proposito: este adaptador esta `exercitado: false` no registro
    // — nunca falou com a API real, e inventar o nome do campo de data a
    // partir da documentacao produziria uma data errada, que e pior que data
    // nenhuma. Quem exercitar preenche aqui.
    pagoEm: null,
    // O Inter nao hospeda pagina de pagamento: o que ha e o PDF, buscado por
    // outro endpoint. Nulo aqui e honesto — inventar um link daria 404.
    linkPagamento: null,
    linkBoleto: null,
    linhaDigitavel: r.boleto?.linhaDigitavel ?? null,
    pix: copiaECola ? { copiaECola, qrcodeBase64: null, expiraEm: null } : null,
  }
}

/** Monta o adaptador com a credencial DA EMPRESA. `null` quando nao configurou. */
export async function criarAdaptadorInter(tenantId: bigint): Promise<GatewayDeCobranca | null> {
  const cfg = await carregarConfigInter(tenantId)
  if (!cfg) return null
  return new AdaptadorInter(new InterCliente(cfg))
}

/** Exportado para teste: permite montar o adaptador sobre um cliente falso. */
export function adaptadorInterCom(api: InterCliente): GatewayDeCobranca {
  return new AdaptadorInter(api)
}

export { type ConfigInter }
