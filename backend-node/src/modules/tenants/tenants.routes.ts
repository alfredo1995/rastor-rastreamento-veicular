import { Router } from 'express'
import * as ctrl from './tenants.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireProfile } from '../../middleware/profile.js'

export const tenantsRouter = Router()

// Todas as rotas exigem auth + perfil super_admin
tenantsRouter.use('/admin', requireAuth, requireProfile('super_admin'))

tenantsRouter.get('/admin/stats', ctrl.stats)
tenantsRouter.get('/admin/tenants', ctrl.list)
tenantsRouter.post('/admin/tenants', ctrl.create)
tenantsRouter.get('/admin/tenants/:id', ctrl.show)
tenantsRouter.put('/admin/tenants/:id', ctrl.update)
tenantsRouter.delete('/admin/tenants/:id', ctrl.destroy)
tenantsRouter.post('/admin/tenants/:id/generate-portal-token', ctrl.generatePortalToken)
// Testa a integracao com a credencial gravada — a senha nao trafega pelo navegador.
tenantsRouter.post('/admin/tenants/:id/test-connection', ctrl.testConnection)
