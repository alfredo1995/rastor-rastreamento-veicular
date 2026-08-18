import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as svc from './tenants.service.js'
import { paginationSchema } from '../../utils/pagination.js'
import { success, paginated } from '../../core/response.js'
import { TraccarClientFactory } from '../../services/tracking/traccar-client-factory.js'

const listQuerySchema = paginationSchema.extend({
  search: z.string().optional(),
  status: z.string().optional(),
})

const createSchema = z.object({
  empresa_nome: z.string().min(1).max(255),
  nome_fantasia: z.string().max(255).optional().nullable(),
  cnpj: z.string().min(1).max(20),
  email: z.string().email().max(255),
  telefone: z.string().max(20).optional().nullable(),
  endereco: z.string().max(255).optional().nullable(),
  // bairro e cep existem no banco e na edicao, e faltavam AQUI: quem cadastrava
  // a empresa preenchendo os dois via API os perdia em silencio, com resposta
  // 200, e so descobria abrindo o cadastro depois.
  bairro: z.string().max(255).optional().nullable(),
  cep: z.string().max(10).optional().nullable(),
  cidade: z.string().max(100).optional().nullable(),
  estado: z.string().max(2).optional().nullable(),
  plano: z.string().max(50).optional().nullable(),
  platform_plan_id: z.coerce.number().int().positive().optional().nullable(),
  modo_operacao: z.enum(['manual', 'api']).optional().nullable(),
  api_plataforma: z.string().optional().nullable(),
  api_url: z.string().optional().nullable(),
  api_porta: z.string().optional().nullable(),
  api_email: z.string().optional().nullable(),
  api_senha: z.string().optional().nullable(),
  api_token: z.string().optional().nullable(),
  api_verify_tls: z.coerce.number().int().min(0).max(1).optional().nullable(),
  admin_nome: z.string().min(1).max(255),
  admin_email: z.string().email().max(255),
  admin_senha: z.string().min(6),
})

export const list: RequestHandler = async (req, res, next) => {
  try {
    const params = listQuerySchema.parse(req.query)
    const result = await svc.list(params)
    paginated(res, result.items, result.total, params.page, params.per_page)
  } catch (err) {
    next(err)
  }
}

export const show: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const tenant = await svc.show(id)
    success(res, tenant)
  } catch (err) {
    next(err)
  }
}

export const create: RequestHandler = async (req, res, next) => {
  try {
    const input = createSchema.parse(req.body)
    const tenant = await svc.create(input)
    success(res, tenant, 'Empresa criada com sucesso.', 201)
  } catch (err) {
    next(err)
  }
}

export const update: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const tenant = await svc.update(id, req.body ?? {})
    success(res, tenant, 'Empresa atualizada com sucesso.')
  } catch (err) {
    next(err)
  }
}

export const destroy: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    await svc.softDelete(id)
    success(res, null, 'Empresa desativada.')
  } catch (err) {
    next(err)
  }
}

export const generatePortalToken: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const result = await svc.generatePortalToken(id)
    success(res, result, 'Token do portal gerado com sucesso.')
  } catch (err) {
    next(err)
  }
}

export const stats: RequestHandler = async (_req, res, next) => {
  try {
    const data = await svc.stats()
    success(res, data)
  } catch (err) {
    next(err)
  }
}

/**
 * Testa a conexao com a plataforma usando a credencial JA GRAVADA da empresa.
 *
 * Antes, a tela mandava email e senha do proprio formulario para
 * /migration/test-connection. Como a leitura devolvia os campos cifrados, o
 * que ia no teste era o texto "ENC:..." — a plataforma recusava e a tela
 * exibia "Falhou - Perfil sem permissao", acusando a conta em vez da
 * credencial ilegivel.
 *
 * Testar pelo servidor tambem encerra o vaivem do segredo: a senha nao precisa
 * sair do banco para ser conferida.
 */
export const testConnection: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const tenant = await svc.findById(id)

    if (tenant.modo_operacao !== 'api') {
      success(res, { connected: false, message: 'Empresa em modo manual: nao ha integracao para testar.' })
      return
    }

    const traccar = await TraccarClientFactory.forTenant(id)
    if (!traccar) {
      success(res, { connected: false, message: 'Configuracao incompleta: informe URL, email e senha da plataforma.' })
      return
    }

    const r = await traccar.getAllDevices()
    const total = r.success && Array.isArray(r.data) ? (r.data as unknown[]).length : 0

    success(res, {
      connected: r.success,
      devices_count: total,
      message: r.success
        ? `Conectado! ${total} dispositivos encontrados na plataforma.`
        : `Falha na conexao: ${r.error ?? `HTTP ${r.http_code ?? '?'}`}`,
    })
  } catch (e) { next(e) }
}
