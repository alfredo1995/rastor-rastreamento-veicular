import { Router } from 'express'
import * as ctrl from './invoices.controller.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'

export const invoicesRouter = Router()
invoicesRouter.use('/invoices', requireAuth, requireTenant, requireProfile('admin', 'financeiro'))

// /invoices/overdue ANTES de :id
invoicesRouter.get('/invoices/overdue', ctrl.overdue)

invoicesRouter.get('/invoices', ctrl.list)
invoicesRouter.post('/invoices', ctrl.create)
invoicesRouter.get('/invoices/:id', ctrl.show)
invoicesRouter.put('/invoices/:id', ctrl.update)
invoicesRouter.delete('/invoices/:id', ctrl.destroy)
// So admin — ver `recusarBaixaForaDoAdmin` em invoices.controller.ts.
invoicesRouter.post('/invoices/:id/pay', requireProfile('admin'), ctrl.markAsPaid)
invoicesRouter.get('/invoices/:id/calculate', ctrl.calculate)
