import { Router } from 'express'
import { z } from 'zod'
import { randomBytes } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma, sql, empty } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated, errors } from '../../core/response.js'
import { limitarRotaPublica, LIMITES } from '../../middleware/public-rate-limit.js'
import { ipDoCliente } from '../../core/ip-do-cliente.js'
import { contem } from '../../core/busca.js'
import { parametros, variaveisDaEmpresa } from '../empresa/empresa.parametros.js'
import { linkDeAssinatura } from '../../core/url-publica.js'

// ============================================================
// ROUTES PUBLICAS (/contracts/sign/:token) - sem auth
// ============================================================

export const contractsPublicRouter = Router()
contractsPublicRouter.use('/contracts/sign', limitarRotaPublica(LIMITES.assinaturaContrato))

contractsPublicRouter.get('/contracts/sign/:token', async (req, res, next) => {
  try {
    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT c.*, ct.nome AS template_nome, cl.nome AS client_nome, cl.cpf_cnpj,
             t.empresa_nome
      FROM contracts c
      LEFT JOIN contract_templates ct ON ct.id = c.template_id
      LEFT JOIN clients cl ON cl.id = c.client_id
      LEFT JOIN tenants t ON t.id = c.tenant_id
      WHERE c.token = ${req.params.token}
    `
    const contract = rows[0]
    if (!contract) throw errors.notFound('Contrato nao encontrado.')

    if (contract.status === 'assinado') {
      success(res, {
        status: 'assinado',
        assinado_em: contract.assinado_em,
        message: 'Este contrato ja foi assinado.',
      })
      return
    }

    const expires = contract.expires_at instanceof Date ? contract.expires_at : (contract.expires_at ? new Date(String(contract.expires_at)) : null)
    if (contract.status === 'expirado' || (expires && expires.getTime() < Date.now())) {
      throw new (await import('../../core/response.js')).HttpError(410, 'Este contrato expirou.')
    }
    if (contract.status === 'cancelado') {
      throw new (await import('../../core/response.js')).HttpError(410, 'Este contrato foi cancelado.')
    }

    success(res, {
      contract_id: Number(contract.id),
      empresa: contract.empresa_nome,
      template: contract.template_nome,
      client_nome: contract.client_nome,
      client_cpf: contract.cpf_cnpj,
      conteudo: contract.conteudo,
      status: contract.status,
      expires_at: contract.expires_at,
    })
  } catch (e) { next(e) }
})

const signSchema = z.object({
  nome: z.string().min(1).max(255),
  cpf: z.string().min(1).max(20),
})

contractsPublicRouter.post('/contracts/sign/:token', async (req, res, next) => {
  try {
    const contract = await prisma.contracts.findFirst({ where: { token: req.params.token } })
    if (!contract) throw errors.notFound('Contrato nao encontrado.')
    if (contract.status === 'assinado') throw errors.unprocessable('Este contrato ja foi assinado.')
    if (contract.status !== 'pendente') throw errors.unprocessable('Este contrato nao pode ser assinado.')
    if (contract.expires_at && contract.expires_at.getTime() < Date.now()) {
      await prisma.contracts.update({
        where: { id: contract.id },
        data: { status: 'expirado', updated_at: new Date() },
      })
      throw new (await import('../../core/response.js')).HttpError(410, 'Este contrato expirou.')
    }

    const input = signSchema.parse(req.body)
    const ip = ipDoCliente(req)

    await prisma.contracts.update({
      where: { id: contract.id },
      data: {
        status: 'assinado',
        assinado_em: new Date(),
        assinatura_ip: ip,
        assinatura_nome: input.nome,
        assinatura_cpf: input.cpf,
        updated_at: new Date(),
      },
    })

    success(res, {
      contract_id: Number(contract.id),
      status: 'assinado',
      assinado_em: new Date().toISOString().replace('T', ' ').slice(0, 19),
    }, 'Contrato assinado com sucesso.')
  } catch (e) { next(e) }
})

// ============================================================
// ROUTES PROTEGIDAS (admin) - templates + generate + signed + send-whatsapp
// ============================================================

export const contractsRouter = Router()
contractsRouter.use('/contracts', requireAuth, requireTenant, requireProfile('admin'))

const listSchema = paginationSchema.extend({ search: z.string().optional() })
const createSchema = z.object({
  nome: z.string().min(1).max(255),
  referencia: z.string().max(50).optional().nullable(),
  conteudo: z.string().min(1),
})
const updateSchema = createSchema.partial()
const generateSchema = z.object({ client_id: z.coerce.number().int().positive() })
const signedQuery = paginationSchema.extend({ status: z.string().optional() })
const sendWhatsAppSchema = z.object({
  telefone: z.string().optional().nullable(),
  /**
   * ACEITO E IGNORADO, de proposito.
   *
   * O dominio do link nunca deveria ter vindo do corpo da requisicao: e ele
   * que decide para qual sistema o CLIENTE FINAL vai. Agora sai de `APP_URL`,
   * como os outros tres links publicos.
   *
   * O campo continua no schema para nao devolver 422 a uma integracao antiga
   * que ainda o mande — recusar quebraria o envio inteiro por um campo que
   * agora nao muda nada.
   */
  base_url: z.string().optional().nullable(),
})

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
  return req.auth.tenantId
}

// signed ANTES de :id
contractsRouter.get('/contracts/signed', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const params = signedQuery.parse(req.query)

    const where: Prisma.contractsWhereInput = { tenant_id: BigInt(tenantId) }
    if (params.status) where.status = params.status

    const [total, items] = await prisma.$transaction([
      prisma.contracts.count({ where }),
      prisma.$queryRaw`
        SELECT c.id, c.template_id, c.client_id, c.token, c.status,
               c.assinado_em, c.assinatura_nome, c.expires_at, c.created_at,
               cl.nome AS client_nome, ct.nome AS template_nome
        FROM contracts c
        LEFT JOIN clients cl ON cl.id = c.client_id
        LEFT JOIN contract_templates ct ON ct.id = c.template_id
        WHERE c.tenant_id = ${BigInt(tenantId)}
          ${params.status ? sql`AND c.status = ${params.status}` : empty}
        ORDER BY c.created_at DESC
        LIMIT ${params.per_page} OFFSET ${(params.page - 1) * params.per_page}
      `,
    ])
    paginated(res, items as unknown[], total, params.page, params.per_page)
  } catch (e) { next(e) }
})

// CRUD templates
contractsRouter.get('/contracts', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const params = listSchema.parse(req.query)
    const where: Prisma.contract_templatesWhereInput = { tenant_id: BigInt(tenantId) }
    if (params.search) {
      where.OR = [
        { nome: contem(params.search) },
        { referencia: contem(params.search) },
      ]
    }
    const [total, items] = await prisma.$transaction([
      prisma.contract_templates.count({ where }),
      prisma.contract_templates.findMany({
        where, orderBy: { nome: 'asc' },
        skip: (params.page - 1) * params.per_page, take: params.per_page,
      }),
    ])
    paginated(res, items, total, params.page, params.per_page)
  } catch (e) { next(e) }
})

contractsRouter.post('/contracts', async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    const item = await prisma.contract_templates.create({
      data: {
        tenant_id: BigInt(tid(req)),
        nome: input.nome,
        referencia: input.referencia ?? null,
        conteudo: input.conteudo,
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    success(res, item, 'Modelo de contrato criado.', 201)
  } catch (e) { next(e) }
})

contractsRouter.get('/contracts/:id', async (req, res, next) => {
  try {
    const item = await prisma.contract_templates.findFirst({
      where: { id: BigInt(Number(req.params.id)), tenant_id: BigInt(tid(req)) },
    })
    if (!item) throw errors.notFound('Modelo nao encontrado.')
    success(res, item)
  } catch (e) { next(e) }
})

contractsRouter.put('/contracts/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.contract_templates.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Modelo nao encontrado.')

    const input = updateSchema.parse(req.body ?? {})
    const data: Prisma.contract_templatesUncheckedUpdateInput = { updated_at: new Date() }
    if (input.nome !== undefined) data.nome = input.nome
    if (input.referencia !== undefined) data.referencia = input.referencia
    if (input.conteudo !== undefined) data.conteudo = input.conteudo
    const item = await prisma.contract_templates.update({ where: { id }, data })
    success(res, item, 'Modelo atualizado.')
  } catch (e) { next(e) }
})

contractsRouter.delete('/contracts/:id', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = BigInt(Number(req.params.id))
    const exists = await prisma.contract_templates.findFirst({ where: { id, tenant_id: BigInt(tenantId) }, select: { id: true } })
    if (!exists) throw errors.notFound('Modelo nao encontrado.')
    await prisma.contract_templates.delete({ where: { id } })
    success(res, null, 'Modelo removido.')
  } catch (e) { next(e) }
})

// POST /contracts/:id/generate
contractsRouter.post('/contracts/:id/generate', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const templateId = Number(req.params.id)
    const input = generateSchema.parse(req.body)

    const template = await prisma.contract_templates.findFirst({
      where: { id: BigInt(templateId), tenant_id: BigInt(tenantId) },
    })
    if (!template) throw errors.notFound('Modelo nao encontrado.')

    const client = await prisma.clients.findFirst({
      where: { id: BigInt(input.client_id), tenant_id: BigInt(tenantId) },
    })
    if (!client) throw errors.notFound('Cliente nao encontrado.')

    const vehicle = await prisma.vehicles.findFirst({
      where: { client_id: BigInt(input.client_id), tenant_id: BigInt(tenantId), status: 'ativo' },
      orderBy: { id: 'asc' },
    })

    // Dados da empresa e clausulas parametrizaveis vem do Cadastro da Empresa.
    //
    // Antes, o contrato conhecia da empresa exatamente DOIS campos, lidos de
    // `tenants`: nome e CNPJ. Endereco, inscricoes, responsavel e foro nao
    // entravam, e quem preenchia a secao "Minha Empresa" da tela de
    // Configuracoes gravava em `tenant_settings.empresa_*` — outra tabela, que
    // esta geracao nunca leu. Corrigir o CNPJ na tela nao mudava o CNPJ do
    // contrato, e nada avisava.
    const varsEmpresa = await variaveisDaEmpresa(tenantId)

    const meses = ['janeiro','fevereiro','marco','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']
    const today = new Date()
    const dataAtual = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`
    const dataExtenso = `${String(today.getDate()).padStart(2, '0')} de ${meses[today.getMonth()]} de ${today.getFullYear()}`

    const fmtMoney = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

    const vars: Record<string, string> = {
      '{cliente_nome}': client.nome ?? '',
      '{cpf_cnpj}': client.cpf_cnpj ?? '',
      '{telefone}': client.telefone ?? '',
      '{email}': client.email ?? '',
      '{endereco}': client.endereco ?? '',
      '{bairro}': client.bairro ?? '',
      '{cidade}': client.cidade ?? '',
      '{estado}': client.estado ?? '',
      '{cep}': client.cep ?? '',
      '{valor_mensal}': fmtMoney(Number(client.valor_mensal ?? 0)),
      '{forma_pagamento}': client.forma_pagamento ?? '',
      '{placa}': vehicle?.placa ?? '',
      '{veiculo_marca}': vehicle?.marca ?? '',
      '{veiculo_modelo}': vehicle?.modelo ?? '',
      '{veiculo_ano}': vehicle?.ano ?? '',
      '{veiculo_cor}': vehicle?.cor ?? '',
      '{chassi}': vehicle?.chassi ?? '',
      '{data_atual}': dataAtual,
      '{data_extenso}': dataExtenso,
      // Por ultimo para que um dado da empresa nunca seja sobrescrito por
      // homonimo do cliente ou do veiculo.
      ...varsEmpresa,
    }

    let conteudo = template.conteudo
    for (const [k, v] of Object.entries(vars)) {
      conteudo = conteudo.split(k).join(v)
    }

    const token = randomBytes(32).toString('hex')
    // Validade do link de assinatura: era 30 dias escritos aqui, iguais para
    // toda empresa. Quem vende contrato que o cliente assina no ato quer um
    // link curto; quem depende de despachante quer mais folga. Agora e
    // parametro do cadastro, com 30 dias de padrao.
    const { validade_link_assinatura_dias: diasDeValidade } =
      await parametros(tenantId, ['validade_link_assinatura_dias'])
    const expiresAt = new Date(Date.now() + Number(diasDeValidade) * 24 * 60 * 60 * 1000)

    const contract = await prisma.contracts.create({
      data: {
        tenant_id: BigInt(tenantId),
        template_id: template.id,
        client_id: BigInt(input.client_id),
        conteudo,
        token,
        status: 'pendente',
        expires_at: expiresAt,
        created_at: new Date(),
        updated_at: new Date(),
      },
    })

    success(res, {
      contract_id: Number(contract.id),
      template_id: templateId,
      template_nome: template.nome,
      client_id: input.client_id,
      client_nome: client.nome,
      token,
      // URL completa, da pagina do painel — nao o caminho da API. Quem le esta
      // resposta copia e manda para o cliente. Ver core/url-publica.ts.
      sign_url: linkDeAssinatura(token),
      expires_at: expiresAt,
      conteudo,
    })
  } catch (e) { next(e) }
})

// POST /contracts/:id/send-whatsapp
contractsRouter.post('/contracts/:id/send-whatsapp', async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const contractId = Number(req.params.id)
    const input = sendWhatsAppSchema.parse(req.body ?? {})

    const rows = await prisma.$queryRaw<Array<Record<string, unknown>>>`
      SELECT c.*, cl.nome AS client_nome, cl.telefone AS client_telefone
      FROM contracts c
      LEFT JOIN clients cl ON cl.id = c.client_id
      WHERE c.id = ${BigInt(contractId)} AND c.tenant_id = ${BigInt(tenantId)}
    `
    const contract = rows[0]
    if (!contract) throw errors.notFound('Contrato nao encontrado.')

    const telefone = String(input.telefone || contract.client_telefone || '')
    if (!telefone) throw errors.unprocessable('Telefone do cliente nao informado.')

    const expiresFmt = contract.expires_at
      ? new Date(String(contract.expires_at)).toLocaleDateString('pt-BR')
      : '?'
    const signUrl = linkDeAssinatura(String(contract.token))

    const texto =
      `Ola ${contract.client_nome ?? ''}!\n\n` +
      `Seu contrato esta disponivel para assinatura digital.\n` +
      `Acesse o link abaixo para visualizar e assinar:\n\n` +
      `${signUrl}\n\n` +
      `O link expira em ${expiresFmt}.`

    await prisma.whatsapp_queue.create({
      data: {
        tenant_id: BigInt(tenantId),
        numero: telefone,
        cliente_nome: String(contract.client_nome ?? ''),
        texto,
        status: 'pendente',
        created_at: new Date(),
      },
    })

    success(res, { contract_id: contractId, telefone, sign_url: signUrl }, 'Contrato enfileirado para envio via WhatsApp.')
  } catch (e) { next(e) }
})
