import { Router } from 'express'
import * as ctrl from './device-models.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const deviceModelsRouter = Router()

deviceModelsRouter.use('/device-models', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

deviceModelsRouter.get('/device-models', ctrl.list)
deviceModelsRouter.post('/device-models', ctrl.create)
deviceModelsRouter.get('/device-models/:id', ctrl.show)
deviceModelsRouter.put('/device-models/:id', ctrl.update)
deviceModelsRouter.delete('/device-models/:id', ctrl.destroy)
