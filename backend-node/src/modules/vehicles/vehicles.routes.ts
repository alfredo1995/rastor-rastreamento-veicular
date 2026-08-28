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
// Atribuir um plano a VARIAS placas. Antes de '/vehicles/:id' de proposito:
// registrada depois, o Express casaria "plano-em-lote" como um id — o mesmo
// defeito que a v6.8.22 publicou em `/service-orders/tipos` e que o 401 sem
// token escondeu na conferencia.
vehiclesRouter.post('/vehicles/plano-em-lote', ctrl.planoEmLote)

vehiclesRouter.get('/vehicles/:id', ctrl.show)
vehiclesRouter.put('/vehicles/:id', ctrl.update)
vehiclesRouter.delete('/vehicles/:id', ctrl.destroy)
