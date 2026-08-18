import { Router } from 'express'
import * as ctrl from './sellers.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const sellersRouter = Router()
sellersRouter.use('/sellers', requireAuth, requireTenant)

const broad = requireProfile('admin', 'supervisor', 'vendedor')
const supervisorAdmin = requireProfile('admin', 'supervisor')
const financeiro = requireProfile('admin', 'financeiro')
const financeiroVendedor = requireProfile('admin', 'financeiro', 'vendedor')

// /sellers/ranking ANTES de :id
sellersRouter.get('/sellers/ranking', supervisorAdmin, ctrl.ranking)

sellersRouter.get('/sellers', broad, ctrl.list)
sellersRouter.post('/sellers', broad, ctrl.create)
sellersRouter.get('/sellers/:id', broad, ctrl.show)
sellersRouter.put('/sellers/:id', broad, ctrl.update)
sellersRouter.delete('/sellers/:id', broad, ctrl.destroy)

sellersRouter.get('/sellers/:id/commissions', financeiroVendedor, ctrl.commissions)
sellersRouter.post('/sellers/:id/commissions/pay', financeiro, ctrl.payCommissions)
