import { Router } from 'express'
import * as ctrl from './auth.controller.js'
import { requireAuth } from '../../middleware/auth.js'

export const authRouter = Router()

// Publico
authRouter.post('/auth/login', ctrl.login)

// Protegido
authRouter.post('/auth/logout', requireAuth, ctrl.logout)
authRouter.get('/auth/me', requireAuth, ctrl.me)

// Sem `requireAuth`, e de proposito: renovar so faz sentido com o token JA
// VENCIDO, e o middleware recusaria antes de chegar aqui. Quem valida e o
// proprio `core/jwt.ts` refresh — ele confere a ASSINATURA (token forjado nao
// passa) e so entao verifica se ainda esta dentro da janela de renovacao.
authRouter.post('/auth/refresh', ctrl.refresh)
