import { Router } from 'express'
import * as ctrl from './users.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const usersRouter = Router()

usersRouter.use('/users', requireAuth, requireTenant, requireProfile('admin'))

usersRouter.get('/users', ctrl.list)
usersRouter.post('/users', ctrl.create)
usersRouter.get('/users/:id', ctrl.show)
usersRouter.put('/users/:id', ctrl.update)
usersRouter.delete('/users/:id', ctrl.destroy)
