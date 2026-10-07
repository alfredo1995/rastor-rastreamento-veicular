import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { errors } from '../../core/response.js'
import { statusCounts } from '../../core/status-counts.js'
import { exigirUsuarioDoTenant } from '../../core/vinculos.js'
import { contem } from '../../core/busca.js'

const FILLABLE = ['nome', 'telefone', 'cidade', 'valor_instalacao', 'codigo', 'user_id'] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

function pick<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) if (f in input) out[f] = input[f]
  return out
}

export interface ListParams {
  tenantId: number
  page: number
  per_page: number
  search?: string
  status?: string
}

export async function list(p: ListParams) {
  const where: Prisma.installersWhereInput = { tenant_id: BigInt(p.tenantId) }
  if (p.search) {
    where.OR = [
      { nome: contem(p.search) },
      { telefone: contem(p.search) },
      { cidade: contem(p.search) },
    ]
  }
  if (p.status) where.status = p.status

  const [total, items, counts] = await Promise.all([
    prisma.installers.count({ where }),
    prisma.installers.findMany({
      where, orderBy: { nome: 'asc' },
      skip: (p.page - 1) * p.per_page, take: p.per_page,
    }),
    statusCounts(prisma, 'installers', p.tenantId, ['ativo', 'inativo']),
  ])
  return { items: items.map(comAcesso), total, counts }
}

/**
 * Este tecnico consegue abrir a ordem no celular?
 *
 * O cadastro de instalador e o LOGIN sao duas coisas, ligadas por `user_id`.
 * Sem esse vinculo, a ordem atribuida a ele nao aparece para pessoa nenhuma:
 * a lista do tecnico esconde (o escopo esta certo) e a conferencia de
 * transmissao responde 404. Nada da erro, e a instalacao simplesmente nao
 * acontece.
 *
 * Medido em 29/09/2026, rodando o roteiro operacional: 8 cadastros assim em
 * producao, e a empresa que de fato opera com os TRES sem acesso.
 *
 * Sai como TEXTO, e nao como o `user_id` cru, porque quem le a lista precisa
 * da resposta e nao do numero — e porque a tela e um `CrudPage`, que imprime a
 * coluna como ela vem. O campo "Usuario do app" saiu das telas em 26/09/2026
 * de proposito (o vinculo nasce ao criar a conta em Usuarios, veja
 * `users/cadastro-de-campo.ts`); isto aqui nao o traz de volta — so mostra o
 * ESTADO, para quem esta sem acesso aparecer antes de receber uma ordem.
 */
function comAcesso<T extends { user_id: bigint | null }>(i: T): T & { acesso_app: string } {
  return { ...i, acesso_app: i.user_id ? 'Com login' : 'Sem login' }
}

export async function findOrFail(id: number, tenantId: number) {
  const i = await prisma.installers.findFirst({ where: { id: BigInt(id), tenant_id: BigInt(tenantId) } })
  if (!i) throw errors.notFound('Instalador não encontrado.')
  return i
}

export async function show(id: number, tenantId: number) {
  const installer = await findOrFail(id, tenantId)
  let user = null
  if (installer.user_id) {
    // findFirst com tenant, e nao findUnique: o vinculo pode ter sido gravado
    // antes da validacao existir, e a tela nao deve exibir usuario de outra
    // empresa por causa de dado antigo.
    user = await prisma.users.findFirst({
      where: { id: installer.user_id, tenant_id: BigInt(tenantId) },
      select: { id: true, nome: true, email: true },
    })
  }
  return { ...installer, user }
}

/**
 * UM LOGIN, UM CADASTRO.
 *
 * ─── O defeito que isto fecha, medido em 07/10/2026 ───────────────────
 *
 * Semeando a agenda da empresa de teste, um mesmo login ficou sendo o acesso
 * de DOIS cadastros de instalador: o antigo ("TECNICO T ESTE 2", com 33 ordens)
 * e um recem-criado ("Tecnico Teste 2", com zero). Nao houve erro em lugar
 * nenhum — as duas gravacoes eram validas, cada uma por si.
 *
 * O prejuizo aparece depois, e e grande: `escopoDoTecnico` resolve "qual
 * cadastro e meu?" com um `findFirst` SEM ordenacao. Com dois, o banco escolhe,
 * e as ordens do outro cadastro passam a responder 404 para o proprio tecnico —
 * ele abre o celular e as 33 visitas dele nao existem. Foi exatamente o que
 * aconteceu: a conversa da ordem recusou o recado do tecnico na ordem DELE.
 *
 * Mesma familia do `ordem_sem_dono_no_celular` do vigia: as duas metades
 * certas, e o trabalho parado. Ali falta vinculo; aqui ha vinculo demais.
 *
 * Por que 422 e nao "desliga o outro": qual dos dois cadastros fica com o
 * historico (ordens concluidas, fechamento, comissao do ponto) e decisao de
 * quem manda na empresa — nao conserto automatico. A mensagem diz QUAL cadastro
 * esta no caminho, com o id, para a escolha ser possivel.
 */
async function exigirLoginDeUmCadastroSo(
  userId: unknown,
  tenantId: number,
  exceto?: number
): Promise<void> {
  if (userId == null) return
  const id = Number(userId)
  if (!Number.isInteger(id) || id <= 0) return
  const outro = await prisma.installers.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      user_id: BigInt(id),
      ...(exceto ? { id: { not: BigInt(exceto) } } : {}),
    },
    orderBy: { id: 'asc' },
    select: { id: true, nome: true },
  })
  if (!outro) return
  throw errors.unprocessable(
    `Este login já é o acesso do instalador "${outro.nome}" (cadastro #${Number(outro.id)}). ` +
    'Um login pertence a um cadastro só: com dois, o técnico deixa de ver no celular as ordens ' +
    'de um deles. Desvincule o outro cadastro antes, ou dê um login próprio a este.'
  )
}

export async function create(input: Record<string, unknown>, tenantId: number) {
  const data = pick(input, FILLABLE)
  // O `user_id` vem do corpo: sem esta checagem, apontar para um usuario de
  // outra empresa fazia a listagem devolver o nome e o e-mail dele pelo JOIN.
  await exigirUsuarioDoTenant(data.user_id as number | undefined, tenantId)
  await exigirLoginDeUmCadastroSo(data.user_id, tenantId)
  if (data.user_id && typeof data.user_id === 'number') data.user_id = BigInt(data.user_id)
  return prisma.installers.create({
    data: {
      tenant_id: BigInt(tenantId), status: 'ativo',
      ...data, nome: data.nome as string,
      created_at: new Date(), updated_at: new Date(),
    } as Prisma.installersUncheckedCreateInput,
  })
}

export async function update(id: number, tenantId: number, input: Record<string, unknown>) {
  await findOrFail(id, tenantId)
  const data = pick(input, UPDATABLE)
  await exigirUsuarioDoTenant(data.user_id as number | undefined, tenantId)
  // `exceto: id` porque regravar o MESMO vinculo no proprio cadastro nao e
  // conflito — sem isso, salvar o instalador sem mexer no login daria 422.
  await exigirLoginDeUmCadastroSo(data.user_id, tenantId, id)
  if (data.user_id && typeof data.user_id === 'number') data.user_id = BigInt(data.user_id)
  return prisma.installers.update({
    where: { id: BigInt(id) },
    data: { ...data, updated_at: new Date() } as Prisma.installersUncheckedUpdateInput,
  })
}

export async function softDelete(id: number, tenantId: number) {
  await findOrFail(id, tenantId)
  await prisma.installers.update({
    where: { id: BigInt(id) },
    data: { status: 'inativo', updated_at: new Date() },
  })
}
