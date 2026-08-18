import { Router } from 'express'
import * as ctrl from './vehicle-assembly.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const vehicleAssemblyRouter = Router()

vehicleAssemblyRouter.use('/vehicle-assembly', requireAuth, requireTenant, requireProfile('admin', 'supervisor'))

vehicleAssemblyRouter.get('/vehicle-assembly/available', ctrl.available)
vehicleAssemblyRouter.get('/vehicle-assembly', ctrl.list)
vehicleAssemblyRouter.post('/vehicle-assembly', ctrl.create)
vehicleAssemblyRouter.delete('/vehicle-assembly/:id', ctrl.destroy)
