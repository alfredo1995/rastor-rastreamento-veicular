/**
 * Confere no gateway o status das cobrancas em aberto.
 *
 * ─── Por que existe ───────────────────────────────────────────────────
 *
 * O webhook e o caminho rapido, e ele SE PERDE: a entrega falha, o endpoint
 * estava fora do ar durante um deploy, o token foi trocado e ninguem avisou o
 * gateway, a empresa esqueceu de cadastrar a URL. Em qualquer desses casos o
 * cliente pagou e a fatura continua "pendente" — e a regua de cobranca segue
 * perseguindo quem ja pagou, que e a pior reclamacao que uma empresa recebe.
 *
 * Este worker e a rede de seguranca. Ele nao substitui o webhook: roda uma vez
 * por dia, enquanto o webhook chega em segundos.
 *
 * ─── O que ele NAO faz ────────────────────────────────────────────────
 *
 * Nao registra pagamento. Quem grava `payments` e o webhook, com a chave unica
 * (provider, provider_id) que impede duplicata. Se este worker tambem gravasse,
 * o mesmo dinheiro entraria duas vezes quando o webhook chegasse atrasado.
 *
 * Aqui so o STATUS da fatura muda — o suficiente para a regua parar de cobrar
 * e para a tela dizer a verdade.
 */

import { prisma } from '../config/database.js'
import { logger } from '../utils/logger.js'
import { gatewayDaEmpresa } from '../services/billing/registro.js'
import type { GatewayDeCobranca } from '../services/billing/porta.js'

/**
 * Status que ainda podem mudar.
 *
 * `pago` e `cancelado` sao finais: reconsultar uma fatura paga gastaria
 * chamada de API todo dia, para sempre, sem chance de mudar nada.
 */
const STATUS_EM_ABERTO = ['pendente', 'atrasado']

/**
 * Teto de faturas por empresa numa rodada.
 *
 * Sem teto, uma empresa com dez mil faturas em aberto faria dez mil chamadas
 * ao gateway numa rodada — e o gateway limitaria a taxa, derrubando a
 * conferencia das OUTRAS empresas junto. As mais antigas entram primeiro:
 * sao as que a regua ja esta perseguindo.
 */
const TETO_POR_EMPRESA = 200

export interface ResultadoDaConferencia {
  tenant_id: number
  conferidas: number
  mudaram: number
  erros: number
}

export async function conferirCobrancasDoTenant(tenantId: bigint): Promise<ResultadoDaConferencia> {
  const base = { tenant_id: Number(tenantId), conferidas: 0, mudaram: 0, erros: 0 }

  const tenant = await prisma.tenants.findUnique({
    where: { id: tenantId },
    select: { integ_billing_tipo: true },
  })
  const r = await gatewayDaEmpresa(tenantId, tenant?.integ_billing_tipo ?? null)

  // Empresa sem gateway nao tem o que conferir. Nao e erro, e ausencia — e
  // registrar como erro encheria o log de ruido todo dia.
  if (!r.gateway || !r.registro?.capacidades.consulta) return base

  const faturas = await prisma.invoices.findMany({
    where: {
      tenant_id: tenantId,
      status: { in: STATUS_EM_ABERTO },
      provider_id: { not: null },
    },
    orderBy: { vencimento: 'asc' },
    take: TETO_POR_EMPRESA,
    select: { id: true, provider_id: true, status: true },
  })

  for (const fatura of faturas) {
    // Sequencial de proposito: cada volta e uma chamada HTTP ao gateway. Em
    // paralelo, duzentas de uma vez batem no limite de taxa dele — e a punicao
    // costuma ser bloqueio temporario da conta inteira, nao da chamada.
    // eslint-disable-next-line no-await-in-loop
    const passo = await conferirUma(r.gateway, fatura)
    base.conferidas++
    if (passo === 'mudou') base.mudaram++
    if (passo === 'erro') base.erros++
  }

  return base
}

async function conferirUma(
  gateway: GatewayDeCobranca,
  fatura: { id: bigint; provider_id: string | null; status: string }
): Promise<'igual' | 'mudou' | 'erro'> {
  if (!fatura.provider_id) return 'igual'

  const r = await gateway.consultarCobranca(fatura.provider_id)
  if (!r.ok) return 'erro'
  if (r.dados.status === fatura.status) return 'igual'

  await prisma.invoices.update({
    where: { id: fatura.id },
    data: {
      status: r.dados.status,
      // Data de pagamento so entra quando a cobranca virou paga E a fatura
      // ainda nao tinha uma: sobrescrever apagaria a data que o webhook (ou a
      // baixa manual) ja gravou com precisao maior.
      ...(r.dados.status === 'pago' ? { data_pagamento: new Date() } : {}),
      updated_at: new Date(),
    },
  })

  // `warn`, e nao `info`: cada linha destas e um webhook que NAO chegou. Uma
  // por semana e normal; dez por dia significa que o webhook da empresa esta
  // quebrado, e o log e onde isso aparece.
  logger.warn(
    {
      evento: 'cobranca_divergente', invoice_id: Number(fatura.id),
      charge_id: fatura.provider_id, de: fatura.status, para: r.dados.status,
    },
    'status corrigido por conferencia — o webhook nao trouxe esta mudanca'
  )
  return 'mudou'
}

/**
 * Confere as cobrancas de todas as empresas que tem gateway escolhido.
 *
 * So elas: percorrer quem nunca configurou gateway seria varredura sem
 * resposta possivel.
 */
export async function conferirCobrancasDeTodosOsTenants(): Promise<ResultadoDaConferencia[]> {
  const empresas = await prisma.tenants.findMany({
    where: { status: 'ativo', integ_billing_tipo: { not: null } },
    select: { id: true },
  })

  const resultados: ResultadoDaConferencia[] = []
  for (const e of empresas) {
    try {
      // eslint-disable-next-line no-await-in-loop
      resultados.push(await conferirCobrancasDoTenant(e.id))
    } catch (erro) {
      // Uma empresa com credencial vencida nao pode impedir a conferencia das
      // outras — que e exatamente o que um `Promise.all` faria.
      logger.error(
        { evento: 'conferencia_falhou', tenant_id: Number(e.id), erro: (erro as Error).message },
        'conferencia de cobrancas falhou para esta empresa'
      )
      resultados.push({ tenant_id: Number(e.id), conferidas: 0, mudaram: 0, erros: 1 })
    }
  }
  return resultados
}

/** Resumo para o registro de execucoes do agendador. */
export function somarConferencia(rs: ResultadoDaConferencia[]) {
  return {
    empresas: rs.length,
    conferidas: rs.reduce((a, r) => a + r.conferidas, 0),
    mudaram: rs.reduce((a, r) => a + r.mudaram, 0),
    erros: rs.reduce((a, r) => a + r.erros, 0),
  }
}
