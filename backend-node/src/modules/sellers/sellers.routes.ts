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
// Criar, editar e desativar vendedor e ato de GESTAO: o cadastro carrega o
// percentual de comissao e a meta, e e dele que `comissao-da-ativacao.ts` le
// quanto pagar. Com `broad`, o proprio vendedor subia a propria comissao para
// 100% e desativava colegas (revisao multi-tenant de 16/09/2026).
sellersRouter.post('/sellers', supervisorAdmin, ctrl.create)
sellersRouter.get('/sellers/:id', broad, ctrl.show)
sellersRouter.put('/sellers/:id', supervisorAdmin, ctrl.update)
sellersRouter.delete('/sellers/:id', supervisorAdmin, ctrl.destroy)

sellersRouter.get('/sellers/:id/commissions', financeiroVendedor, ctrl.commissions)
sellersRouter.post('/sellers/:id/commissions/pay', financeiro, ctrl.payCommissions)
