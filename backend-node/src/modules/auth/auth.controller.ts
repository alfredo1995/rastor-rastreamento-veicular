import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as authService from './auth.service.js'
import { success } from '../../core/response.js'
import { ttlSeconds } from '../../core/jwt.js'
import { errors } from '../../core/response.js'
import { prisma } from '../../config/database.js'
import { rateLimit, clearRateLimit } from '../../core/security.js'

const loginSchema = z.object({
  email: z.string().email(),
  senha: z.string().min(1),
})

/**
 * Limites de forca bruta no login — os mesmos que o backend PHP aplicava
 * (Core\Security): por IP para conter varredura, e por email para conter
 * ataque dirigido a uma conta a partir de varios IPs.
 *
 * A protecao existia no PHP e nao foi portada nesta migracao: o `ip` chegava
 * a ser extraido e repassado ao service, mas nenhuma chamada de rateLimit
 * era feita, deixando o login sem freio algum.
 */
const LIMITE_IP = { acao: 'login_ip', tentativas: 5, janelaSegundos: 300 }
const LIMITE_EMAIL = { acao: 'login_email', tentativas: 10, janelaSegundos: 900 }

export const login: RequestHandler = async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body)
    const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0] ?? req.ip ?? '0.0.0.0').trim()
    const email = input.email.toLowerCase()

    if (!(await rateLimit(LIMITE_IP.acao, ip, LIMITE_IP.tentativas, LIMITE_IP.janelaSegundos))) {
      throw errors.tooMany('Muitas tentativas de login. Tente novamente em alguns minutos.')
    }
    if (!(await rateLimit(LIMITE_EMAIL.acao, email, LIMITE_EMAIL.tentativas, LIMITE_EMAIL.janelaSegundos))) {
      throw errors.tooMany('Muitas tentativas de login. Tente novamente em alguns minutos.')
    }

    const result = await authService.login({ email: input.email, senha: input.senha, ip })

    // Login valido zera os contadores: quem sabe a senha nao deve ser punido
    // por tentativas anteriores (proprias ou de terceiros no mesmo IP).
    await Promise.all([
      clearRateLimit(LIMITE_IP.acao, ip),
      clearRateLimit(LIMITE_EMAIL.acao, email),
    ])

    success(res, result, 'Login realizado com sucesso.')
  } catch (err) {
    next(err)
  }
}

export const me: RequestHandler = async (req, res, next) => {
  try {
    if (!req.auth) throw errors.unauthorized()
    // Acresce branding (logo + nome do tenant) e modo_operacao ao /me para
    // o frontend recarregar identidade visual sem precisar de novo login.
    let tenant_logo_url: string | null = null
    let tenant_nome: string | null = null
    let modo_operacao = 'manual'
    if (req.auth.tenantId) {
      const [s, t] = await Promise.all([
        prisma.tenant_settings.findFirst({
          where: { tenant_id: BigInt(req.auth.tenantId) },
          select: { empresa_logo_url: true },
        }),
        prisma.tenants.findFirst({
          where: { id: BigInt(req.auth.tenantId) },
          select: { empresa_nome: true, nome_fantasia: true, modo_operacao: true },
        }),
      ])
      tenant_logo_url = s?.empresa_logo_url ?? null
      tenant_nome = t?.nome_fantasia || t?.empresa_nome || null
      modo_operacao = t?.modo_operacao ?? 'manual'
    }
    success(res, { ...req.auth.user, tenant_logo_url, tenant_nome, modo_operacao })
  } catch (err) {
    next(err)
  }
}

export const logout: RequestHandler = (_req, res) => {
  // JWT stateless: logout limpa client-side. Aqui so confirma 200.
  success(res, null, 'Logout realizado com sucesso.')
}

export const refresh: RequestHandler = async (req, res, next) => {
  try {
    const auth = req.headers.authorization ?? ''
    const match = auth.match(/Bearer\s+(.+)/i)
    if (!match || !match[1]) throw errors.unauthorized('Token nao fornecido.')

    const newToken = await authService.refreshToken(match[1])
    success(res, {
      access_token: newToken,
      token_type: 'bearer',
      expires_in: ttlSeconds(),
    }, 'Token renovado com sucesso.')
  } catch (err) {
    next(err)
  }
}
