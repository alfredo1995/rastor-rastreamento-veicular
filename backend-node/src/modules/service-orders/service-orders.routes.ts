import { Router } from 'express'
import * as ctrl from './service-orders.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const serviceOrdersRouter = Router()
serviceOrdersRouter.use('/service-orders', requireAuth, requireTenant)

const broad = requireProfile('admin', 'supervisor', 'instalador')
const supervisorAdmin = requireProfile('admin', 'supervisor')

serviceOrdersRouter.get('/service-orders', broad, ctrl.list)
serviceOrdersRouter.post('/service-orders', broad, ctrl.create)
serviceOrdersRouter.get('/service-orders/:id', broad, ctrl.show)
serviceOrdersRouter.put('/service-orders/:id', broad, ctrl.update)
serviceOrdersRouter.delete('/service-orders/:id', supervisorAdmin, ctrl.destroy)

serviceOrdersRouter.post('/service-orders/:id/finish', broad, ctrl.finish)
serviceOrdersRouter.post('/service-orders/:id/cancel', supervisorAdmin, ctrl.cancel)

serviceOrdersRouter.post('/service-orders/:id/items', broad, ctrl.addItem)
serviceOrdersRouter.delete('/service-orders/:id/items', supervisorAdmin, ctrl.removeItem)

serviceOrdersRouter.post('/service-orders/:id/checklist', broad, ctrl.saveChecklist)

serviceOrdersRouter.post('/service-orders/:id/photos', broad, ctrl.addPhoto)
serviceOrdersRouter.delete('/service-orders/:id/photos', supervisorAdmin, ctrl.removePhoto)
