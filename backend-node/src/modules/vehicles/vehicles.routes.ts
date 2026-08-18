import { Router } from 'express'
import * as ctrl from './vehicles.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const vehiclesRouter = Router()

const profile = requireProfile('admin', 'supervisor')
vehiclesRouter.use('/vehicles', requireAuth, requireTenant, profile)

vehiclesRouter.get('/vehicles', ctrl.list)
vehiclesRouter.post('/vehicles', ctrl.create)
vehiclesRouter.get('/vehicles/:id', ctrl.show)
vehiclesRouter.put('/vehicles/:id', ctrl.update)
vehiclesRouter.delete('/vehicles/:id', ctrl.destroy)
