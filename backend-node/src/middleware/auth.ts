import type { RequestHandler } from 'express'
import { decode } from '../core/jwt.js'
import { runWithAuth } from '../core/auth-context.js'
import { errors } from '../core/response.js'
import { prisma } from '../config/database.js'

/**
 * Middleware: valida JWT, carrega user do banco, popula AsyncLocalStorage
 * com AuthState. Equivalente ao AuthMiddleware.php do PHP.
 */
/**
 * Por que a EMPRESA do usuario impede o acesso — ou `null` quando nao impede.
 *
 * Empresa SUSPENSA derruba a sessao ja aberta, e nao so o proximo login.
 * `login` e `refresh` ja recusavam empresa inativa, mas o token emitido antes
 * da suspensao seguia valendo ate expirar — ate uma hora de acesso aos dados
 * de uma empresa que a plataforma acabou de bloquear (revisao de 16/09/2026).
 * A consulta e a mesma que ja carrega o usuario.
 */
function recusaDaEmpresa(user: { perfil: string; tenant_id: bigint | null; tenant: { status: string | null } | null }) {
  if (user.perfil === 'super_admin') return null
  if (!user.tenant_id) return errors.forbidden('Usuario sem acesso a tenant.')
  if (user.tenant?.status !== 'ativo') return errors.forbidden('Conta da empresa suspensa.')
  return null
}

export const requireAuth: RequestHandler = async (req, res, next) => {
  const auth = req.headers.authorization ?? ''
  const match = auth.match(/Bearer\s+(.+)/i)
  if (!match || !match[1]) return next(errors.unauthorized('Token nao fornecido.'))

  const payload = await decode(match[1])
  if (!payload) return next(errors.unauthorized('Token invalido ou expirado.'))

  const userId = Number(payload.sub)
  if (!Number.isInteger(userId) || userId <= 0) {
    return next(errors.unauthorized('Token invalido: usuario nao identificado.'))
  }

  const user = await prisma.users.findFirst({
    where: { id: userId, status: 'ativo' },
    select: {
      id: true,
      tenant_id: true,
      nome: true,
      email: true,
      telefone: true,
      perfil: true,
      comissao: true,
      status: true,
      last_login: true,
      created_at: true,
      tenant: { select: { status: true } },
    },
  })
  if (!user) return next(errors.unauthorized('Usuario nao encontrado ou inativo.'))

  const recusa = recusaDaEmpresa(user)
  if (recusa) return next(recusa)

  // Prisma devolve BigInt para colunas UnsignedBigInt. Converte para number
  // (IDs ate 2^53 sao seguros e o RASTOR esta longe disso).
  const userIdNum = Number(user.id)
  const tenantIdNum = user.tenant_id == null ? null : Number(user.tenant_id)

  const state = {
    userId: userIdNum,
    tenantId: tenantIdNum,
    perfil: user.perfil as string,
    user: {
      id: userIdNum,
      nome: user.nome,
      email: user.email,
      perfil: user.perfil as string,
      tenant_id: tenantIdNum,
      telefone: user.telefone,
      comissao: Number(user.comissao),
      last_login: user.last_login,
      created_at: user.created_at,
    },
  }
  // `req` e exclusivo desta requisicao; nao ha estado compartilhado entre
  // chamadas concorrentes, entao o aviso de race condition e falso-positivo.
  // eslint-disable-next-line require-atomic-updates
  req.auth = state
  runWithAuth(state, () => next())
}
