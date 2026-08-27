/**
 * O plano de UMA placa — a primeira etapa do fluxo, que nunca existiu.
 *
 * ─── O que estava faltando ────────────────────────────────────────────
 *
 * A etapa 1 do fluxo operacional e "cliente e venda: entrada do cliente e
 * ESCOLHA DO PLANO". Cadastrar cliente sempre funcionou. Escolher o plano,
 * nao: `plan_vehicle` existe desde a v6.2, tinha ZERO linhas em producao, e a
 * unica linha de codigo que a citava era uma consulta do painel — nenhuma
 * escrevia nela. Havia nove planos cadastrados e nenhuma forma de atribuir um.
 *
 * Na pratica o preco morava em `clients.valor_mensal`: um numero por CLIENTE,
 * digitado a mao, sem relacao com quantas placas estao no ar nem com qual
 * plano cada uma tem. Foi assim que cinco clientes ficaram marcados como
 * anuais por engano — valor identico de ~R$ 280 para frotas de 1 a 12
 * veiculos, que e a cara de campo preenchido por padrao, e nao de preco
 * negociado.
 *
 * ─── Por que na tela do VEICULO, e nao numa tela nova ─────────────────
 *
 * O plano e por placa. Quem vai atribui-lo esta olhando a placa: acabou de
 * cadastrar o veiculo, ou esta conferindo a frota do cliente. Uma tela
 * separada de "planos por veiculo" obrigaria a procurar a mesma placa de novo,
 * noutro lugar — e o campo ficaria em branco, como `plan_vehicle` ficou.
 *
 * ─── Por que exige cliente ────────────────────────────────────────────
 *
 * `plan_vehicle.client_id` e NOT NULL, e nao por acidente: um plano e um preco
 * acordado com ALGUEM. Placa sem dono nao tem com quem acordar preco, e
 * gravar o vinculo com um cliente adivinhado poria dinheiro no nome errado.
 */

import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'

export interface PlanoDaPlaca {
  plan_id: number
  plano_nome: string
  plano_valor: number
  vendedor_id: number | null
}

export async function planoDaPlaca(
  tenantId: number, vehicleId: number
): Promise<PlanoDaPlaca | null> {
  const linhas = await prisma.$queryRaw<Array<{
    plan_id: bigint; plano_nome: string; plano_valor: unknown; vendedor_id: bigint | null
  }>>`
    SELECT pv.plan_id, pv.vendedor_id, p.nome AS plano_nome, p.valor AS plano_valor
      FROM plan_vehicle pv
      JOIN plans p ON p.id = pv.plan_id
     WHERE pv.tenant_id = ${BigInt(tenantId)} AND pv.vehicle_id = ${BigInt(vehicleId)}
     LIMIT 1
  `
  const l = linhas[0]
  if (!l) return null
  return {
    plan_id: Number(l.plan_id),
    plano_nome: l.plano_nome,
    plano_valor: Number(l.plano_valor ?? 0),
    vendedor_id: l.vendedor_id === null ? null : Number(l.vendedor_id),
  }
}

export interface DefinirPlano {
  tenantId: number
  vehicleId: number
  /** `null` remove o plano da placa. */
  planId: number | null
  vendedorId?: number | null
}

/**
 * Atribui (ou remove) o plano de uma placa.
 *
 * Idempotente: chamar duas vezes com o mesmo plano deixa uma linha so — o
 * indice unico `uq_plan_vehicle_placa` garante isso no banco, e aqui a
 * atualizacao em vez de insercao garante que o `created_at` original (quando a
 * venda aconteceu) nao seja reescrito a cada edicao do cadastro do veiculo.
 */
export async function definirPlanoDaPlaca(input: DefinirPlano): Promise<void> {
  const tid = BigInt(input.tenantId)
  const vid = BigInt(input.vehicleId)

  const existente = await prisma.plan_vehicle.findFirst({
    where: { tenant_id: tid, vehicle_id: vid },
    select: { id: true },
  })

  if (input.planId === null) {
    if (existente) await prisma.plan_vehicle.delete({ where: { id: existente.id } })
    return
  }

  const { clientId } = await conferir(tid, vid, BigInt(input.planId))

  const vendedor = input.vendedorId == null ? null : BigInt(input.vendedorId)
  if (existente) {
    await prisma.plan_vehicle.update({
      where: { id: existente.id },
      data: {
        plan_id: BigInt(input.planId), client_id: clientId,
        vendedor_id: vendedor, updated_at: new Date(),
      },
    })
    return
  }

  await prisma.plan_vehicle.create({
    data: {
      tenant_id: tid, vehicle_id: vid, plan_id: BigInt(input.planId),
      client_id: clientId, vendedor_id: vendedor,
      created_at: new Date(), updated_at: new Date(),
    },
  })
}

/**
 * Confere que a placa e o plano sao MESMO desta empresa, e devolve o dono.
 *
 * Os dois ids chegam no corpo da requisicao. Sem esta checagem, uma empresa
 * poria plano proprio na placa de outra: `plan_vehicle` seria gravada com o
 * `tenant_id` de quem chamou e o `vehicle_id` da vitima, e a fatura da vitima
 * passaria a somar um preco que ela nunca acordou. E o mesmo cuidado que
 * `vehicle-assembly` ja tomava — ver `exigirDoTenant` la.
 */
async function conferir(tid: bigint, vid: bigint, planId: bigint): Promise<{ clientId: bigint }> {
  const [veiculo, plano] = await Promise.all([
    prisma.vehicles.findFirst({ where: { id: vid, tenant_id: tid }, select: { client_id: true } }),
    prisma.plans.findFirst({ where: { id: planId, tenant_id: tid }, select: { id: true } }),
  ])

  if (!veiculo) throw errors.notFound('Veiculo nao encontrado.')
  if (!plano) throw errors.notFound('Plano nao encontrado.')
  if (!veiculo.client_id) {
    throw errors.unprocessable(
      'Vincule o veiculo a um cliente antes de escolher o plano. ' +
      'O plano e o preco acordado com alguem, e a fatura sai desse acordo.'
    )
  }
  return { clientId: veiculo.client_id }
}
