import { Router } from 'express'
import * as ctrl from './auth.controller.js'
import { requireAuth } from '../../middleware/auth.js'

export const authRouter = Router()

// Publico
authRouter.post('/auth/login', ctrl.login)

// Protegido
authRouter.post('/auth/logout', requireAuth, ctrl.logout)
authRouter.post('/auth/refresh', ctrl.refresh)
authRouter.get('/auth/me', requireAuth, ctrl.me)
