import { Router } from 'express'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'
import * as svc from './chips.service.js'
import * as vinculo from './chips.vinculo.js'

export const chipsRouter = Router()
chipsRouter.use('/chips', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

const FILLABLE = ['iccid', 'numero', 'linha', 'operadora', 'multioperadora', 'fornecedor', 'valor', 'pacote_dados', 'apn'] as const
const UPDATABLE = [...FILLABLE, 'status'] as const

// `operadora` e `fornecedor` chegam como CHAVE DE GRUPO (ver chips.service),
// nao como o texto que aparece na tela: e a chave que junta TRACK MAX e
// TRACKMAX no mesmo filtro.
const filtrosSchema = z.object({
  search: z.string().optional(),
  status: z.string().optional(),
  operadora: z.string().optional(),
  fornecedor: z.string().optional(),
  pacote_dados: z.string().optional(),
})

const listSchema = paginationSchema.merge(filtrosSchema)

/**
 * Linha e ICCID: so digito, com teto de tamanho.
 *
 * A linha segue o padrao internacional sem separador — 5511999998877 — porque
 * e assim que ela e usada para discar e para casar com a plataforma. A mascara
 * antiga da tela gravava "(11) 98755-2412", que nao serve para nenhum dos dois
 * e ainda faz o mesmo numero parecer dois quando escrito de formas diferentes.
 *
 * Os tetos sao MAXIMO, nao tamanho exato: o parque tem 6 linhas mais curtas
 * (identificadores de rastreador que entraram nesse campo pela plataforma) e
 * rejeita-las impediria de editar qualquer outro dado desses chips.
 */
const SO_DIGITOS = /^[0-9]+$/
const MAX_ICCID = 20
const MAX_LINHA = 13

/**
 * As mensagens vao escritas porque a padrao do zod chega ate a tela: sem elas,
 * quem cadastra le "String must contain at most 13 character(s)".
 */
const iccidValido = z
  .string()
  .min(1, 'ICCID e obrigatorio.')
  .max(MAX_ICCID, `ICCID deve ter no maximo ${MAX_ICCID} digitos.`)
  .regex(SO_DIGITOS, 'ICCID deve conter apenas numeros.')

const linhaValida = z
  .string()
  .max(MAX_LINHA, `Linha deve ter no maximo ${MAX_LINHA} digitos.`)
  .regex(SO_DIGITOS, 'Linha deve conter apenas numeros, no padrao 5511999998877.')

const createSchema = z.object({
  iccid: iccidValido,
  numero: z.string().max(20).optional().nullable(),
  linha: linhaValida.optional().nullable(),
  operadora: z.string().max(50).optional().nullable(),
  multioperadora: z.union([z.boolean(), z.string(), z.number()]).optional().nullable(),
  fornecedor: z.string().max(100).optional().nullable(),
  valor: z.coerce.number().nonnegative().optional().nullable(),
  pacote_dados: z.string().max(50).optional().nullable(),
  apn: z.string().max(100).optional().nullable(),
})
/**
 * Na EDICAO o formato nao entra no schema — e conferido so no que MUDOU.
 *
 * Motivo, encontrado testando em producao e nao na revisao: 7 chips antigos
 * guardam valor que a regra nova recusa (5 com identificador TrackMax
 * hexadecimal no lugar do ICCID, 1 com a linha ainda mascarada, 1 com ICCID de
 * 21 digitos). Com o formato no schema, abrir um desses para trocar a
 * OPERADORA e salvar era recusado por causa de um campo que a pessoa nem
 * tocou. A regra passou a impedir o trabalho em vez de melhorar o dado.
 *
 * Sanitizar o valor antigo ao carregar seria pior: `F4786E0F5641` sem as
 * letras vira um numero que nao identifica nada, e o estrago ficaria gravado.
 *
 * Entao: valor novo obedece a regra, valor intocado passa. O passivo se limpa
 * quando alguem corrigir de proposito, com o dado certo na mao.
 */
const updateSchema = createSchema
  .partial()
  .extend({
    status: z.string().optional(),
    iccid: z.string().min(1).max(30).optional(),
    linha: z.string().max(20).optional().nullable(),
  })

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant não definido.')
  return req.auth.tenantId
}

function toBool01(v: unknown): number {
  if (v == null || v === '' || v === '0' || v === 'nao' || v === false) return 0
  return 1
}

function pick<K extends string>(input: Record<string, unknown>, fields: readonly K[]): Record<K, unknown> {
  const out = {} as Record<K, unknown>
  for (const f of fields) if (f in input) out[f] = input[f]
  return out
}

chipsRouter.get('/chips', async (req, res, next) => {
  try {
    const params = listSchema.parse(req.query)
    const r = await svc.list({ tenantId: tid(req), ...params })
    paginated(res, r.items, r.total, params.page, params.per_page, { counts: r.counts })
  } catch (e) { next(e) }
})

/**
 * Opcoes dos seletores de operadora, fornecedor e status, com a contagem de
 * cada uma dentro do recorte atual. Separado da listagem porque a tela so
 * precisa refaze-lo quando um filtro muda, nao a cada troca de pagina.
 */
chipsRouter.get('/chips/facets', async (req, res, next) => {
  try {
    const params = filtrosSchema.parse(req.query)
    success(res, await svc.facets({ tenantId: tid(req), ...params }))
  } catch (e) { next(e) }
})

/**
 * Os dois lados disponiveis para parear: chip sem rastreador e rastreador sem
 * chip.
 */
chipsRouter.get('/chips/para-vincular', async (req, res, next) => {
  try {
    success(res, await vinculo.paraVincular(tid(req)))
  } catch (e) { next(e) }
})

const paresSchema = z.object({
  pares: z.array(z.object({
    chip_id: z.coerce.number().int().positive(),
    device_id: z.coerce.number().int().positive(),
  })).min(1).max(500),
})

/**
 * Vincula chips a rastreadores em lote.
 *
 * Tudo ou nada: um lote gravado pela metade deixaria quem esta na bancada sem
 * saber quais dos vinte passaram.
 */
chipsRouter.post('/chips/vinculos', async (req, res, next) => {
  try {
    const { pares } = paresSchema.parse(req.body ?? {})
    const r = await vinculo.vincular(tid(req), pares)
    success(res, r, `${r.vinculados} chip(s) vinculado(s).`, 201)
  } catch (e) { next(e) }
})

chipsRouter.delete('/chips/:id/vinculo', async (req, res, next) => {
  try {
    const r = await vinculo.desvincular(tid(req), Number(req.params.id))
    success(res, r, 'Chip desvinculado do rastreador.')
  } catch (e) { next(e) }
})

/**
 * Recusa ICCID ou linha que ja existam na empresa.
 *
 * Validacao no SERVIDOR, e nao so na tela: a tela pode ser contornada, e um
 * dia outro cliente da API vai gravar por aqui.
 *
 * O QUE ISTO NAO COBRE, e e bom estar escrito: a sincronizacao grava chip
 * direto pelo Prisma (`sync.routes.ts`), sem passar por esta rota. Ela tem a
 * propria protecao — procura por ICCID e COMPLETA o chip existente em vez de
 * criar outro — mas nao olha a linha. Tambem nao ha indice unico no banco;
 * colocar um exigiria antes conferir o passivo das outras empresas, o que nao
 * foi feito. Esta checagem cobre o caminho por onde uma pessoa cadastra.
 *
 * `ignorarId` existe para a EDICAO: sem ele, salvar um chip sem mexer no ICCID
 * acusaria conflito com ele mesmo.
 */
async function recusarSeJaExiste(
  tenantId: number,
  campos: { iccid?: unknown; linha?: unknown },
  ignorarId?: bigint
) {
  const checagens: Array<{ campo: 'iccid' | 'linha'; valor: string; rotulo: string }> = []
  if (typeof campos.iccid === 'string' && campos.iccid !== '') {
    checagens.push({ campo: 'iccid', valor: campos.iccid, rotulo: 'ICCID' })
  }
  if (typeof campos.linha === 'string' && campos.linha !== '') {
    checagens.push({ campo: 'linha', valor: campos.linha, rotulo: 'Numero' })
  }

  for (const c of checagens) {
    const existente = await prisma.chips.findFirst({
      where: {
        tenant_id: BigInt(tenantId),
        [c.campo]: c.valor,
        ...(ignorarId ? { id: { not: ignorarId } } : {}),
      },
      select: { id: true },
    })
    if (existente) {
      // 409 e nao 422: o dado enviado esta bem formado, o problema e que ele
      // ja esta em uso. A mensagem diz o valor de volta para quem digitou
      // conferir se errou um digito.
      throw errors.conflict(`Esse ${c.rotulo} já existe: ${c.valor}.`)
    }
  }
}

chipsRouter.post('/chips', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const input = createSchema.parse(req.body)
    await recusarSeJaExiste(tenantId, input)
    const data = pick(input as Record<string, unknown>, FILLABLE)
    if ('multioperadora' in data) data.multioperadora = toBool01(data.multioperadora)

    const item = await prisma.chips.create({
      data: {
        tenant_id: BigInt(tenantId),
        status: 'disponivel',
        ...data,
        iccid: data.iccid as string,
        created_at: new Date(),
      } as Prisma.chipsUncheckedCreateInput,
    })
    success(res, item, 'Chip cadastrado.', 201)
  } catch (e) { next(e) }
})

chipsRouter.get('/chips/:id', async (req, res, next) => {
  try {
    // `svc.show` traz a cadeia chip -> rastreador -> veiculo -> cliente, que e
    // o que a ficha de leitura pergunta. Antes esta rota devolvia a linha crua
    // da tabela — menos do que a propria listagem, que ja junta o IMEI.
    const item = await svc.show(Number(req.params.id), tid(req))
    if (!item) throw errors.notFound('Chip não encontrado.')
    success(res, item)
  } catch (e) { next(e) }
})

chipsRouter.put('/chips/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.chips.findFirst({
      where: { id, tenant_id: BigInt(tenantId) },
      select: { id: true, iccid: true, linha: true },
    })
    if (!exists) throw errors.notFound('Chip não encontrado.')

    const input = updateSchema.parse(req.body ?? {})

    // Formato so no que MUDOU (ver o comentario de `updateSchema`): senao um
    // chip antigo com valor fora do padrao fica impossivel de editar.
    if (input.iccid !== undefined && input.iccid !== exists.iccid) iccidValido.parse(input.iccid)
    if (input.linha !== undefined && input.linha !== null && input.linha !== exists.linha) {
      linhaValida.parse(input.linha)
    }

    await recusarSeJaExiste(tenantId, input, id)
    const data = pick(input as Record<string, unknown>, UPDATABLE)
    if ('multioperadora' in data) data.multioperadora = toBool01(data.multioperadora)
    const item = await prisma.chips.update({
      where: { id },
      data: { ...data, updated_at: new Date() } as Prisma.chipsUncheckedUpdateInput,
    })
    success(res, item, 'Chip atualizado.')
  } catch (e) { next(e) }
})

chipsRouter.delete('/chips/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.chips.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Chip não encontrado.')

    await prisma.chips.update({
      where: { id },
      data: { status: 'cancelado', updated_at: new Date() },
    })
    success(res, null, 'Chip cancelado.')
  } catch (e) { next(e) }
})
