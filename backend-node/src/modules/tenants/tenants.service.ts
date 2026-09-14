import { createHash, randomBytes } from 'node:crypto'
import { motivoDeSenhaFraca } from '../../core/senha.js'
import bcrypt from 'bcrypt'
import type { Prisma } from '@prisma/client'
import type { z } from 'zod'
import { createSchema } from './tenants.schema.js'
import { prisma } from '../../config/database.js'
import { maybeEncrypt, maybeDecrypt } from '../../core/crypto.js'
import { env } from '../../config/env.js'
import { errors } from '../../core/response.js'
import { contem, igual } from '../../core/busca.js'

/**
 * Campos sensiveis cifrados antes de gravar (paridade com PHP).
 */
const ENCRYPTED_FIELDS = [
  'api_email', 'api_senha', 'api_token',
  'integ_whatsapp_token',
  'integ_billing_token',
  'integ_smtp_senha',
  'integ_sms_token',
] as const

function encryptSensitive<T extends Record<string, unknown>>(data: T): T {
  const out: Record<string, unknown> = { ...data }
  for (const f of ENCRYPTED_FIELDS) {
    const v = out[f]
    if (typeof v === 'string' && v !== '') {
      out[f] = maybeEncrypt(v, env.APP_KEY)
    }
  }
  return out as T
}

export interface ListTenantsParams {
  page: number
  per_page: number
  search?: string
  status?: string
}

export async function list(params: ListTenantsParams) {
  const where: Prisma.tenantsWhereInput = {}
  if (params.search) {
    where.OR = [
      { empresa_nome: contem(params.search) },
      { cnpj: contem(params.search) },
      { email: contem(params.search) },
    ]
  }
  if (params.status) {
    where.status = params.status as 'ativo' | 'suspenso' | 'cancelado' | 'inativo'
  }

  const [total, items] = await prisma.$transaction([
    prisma.tenants.count({ where }),
    prisma.tenants.findMany({
      where,
      orderBy: { empresa_nome: 'asc' },
      skip: (params.page - 1) * params.per_page,
      take: params.per_page,
      include: {
        platform_plan: {
          select: { id: true, nome: true, plataforma: true, max_veiculos: true, valor: true },
        },
      },
    }),
  ])

  // Counts por tenant: para listagem de poucos tenants (super_admin),
  // counts paralelos sao mais simples e claros que groupBy.
  const enriched = await Promise.all(
    items.map(async (t) => {
      const [users_count, clients_count, vehicles_count] = await prisma.$transaction([
        prisma.users.count({ where: { tenant_id: t.id, status: 'ativo' } }),
        prisma.clients.count({ where: { tenant_id: t.id } }),
        prisma.vehicles.count({ where: { tenant_id: t.id } }),
      ])
      return prepararParaEdicao({
        ...t,
        plano_nome: t.platform_plan?.nome ?? null,
        plataforma: t.platform_plan?.plataforma ?? null,
        max_veiculos: t.platform_plan?.max_veiculos ?? null,
        plano_valor: t.platform_plan?.valor ?? null,
        users_count,
        clients_count,
        vehicles_count,
      })
    })
  )

  return { items: enriched, total }
}

export async function findById(id: number) {
  const tenant = await prisma.tenants.findUnique({ where: { id: BigInt(id) } })
  if (!tenant) throw errors.notFound('Empresa nao encontrada.')
  return tenant
}

/**
 * Campos que NUNCA voltam para o navegador em texto claro. No lugar do valor
 * vai um booleano dizendo se existe algo gravado.
 */
const SEGREDOS = [
  'api_senha', 'api_token',
  'integ_whatsapp_token', 'integ_billing_token', 'integ_smtp_senha', 'integ_sms_token',
] as const

/** Identificadores que o operador PRECISA ver e editar — decifrados na leitura. */
const IDENTIFICADORES = ['api_email', 'integ_smtp_usuario'] as const

/**
 * Prepara a empresa para a tela de edicao.
 *
 * Antes disto a leitura devolvia os campos como estao no banco, ou seja com o
 * prefixo `ENC:` e o texto cifrado. Dois estragos:
 *
 *   1. O campo Email aparecia preenchido com "ENC:mSlwgAEplSRY..." — o operador
 *      nao via a credencial e nao tinha como corrigi-la.
 *   2. O botao "Testar Conexao" mandava esse texto cifrado como email e senha
 *      para a plataforma, que respondia com erro de permissao. O sintoma
 *      ("Falhou - Perfil sem permissao") acusava a conta, quando o problema era
 *      a credencial nunca ter sido decifrada.
 *
 * Identificador (email/usuario) volta decifrado, porque e o que se confere na
 * tela. Senha e token NAO voltam nunca: a tela mostra se existe algo gravado e
 * so envia valor novo quando alguem digita um. Mandar segredo para o navegador
 * para depois ele devolver igual e risco sem beneficio.
 */
export function prepararParaEdicao<T extends Record<string, unknown>>(tenant: T): T {
  const saida: Record<string, unknown> = { ...tenant }

  for (const campo of IDENTIFICADORES) {
    const v = saida[campo]
    if (typeof v === 'string' && v) saida[campo] = maybeDecrypt(v, env.APP_KEY)
  }

  for (const campo of SEGREDOS) {
    const v = saida[campo]
    saida[`${campo}_definido`] = typeof v === 'string' && v.length > 0
    saida[campo] = ''
  }

  return saida as T
}

/**
 * Remove da resposta o material de autenticacao do portal.
 *
 * O hash nao permite autenticar — a API compara o SHA-256 do token recebido,
 * e achar a preimagem de um token aleatorio de 32 bytes nao e viavel. Mas nao
 * ha motivo para publicar artefato de seguranca: se um dia o token for gerado
 * mais curto, o hash exposto vira material para quebra offline. O texto puro
 * ja nao fica guardado (ver generatePortalToken); a coluna so aparece aqui
 * por vir do `findUnique` sem `select`.
 */
function semSegredosDoPortal<T extends Record<string, unknown>>(tenant: T) {
  const { portal_api_token, portal_api_token_hash, ...resto } = tenant
  void portal_api_token
  void portal_api_token_hash
  return resto
}

export async function show(id: number) {
  const completo = await findById(id)
  const tenant = semSegredosDoPortal(completo)
  const [usersCount, clientsCount, vehiclesCount, users] = await prisma.$transaction([
    prisma.users.count({ where: { tenant_id: BigInt(id), status: 'ativo' } }),
    prisma.clients.count({ where: { tenant_id: BigInt(id) } }),
    prisma.vehicles.count({ where: { tenant_id: BigInt(id) } }),
    prisma.users.findMany({
      where: { tenant_id: BigInt(id) },
      orderBy: { nome: 'asc' },
      select: { id: true, nome: true, email: true, perfil: true, status: true, last_login: true },
    }),
  ])
  return prepararParaEdicao({
    ...tenant,
    users_count: usersCount,
    clients_count: clientsCount,
    vehicles_count: vehiclesCount,
    users,
  })
}

/**
 * Sai do `createSchema`, e nao de uma lista escrita a mao: a interface anterior
 * era a copia do meio, e foi por ela que `site` e `dns_rastor` se perderam
 * mesmo depois de entrarem no schema.
 */
export type CreateTenantInput = z.infer<typeof createSchema>

/**
 * As razoes para NAO criar a empresa, reunidas.
 *
 * Ficam separadas do ato de criar pelo mesmo motivo da comissao de ativacao
 * (v6.8.26): intercaladas com a criacao, a ultima recusa acabava a trinta
 * linhas da primeira, e a funcao estourava o teto de complexidade.
 */
async function recusarSeJaExiste(input: CreateTenantInput) {
  const exists = await prisma.tenants.findUnique({ where: { cnpj: input.cnpj } })
  if (exists) throw errors.unprocessable('CNPJ ja cadastrado.', { cnpj: ['Este CNPJ ja esta em uso.'] })

  const emailEmUso = await prisma.users.findFirst({
    where: { email: igual(input.admin_email) },
    select: { id: true },
  })
  if (emailEmUso) {
    throw errors.unprocessable('E-mail do admin ja esta em uso.', {
      admin_email: [
        // O endereco vai ECOADO de proposito. O formulario tem DOIS campos de
        // e-mail, e em 03/09/2026 a mensagem sem o valor levou a conferir o
        // e-mail errado duas vezes seguidas. Dizer qual endereco foi recusado
        // acaba com a duvida — e e o que a propria pessoa acabou de digitar.
        `Ja existe um usuario com o e-mail ${input.admin_email}. ` +
        'O e-mail do admin e unico em TODO o sistema, e nao so nesta empresa: ' +
        'escolha outro endereco.',
      ],
    })
  }
}

export async function create(input: CreateTenantInput) {
  await recusarSeJaExiste(input)

  const tenantData = encryptSensitive({
    empresa_nome: input.empresa_nome,
    nome_fantasia: input.nome_fantasia ?? null,
    cnpj: input.cnpj,
    email: input.email,
    telefone: input.telefone ?? null,
    endereco: input.endereco ?? null,
    numero: input.numero ?? null,
    complemento: input.complemento ?? null,
    bairro: input.bairro ?? null,
    cep: input.cep ?? null,
    cidade: input.cidade ?? null,
    estado: input.estado ?? null,
    site: input.site ?? null,
    dns_rastor: input.dns_rastor ?? null,
    plano: input.plano ?? 'basico',
    platform_plan_id: input.platform_plan_id ? BigInt(input.platform_plan_id) : null,
    status: 'ativo' as const,
    modo_operacao: input.modo_operacao ?? 'manual',
    api_plataforma: input.api_plataforma ?? null,
    api_url: input.api_url ?? null,
    api_porta: input.api_porta ?? null,
    api_email: input.api_email ?? null,
    api_senha: input.api_senha ?? null,
    api_token: input.api_token ?? null,
    api_verify_tls: input.api_verify_tls ?? 1,
    created_at: new Date(),
    updated_at: new Date(),
  })

  // Fora da transacao, de proposito: recusar aqui e barato e nao deixa a
  // empresa meio criada. O resto da politica de senha ja rodou no schema da
  // rota; o que so pode ser conferido com o corpo inteiro e a senha conter o
  // proprio nome ou e-mail do admin.
  recusarSenhaDoAdmin(input)

  return prisma.$transaction(async (tx) => {
    const tenant = await tx.tenants.create({ data: tenantData })

    const senhaHash = await bcrypt.hash(input.admin_senha, 12)
    const admin = await tx.users.create({
      data: {
        tenant_id: tenant.id,
        nome: input.admin_nome,
        email: input.admin_email,
        senha: senhaHash,
        perfil: 'admin',
        status: 'ativo',
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    return { ...tenant, admin }
  })
}

/**
 * O que a EDICAO aceita.
 *
 * Exportada para `tenants.campos.test.ts`: campo que a edicao grava e a criacao
 * nao aceita e um campo que a pessoa preenche no cadastro e perde sem aviso.
 * Aconteceu duas vezes — `bairro`/`cep`, e depois `site`/`dns_rastor`.
 */
export const UPDATABLE_FIELDS = [
  'empresa_nome', 'nome_fantasia', 'cnpj', 'email', 'telefone', 'endereco',
  'numero', 'complemento',
  'bairro', 'cidade', 'estado', 'cep', 'logo', 'plano', 'site', 'dns_rastor',
  'platform_plan_id', 'status', 'modo_operacao',
  'api_plataforma', 'api_url', 'api_porta', 'api_email', 'api_senha', 'api_token',
  'api_verify_tls',
  'integ_whatsapp_url', 'integ_whatsapp_token', 'integ_whatsapp_session',
  'integ_billing_tipo', 'integ_billing_url', 'integ_billing_token',
  'integ_smtp_host', 'integ_smtp_porta', 'integ_smtp_usuario', 'integ_smtp_senha',
  'integ_smtp_criptografia', 'integ_smtp_remetente',
  'integ_sms_provedor', 'integ_sms_url', 'integ_sms_token', 'integ_sms_remetente',
] as const

export async function update(id: number, input: Record<string, unknown>) {
  await findById(id)

  const data: Record<string, unknown> = {}
  for (const f of UPDATABLE_FIELDS) {
    if (!(f in input)) continue

    // Segredo em branco significa "nao mexi neste campo", nunca "apague".
    // A tela nao recebe mais senha e token (prepararParaEdicao), entao ela
    // devolve string vazia neles ao salvar qualquer outra coisa — sem esta
    // guarda, editar o telefone da empresa apagaria a credencial da
    // plataforma e a proxima sincronizacao falharia sem explicacao.
    if ((SEGREDOS as readonly string[]).includes(f) && (input[f] === '' || input[f] === null)) continue

    data[f] = input[f]
  }
  if (typeof data.platform_plan_id === 'number') {
    data.platform_plan_id = BigInt(data.platform_plan_id)
  } else if (data.platform_plan_id == null) {
    delete data.platform_plan_id
  }

  const encrypted = encryptSensitive(data)
  encrypted.updated_at = new Date()

  return prisma.tenants.update({ where: { id: BigInt(id) }, data: encrypted })
}

export async function softDelete(id: number) {
  await findById(id)
  return prisma.tenants.update({
    where: { id: BigInt(id) },
    data: { status: 'inativo', updated_at: new Date() },
  })
}

export async function generatePortalToken(id: number) {
  await findById(id)
  const token = randomBytes(32).toString('hex')
  const hash = createHash('sha256').update(token).digest('hex')

  const tenant = await prisma.tenants.update({
    where: { id: BigInt(id) },
    data: { portal_api_token: null, portal_api_token_hash: hash, updated_at: new Date() },
  })

  return {
    portal_api_token: token,
    aviso: 'Este token nao sera mostrado novamente. Guarde agora.',
    tenant,
  }
}

export async function stats() {
  const [tenants_ativos, tenants_inativos, total_usuarios, total_clientes, total_veiculos, total_planos] =
    await prisma.$transaction([
      prisma.tenants.count({ where: { status: 'ativo' } }),
      prisma.tenants.count({ where: { status: 'inativo' } }),
      prisma.users.count({ where: { status: 'ativo' } }),
      prisma.clients.count(),
      prisma.vehicles.count(),
      prisma.platform_plans.count({ where: { status: 'ativo' } }),
    ])
  return { tenants_ativos, tenants_inativos, total_usuarios, total_clientes, total_veiculos, total_planos }
}

/**
 * Recusa senha de admin que contenha o proprio nome ou e-mail dele.
 *
 * Funcao propria, e nao um `if` dentro de `create`: o resto da politica ja
 * rodou no schema da rota, e o que so pode ser conferido com o corpo inteiro
 * e a relacao entre a senha e a conta — no Zod um campo nao enxerga os irmaos
 * dele. Manter isto separado tambem respeita o teto de complexidade sem subir
 * o teto, que e a regra deste repositorio.
 */
function recusarSenhaDoAdmin(input: { admin_senha: string; admin_email: string; admin_nome: string }) {
  const motivo = motivoDeSenhaFraca(input.admin_senha, {
    email: input.admin_email,
    nome: input.admin_nome,
  })
  if (motivo) throw errors.unprocessable(motivo, { admin_senha: [motivo] })
}
