import { Router } from 'express'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { success, errors } from '../../core/response.js'
import { snapshot } from './dashboard.service.js'

export const dashboardRouter = Router()

dashboardRouter.get('/dashboard', requireAuth, requireTenant, async (req, res, next) => {
  try {
    if (!req.auth?.tenantId) throw errors.forbidden('Tenant nao definido.')
    const data = await snapshot(req.auth.tenantId)
    success(res, data)
  } catch (err) {
    next(err)
  }
})
