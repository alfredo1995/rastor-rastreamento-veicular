import { prisma } from '../config/database.js'
import { errors } from './response.js'

/**
 * Chave estrangeira que veio do CORPO da requisicao pertence a esta empresa?
 *
 * ─── Por que isto existe ──────────────────────────────────────────────
 * O escopo de tenant deste sistema e manual: nao ha `$extends` nem `$use` no
 * Prisma, entao cada consulta precisa lembrar do `tenant_id`. A revisao de
 * 19/08/2026 mostrou que a lembranca falha sempre no mesmo lugar — o id que
 * chega no corpo, e nao na URL.
 *
 * O padrao do defeito era este: a rota confere que o REGISTRO e do tenant
 * (`findOrFail(id, tenantId)`), grava o `user_id` / `client_id` /
 * `operadora_id` que veio no corpo sem conferir nada, e a listagem depois faz
 * `LEFT JOIN users u ON u.id = t.user_id` e devolve o nome resolvido. Ou seja:
 * gravar o id de um usuario de outra empresa e ler a listagem virava um
 * oraculo de nome e e-mail, enumeravel id por id.
 *
 * Foi assim em `sellers`, `installers`, `support-tickets`, `notifications`,
 * `apns`, `pacotes-mb` e no vinculo de chip em `devices` — sete lugares
 * repetindo a mesma omissao. Por isso a checagem virou funcao: sete copias
 * divergem na primeira mudanca, e a que ficar para tras vira o proximo
 * vazamento.
 *
 * ─── A mensagem ──────────────────────────────────────────────────────
 * Sempre "nao encontrado", igual a de id inexistente. Quem sonda ids nao deve
 * conseguir distinguir "existe, mas e de outra empresa" de "nao existe" — a
 * diferenca ja seria informacao.
 */

async function exigir(
  existe: boolean,
  rotulo: string
): Promise<void> {
  if (!existe) throw errors.notFound(`${rotulo} nao encontrado.`)
}

/** Usuario do proprio tenant. `null`/`undefined` passa: o campo e opcional. */
export async function exigirUsuarioDoTenant(
  userId: number | bigint | null | undefined,
  tenantId: number | bigint
): Promise<void> {
  if (userId === null || userId === undefined) return
  const achou = await prisma.users.findFirst({
    where: { id: BigInt(userId), tenant_id: BigInt(tenantId) },
    select: { id: true },
  })
  await exigir(!!achou, 'Usuario')
}

/** Cliente do proprio tenant. */
export async function exigirClienteDoTenant(
  clientId: number | bigint | null | undefined,
  tenantId: number | bigint
): Promise<void> {
  if (clientId === null || clientId === undefined) return
  const achou = await prisma.clients.findFirst({
    where: { id: BigInt(clientId), tenant_id: BigInt(tenantId) },
    select: { id: true },
  })
  await exigir(!!achou, 'Cliente')
}

/**
 * Operadora do proprio tenant.
 *
 * Diferente do catalogo de modelos de rastreador, `operadoras.tenant_id` NAO e
 * opcional: nao existe operadora compartilhada entre empresas. A checagem e
 * igualdade simples.
 */
export async function exigirOperadoraDoTenant(
  operadoraId: number | bigint | null | undefined,
  tenantId: number | bigint
): Promise<void> {
  if (operadoraId === null || operadoraId === undefined) return
  const achou = await prisma.operadoras.findFirst({
    where: { id: BigInt(operadoraId), tenant_id: BigInt(tenantId) },
    select: { id: true },
  })
  await exigir(!!achou, 'Operadora')
}

/** Chip do proprio tenant. */
export async function exigirChipDoTenant(
  chipId: number | bigint | null | undefined,
  tenantId: number | bigint
): Promise<void> {
  if (chipId === null || chipId === undefined) return
  const achou = await prisma.chips.findFirst({
    where: { id: BigInt(chipId), tenant_id: BigInt(tenantId) },
    select: { id: true },
  })
  await exigir(!!achou, 'Chip')
}
