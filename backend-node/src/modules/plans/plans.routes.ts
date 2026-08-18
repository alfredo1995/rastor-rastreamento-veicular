import { Router } from 'express'
import * as ctrl from './plans.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const plansRouter = Router()
plansRouter.use('/plans', requireAuth, requireTenant, requireProfile('admin'))

plansRouter.get('/plans', ctrl.list)
plansRouter.post('/plans', ctrl.create)
plansRouter.get('/plans/:id', ctrl.show)
plansRouter.put('/plans/:id', ctrl.update)
plansRouter.delete('/plans/:id', ctrl.destroy)
