import type { RequestHandler } from 'express'
import { z } from 'zod'
import * as authService from './auth.service.js'
import { success } from '../../core/response.js'
import { ttlSeconds } from '../../core/jwt.js'
import { errors } from '../../core/response.js'
import { prisma } from '../../config/database.js'
import { rateLimit, clearRateLimit } from '../../core/security.js'
import { ipDoCliente } from '../../core/ip-do-cliente.js'
import { anotarNaTrilha } from '../../middleware/trilha-de-auditoria.js'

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
    const ip = ipDoCliente(req)
    const email = input.email.toLowerCase()

    if (!(await rateLimit(LIMITE_IP.acao, ip, LIMITE_IP.tentativas, LIMITE_IP.janelaSegundos))) {
      throw errors.tooMany('Muitas tentativas de login. Tente novamente em alguns minutos.')
    }
    if (!(await rateLimit(LIMITE_EMAIL.acao, email, LIMITE_EMAIL.tentativas, LIMITE_EMAIL.janelaSegundos))) {
      throw errors.tooMany('Muitas tentativas de login. Tente novamente em alguns minutos.')
    }

    const result = await authService.login({ email: input.email, senha: input.senha, ip })

    // Sem isto o login entra na trilha ANONIMO: `/auth/login` e rota publica,
    // entao nao ha `req.auth` quando o gravador roda, e o evento mais
    // consultado de qualquer auditoria ("quem entrou, e de onde") ficaria sem
    // dono e sem empresa. Ver middleware/trilha-de-auditoria.ts.
    //
    // So no sucesso: na tentativa negada o sistema nao sabe quem tentou, e
    // atribuir a empresa pelo e-mail digitado seria acreditar no que o
    // atacante escreveu. Ali fica so o e-mail, como tentativa.
    anotarNaTrilha(req, {
      tenantId: result.tenant_id,
      usuarioId: result.user.id,
      usuarioNome: result.user.nome,
      resumo: `entrou: ${result.user.email}`,
    })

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

/**
 * Campos do tenant que o `/me` devolve em `tenant`.
 *
 * ─── Por que existe ───────────────────────────────────────────────────
 * A tela de Integracoes le `me.tenant` desde sempre, e `tenant` nunca foi
 * devolvido aqui: o resultado era `{}`, e as cinco integracoes apareciam
 * vazias. Quatro delas estavam certas por acaso — nada configurado —, mas o
 * cartao da Plataforma de Rastreamento dizia **manual** para uma empresa em
 * modo API, porque `manual` e o ultimo galho do fallback quando nao ha dado.
 * Errar mostrando o padrao e a pior forma de errar: parece resposta.
 *
 * ─── Por que uma lista, e nao o registro inteiro ──────────────────────
 * `tenants` guarda `api_senha`, `api_token`, `integ_*_token`, `integ_smtp_senha`
 * e `portal_api_token_hash`. Devolver a linha toda poria as credenciais da
 * plataforma no JSON de toda troca de tela, para qualquer perfil logado.
 * A lista abaixo e so o que a tela mostra.
 */
const TENANT_PARA_O_ME = {
  modo_operacao: true,
  api_plataforma: true,
  api_url: true,
  api_porta: true,
  integ_whatsapp_url: true,
  integ_whatsapp_session: true,
  integ_billing_tipo: true,
  integ_billing_url: true,
  integ_smtp_host: true,
  integ_smtp_porta: true,
  integ_smtp_usuario: true,
  integ_smtp_criptografia: true,
  integ_smtp_remetente: true,
  integ_sms_provedor: true,
  integ_sms_url: true,
  integ_sms_remetente: true,
  empresa_nome: true,
  nome_fantasia: true,
} as const

/**
 * Segredos NAO saem daqui. A tela so precisa saber se existe algo gravado,
 * para desenhar os bullets — entao vai um booleano no lugar do valor.
 */
const SEGREDOS_DO_TENANT = {
  api_senha: true,
  api_token: true,
  integ_whatsapp_token: true,
  integ_billing_token: true,
  integ_smtp_senha: true,
  integ_sms_token: true,
} as const

function preenchido(v: unknown): boolean {
  return typeof v === 'string' && v.trim() !== ''
}

export const me: RequestHandler = async (req, res, next) => {
  try {
    if (!req.auth) throw errors.unauthorized()
    // Acresce branding (logo + nome do tenant) e modo_operacao ao /me para
    // o frontend recarregar identidade visual sem precisar de novo login.
    let tenant_logo_url: string | null = null
    let tenant_nome: string | null = null
    let modo_operacao = 'manual'
    let tenant: Record<string, unknown> | null = null
    if (req.auth.tenantId) {
      // O logo saiu de `tenant_settings.empresa_logo_url` para `tenants.logo_url`
      // em 21/08/2026, junto do resto do cadastro da empresa. Uma consulta a
      // menos aqui, e o dado passa a vir da mesma tabela que o nome que o
      // acompanha na tela.
      const t = await prisma.tenants.findFirst({
        where: { id: BigInt(req.auth.tenantId) },
        select: { ...TENANT_PARA_O_ME, ...SEGREDOS_DO_TENANT, logo_url: true },
      })
      tenant_logo_url = (t?.logo_url as string | null) ?? null
      tenant_nome = t?.nome_fantasia || t?.empresa_nome || null
      modo_operacao = t?.modo_operacao ?? 'manual'

      if (t) {
        const visivel: Record<string, unknown> = {}
        for (const campo of Object.keys(TENANT_PARA_O_ME)) {
          visivel[campo] = (t as Record<string, unknown>)[campo] ?? null
        }
        // Cada segredo vira `<campo>_configurado: boolean`. O nome muda de
        // proposito: se um dia alguem devolver o valor real por engano, o
        // contrato quebra em vez de vazar em silencio.
        for (const campo of Object.keys(SEGREDOS_DO_TENANT)) {
          visivel[`${campo}_configurado`] = preenchido((t as Record<string, unknown>)[campo])
        }
        tenant = visivel
      }
    }
    success(res, { ...req.auth.user, tenant, tenant_logo_url, tenant_nome, modo_operacao })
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
