import { Router } from 'express'
import * as ctrl from './platform-plans.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireProfile } from '../../middleware/profile.js'

export const platformPlansRouter = Router()

platformPlansRouter.use('/admin/platform-plans', requireAuth, requireProfile('super_admin'))

platformPlansRouter.get('/admin/platform-plans', ctrl.list)
platformPlansRouter.post('/admin/platform-plans', ctrl.create)
platformPlansRouter.get('/admin/platform-plans/:id', ctrl.show)
platformPlansRouter.put('/admin/platform-plans/:id', ctrl.update)
platformPlansRouter.delete('/admin/platform-plans/:id', ctrl.destroy)
