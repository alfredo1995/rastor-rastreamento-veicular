import { Router } from 'express'
import * as ctrl from './devices.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const devicesRouter = Router()

devicesRouter.use('/devices', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

devicesRouter.get('/devices', ctrl.list)
devicesRouter.post('/devices', ctrl.create)
// ANTES de `/devices/:id`: registrada depois, "facets" cairia no parametro
// `:id`, viraria NaN e responderia 404 em vez das opcoes de filtro.
devicesRouter.get('/devices/facets', ctrl.facets)
devicesRouter.get('/devices/:id', ctrl.show)
devicesRouter.put('/devices/:id', ctrl.update)
devicesRouter.delete('/devices/:id', ctrl.destroy)
devicesRouter.post('/devices/:id/assign', ctrl.assign)
