import type { RequestHandler } from 'express'
import { errors } from '../core/response.js'

/**
 * Equivalente ao ProfileMiddleware.php. Uso:
 *   requireProfile('admin', 'financeiro')
 */
export function requireProfile(...allowed: string[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(errors.unauthorized())
    if (!allowed.includes(req.auth.perfil)) return next(errors.forbidden('Perfil sem permissao.'))
    next()
  }
}
