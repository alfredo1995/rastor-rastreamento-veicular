// Agenda + Roteirizacao de Tecnicos (item 4 do roadmap).
//
// Endpoints:
//   GET  /agenda?date_from=&date_to=&installer_id=  lista OS no range
//   GET  /agenda/week?date=YYYY-MM-DD               grid semana x instaladores
//   POST /agenda/reorder { date, installer_id, ordered_so_ids: [] }
//        PERMUTA os horarios do dia na ordem pedida — os relogios combinados
//        com os clientes ficam, muda quem atende em cada um. Dia sem horario
//        nenhum recebe a sequencia 08:00, 09:00, 10:00... Ver
//        `horarios-da-rota.ts`: ate 05/10/2026 isto REESCREVIA tudo com
//        `08:00 + indice`, e era o "o RASTOR esta mudando os horarios".
//   POST /agenda/optimize { date, installer_id }
//        ordena OS do dia/instalador por endereco (alfabetico) e redistribui
//        os MESMOS horarios nessa ordem. Sem GPS real, otimizacao
//        e por proximidade alfabetica de endereco/CEP.
//   POST /agenda/confirm-d1 { date? }  cria registros em whatsapp_queue
//        para clientes com OS agendada na data (default: amanha)

import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma, sql, join, empty } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireTenant } from '../../middleware/tenant.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { inicioDoDia, fimDoDia } from '../../core/dates.js'
import { horariosDaRota } from './horarios-da-rota.js'
import { enfileirarNpsSeAusente } from '../nps/nps.routes.js'
import { concluir as concluirOrdem, exigirOrdemAberta } from '../service-orders/service-orders.service.js'
import { exigirInstaladorDoTenant } from '../../core/vinculos.js'
import { soODono, escopoDoTecnico } from '../../core/escopo-do-dono.js'

export const agendaRouter = Router()
agendaRouter.use('/agenda', requireAuth, requireTenant, requireProfile('admin', 'supervisor', 'instalador'))

// O tecnico so inicia e conclui a ordem DELE. Ver `core/escopo-do-dono.ts`.
agendaRouter.use('/agenda/os/:id', soODono(
  escopoDoTecnico,
  async (id, tenantId) => (await prisma.service_orders.findFirst({
    where: { id, tenant_id: tenantId }, select: { installer_id: true },
  }))?.installer_id,
  'OS'
))

/**
 * O instalador que o tecnico pode consultar ou reorganizar: so ele mesmo.
 * Devolve o filtro a aplicar — o do tecnico, ou o pedido por quem e gestao.
 * `-1` e o "ninguem" do tecnico sem vinculo: a consulta volta vazia.
 */
async function instaladorPermitido(
  req: Parameters<typeof escopoDoTecnico>[0],
  pedido: bigint | null
): Promise<bigint | null> {
  const e = await escopoDoTecnico(req)
  if (!e.restrito) return pedido
  const proprio = e.dono ?? BigInt(-1)
  if (pedido !== null && pedido !== proprio) throw errors.notFound('Instalador não encontrado.')
  return proprio
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant não definido.')
  return req.auth.tenantId
}

// `data_agendada` e coluna DATE — ver core/dates.ts para a explicacao completa
// de por que o intervalo precisa ser montado em UTC. Reexportados aqui porque
// os testes de regressao da agenda apontam para estes nomes.
export const startOfDay = inicioDoDia
export const endOfDay = fimDoDia
function addDays(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

// ============================================================
// GET /agenda/me?date= - OS do dia do instalador logado
// (resolve installer.user_id = auth.userId)
// ============================================================
agendaRouter.get('/agenda/me', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const userId = req.auth?.userId
    if (!userId) throw errors.forbidden('Usuário não identificado.')
    const dateStr = typeof req.query.date === 'string' && DATE.safeParse(req.query.date).success
      ? req.query.date
      : new Date().toISOString().slice(0, 10)
    const dateFrom = startOfDay(dateStr)
    const dateTo = endOfDay(dateStr)

    // Resolve installer pelo user_id
    const installer = await prisma.installers.findFirst({
      where: { tenant_id: tenantId, user_id: BigInt(userId) },
      select: { id: true, nome: true },
    })
    if (!installer) {
      success(res, { installer: null, date: dateStr, items: [] })
      return
    }

    const items = await prisma.$queryRaw<Array<{
      id: bigint; numero_os: string | null; tipo_servico: string | null;
      client_nome: string | null; client_telefone: string | null;
      vehicle_placa: string | null; vehicle_tipo_veiculo: string | null;
      vehicle_cor: string | null; endereco: string | null; mensagens: bigint;
      data_agendada: Date | null; hora_agendada: string | null;
      status: string; valor: unknown; observacoes: string | null;
      descricao_problema: string | null;
    }>>`
      SELECT so.id, so.numero_os, so.tipo_servico,
             c.nome AS client_nome, c.telefone AS client_telefone,
             -- O TIPO e a COR do veiculo viajam junto com a placa porque o
             -- cartao da agenda desenha o veiculo (a forma diz o tipo, a cor
             -- diz a cor cadastrada), como o resto do painel ja fazia. Sem
             -- estas duas colunas o desenho cai no reserva e pinta carro
             -- cinza para tudo -- sem erro nenhum na tela, que e o jeito
             -- mais facil de um dado faltando passar despercebido.
             v.placa AS vehicle_placa, v.tipo_veiculo AS vehicle_tipo_veiculo,
             v.cor AS vehicle_cor, so.endereco,
             -- Quantos recados a ordem ja tem. O botao da conversa mostra o
             -- numero: botao sem numero nao diz se ha algo para ler, e abrir
             -- uma conversa vazia por engano e o tipo de clique que ensina a
             -- ignorar o botao.
             (SELECT COUNT(*) FROM service_order_mensagens m
               WHERE m.service_order_id = so.id AND m.tenant_id = so.tenant_id) AS mensagens,
             so.data_agendada, so.hora_agendada,
             so.status, so.valor, so.observacoes, so.descricao_problema
      FROM service_orders so
      LEFT JOIN clients c ON c.id = so.client_id AND c.tenant_id = so.tenant_id
      LEFT JOIN vehicles v ON v.id = so.vehicle_id AND v.tenant_id = so.tenant_id
      WHERE so.tenant_id = ${tenantId}
        AND so.installer_id = ${installer.id}
        AND so.data_agendada BETWEEN ${dateFrom} AND ${dateTo}
      ORDER BY so.hora_agendada ASC, so.id ASC
    `

    success(res, {
      installer: { id: Number(installer.id), nome: installer.nome },
      date: dateStr,
      items,
    })
  } catch (e) { next(e) }
})

// ============================================================
// POST /agenda/os/:id/start - instalador inicia OS
// ============================================================
agendaRouter.post('/agenda/os/:id/start', async (req, res, next) => {
  try {
    const id = BigInt(Number(req.params.id))
    const tenantId = BigInt(tid(req))
    const exists = await prisma.service_orders.findFirst({
      where: { id, tenant_id: tenantId },
      select: { id: true, status: true },
    })
    if (!exists) throw errors.notFound('OS não encontrada.')
    // "Iniciar" numa ordem concluida ou cancelada a devolvia para
    // `em_andamento`, de onde ela podia ser concluida de novo. Ver
    // `STATUS_ENCERRADOS` em service-orders.service.ts.
    exigirOrdemAberta(exists, 'iniciar')
    // Ja iniciada: devolve como esta. Regravar `data_inicio` a cada toque
    // apagaria a hora em que o tecnico realmente comecou.
    if (exists.status === 'em_andamento') {
      success(res, await prisma.service_orders.findFirst({ where: { id, tenant_id: tenantId } }), 'OS já estava iniciada.')
      return
    }
    const so = await prisma.service_orders.update({
      where: { id },
      data: { status: 'em_andamento', data_inicio: new Date(), updated_at: new Date() } as Record<string, unknown>,
    })
    success(res, so, 'OS iniciada.')
  } catch (e) { next(e) }
})

// ============================================================
// POST /agenda/os/:id/finish - instalador conclui OS
//
// A conclusao vive em `service-orders.service.concluir`, e nao aqui.
//
// Esta rota tinha a implementacao PROPRIA: gravava assinatura e observacao e
// disparava NPS, enquanto `POST /service-orders/:id/finish` so trocava o
// status. Duas portas para o mesmo ato, com resultados diferentes no banco —
// e nenhuma regra da empresa conferida em nenhuma das duas.
//
// O campo `assinatura` saiu do corpo: assinatura passou a ser IMAGEM, enviada
// em `POST /service-orders/:id/assinatura`. Aqui fica so o NOME de quem
// assinou. Texto digitado no lugar da imagem era o que havia antes, e nao
// provava nada.
// ============================================================
//
// `ativado_em` (a data em que a cobranca comeca) NAO entra aqui, e a ausencia
// e a decisao: esta e a porta do instalador em campo, que conclui no dia em
// que instalou. Datar a ativacao e receber base antiga — ato da gestao, com o
// contrato do cliente na mao. Ver `ativacao-comercial.conferirAtivacaoInformada`.
const finishSchema = z.object({
  observacoes: z.string().optional().nullable(),
  assinatura_nome: z.string().max(150).optional().nullable(),
})

agendaRouter.post('/agenda/os/:id/finish', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const tenantId = tid(req)
    const input = finishSchema.parse(req.body ?? {})
    const so = await concluirOrdem(id, tenantId, input, (orderId) =>
      enfileirarNpsSeAusente(BigInt(tenantId), orderId))
    success(res, so, 'OS concluída.')
  } catch (e) { next(e) }
})

// ============================================================
// GET /agenda?date_from=&date_to=&installer_id=
// ============================================================
agendaRouter.get('/agenda', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const dateFrom = typeof req.query.date_from === 'string' && DATE.safeParse(req.query.date_from).success ? startOfDay(req.query.date_from) : startOfDay(new Date().toISOString().slice(0, 10))
    const dateTo = typeof req.query.date_to === 'string' && DATE.safeParse(req.query.date_to).success ? endOfDay(req.query.date_to) : endOfDay(addDays(dateFrom, 7).toISOString().slice(0, 10))
    const pedido = typeof req.query.installer_id === 'string' && req.query.installer_id ? BigInt(Number(req.query.installer_id)) : null
    // O tecnico ve a agenda DELE, mesmo sem pedir filtro.
    const installerId = await instaladorPermitido(req, pedido)

    const conds: Prisma.Sql[] = [sql`so.tenant_id = ${tenantId}`,
      sql`so.data_agendada BETWEEN ${dateFrom} AND ${dateTo}`]
    if (installerId !== null) conds.push(sql`so.installer_id = ${installerId}`)
    const whereSql = join(conds, ' AND ')

    const items = await prisma.$queryRaw<Array<{
      id: bigint; numero_os: string | null; tipo_servico: string | null;
      installer_id: bigint | null; installer_nome: string | null;
      client_id: bigint | null; client_nome: string | null; client_telefone: string | null;
      vehicle_placa: string | null; vehicle_tipo_veiculo: string | null;
      vehicle_cor: string | null; endereco: string | null; mensagens: bigint;
      data_agendada: Date | null; hora_agendada: string | null;
      status: string; valor: unknown; observacoes: string | null;
    }>>(sql`
      SELECT so.id, so.numero_os, so.tipo_servico,
             so.installer_id, i.nome AS installer_nome,
             so.client_id, c.nome AS client_nome, c.telefone AS client_telefone,
             -- O TIPO e a COR do veiculo viajam junto com a placa porque o
             -- cartao da agenda desenha o veiculo (a forma diz o tipo, a cor
             -- diz a cor cadastrada), como o resto do painel ja fazia. Sem
             -- estas duas colunas o desenho cai no reserva e pinta carro
             -- cinza para tudo -- sem erro nenhum na tela, que e o jeito
             -- mais facil de um dado faltando passar despercebido.
             v.placa AS vehicle_placa, v.tipo_veiculo AS vehicle_tipo_veiculo,
             v.cor AS vehicle_cor, so.endereco,
             -- Quantos recados a ordem ja tem. O botao da conversa mostra o
             -- numero: botao sem numero nao diz se ha algo para ler, e abrir
             -- uma conversa vazia por engano e o tipo de clique que ensina a
             -- ignorar o botao.
             (SELECT COUNT(*) FROM service_order_mensagens m
               WHERE m.service_order_id = so.id AND m.tenant_id = so.tenant_id) AS mensagens,
             so.data_agendada, so.hora_agendada,
             so.status, so.valor, so.observacoes
      FROM service_orders so
      LEFT JOIN installers i ON i.id = so.installer_id AND i.tenant_id = so.tenant_id
      LEFT JOIN clients c ON c.id = so.client_id AND c.tenant_id = so.tenant_id
      LEFT JOIN vehicles v ON v.id = so.vehicle_id AND v.tenant_id = so.tenant_id
      WHERE ${whereSql}
      -- Ordena pelo DIA e depois pela HORA que a tela mostra.
      --
      -- Com data_agendada crua a lista do dia saia fora de ordem: a coluna
      -- guarda timestamp, e ordens do MESMO dia tem horas diferentes dentro
      -- dela (00:00 numa, 14:00 noutra, resto da epoca em que a hora morava
      -- ali). Em 06/10/2026 a agenda do dia 07 abria 17:35, 11:01, 15:30 —
      -- quem monta a rota le a primeira linha como a primeira visita.
      -- A ordem SEM hora fica no fim, que e onde ela pertence: o que ainda nao
      -- tem relogio nao disputa comeco de dia com o que tem.
      -- (Sem crase neste comentario: ele vive dentro de um template literal.)
      ORDER BY DATE(so.data_agendada) ASC, (so.hora_agendada IS NULL) ASC,
               so.hora_agendada ASC, so.id ASC
    `)

    success(res, items)
  } catch (e) { next(e) }
})

// ============================================================
// GET /agenda/week?date=YYYY-MM-DD  (grid 7 dias x instaladores)
// ============================================================
agendaRouter.get('/agenda/week', async (req, res, next) => {
  try {
    const tenantId = BigInt(tid(req))
    const baseDate = typeof req.query.date === 'string' && DATE.safeParse(req.query.date).success
      ? startOfDay(req.query.date)
      : startOfDay(new Date().toISOString().slice(0, 10))
    const weekEnd = endOfDay(addDays(baseDate, 6).toISOString().slice(0, 10))
    // A grade da semana mostra todos os tecnicos; o tecnico ve so a linha dele.
    const soDoTecnico = await instaladorPermitido(req, null)
    const filtroDoTecnico = soDoTecnico === null ? empty : sql`AND so.installer_id = ${soDoTecnico}`

    const grid = await prisma.$queryRaw<Array<{
      installer_id: bigint | null; installer_nome: string | null;
      data_agendada: Date; qtd: bigint;
    }>>`
      SELECT so.installer_id, i.nome AS installer_nome,
             DATE(so.data_agendada) AS data_agendada, COUNT(*) AS qtd
      FROM service_orders so
      LEFT JOIN installers i ON i.id = so.installer_id AND i.tenant_id = so.tenant_id
      WHERE so.tenant_id = ${tenantId}
        AND so.data_agendada BETWEEN ${baseDate} AND ${weekEnd}
        AND so.status NOT IN ('cancelada', 'concluida')
        ${filtroDoTecnico}
      GROUP BY so.installer_id, i.nome, DATE(so.data_agendada)
      -- Ordena pela MESMA expressao do agrupamento. Com so.data_agendada
      -- crua, o PostgreSQL recusa (42803: coluna fora do GROUP BY) — o MariaDB
      -- aceitava, e a grade da semana respondeu 500 desde a troca de banco em
      -- 19/08/2026 ate ser vista em 26/09.
      ORDER BY i.nome ASC, DATE(so.data_agendada) ASC
    `

    // Lista todos instaladores ativos pra mostrar mesmo sem OS
    const installers = await prisma.installers.findMany({
      where: { tenant_id: tenantId, status: 'ativo' },
      select: { id: true, nome: true },
      orderBy: { nome: 'asc' },
    })

    const days = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(baseDate, i)
      return d.toISOString().slice(0, 10)
    })

    success(res, {
      base_date: baseDate.toISOString().slice(0, 10),
      days,
      installers: installers.map((i) => ({ id: Number(i.id), nome: i.nome })),
      grid: grid.map((g) => ({
        installer_id: g.installer_id ? Number(g.installer_id) : null,
        installer_nome: g.installer_nome,
        date: new Date(g.data_agendada).toISOString().slice(0, 10),
        qtd: Number(g.qtd),
      })),
    })
  } catch (e) { next(e) }
})

// ============================================================
// POST /agenda/optimize - reordena OS de um dia/instalador
// ============================================================
const optimizeSchema = z.object({
  date: DATE,
  installer_id: z.union([z.number(), z.string()]),
})

agendaRouter.post('/agenda/optimize', async (req, res, next) => {
  try {
    const input = optimizeSchema.parse(req.body)
    const tenantId = BigInt(tid(req))
    await exigirInstaladorDoTenant(input.installer_id, tenantId)
    // O tecnico organiza a rota DELE, e nao a de um colega.
    const installerId = (await instaladorPermitido(req, BigInt(Number(input.installer_id)))) as bigint
    const dataDe = startOfDay(input.date)
    const dataAte = endOfDay(input.date)

    // Pega OS do dia/instalador, ordena por endereco (alfabetico)
    // A ordenacao alfabetica agrupa por bairro/CEP de forma razoavel
    // sem precisar de geolocalizacao real.
    const orderedSos = await prisma.$queryRaw<Array<{ id: bigint; endereco: string | null; hora_agendada: string | null }>>`
      SELECT id, endereco, hora_agendada FROM service_orders
      WHERE tenant_id = ${tenantId}
        AND installer_id = ${installerId}
        AND data_agendada BETWEEN ${dataDe} AND ${dataAte}
        AND status NOT IN ('cancelada', 'concluida')
      ORDER BY COALESCE(endereco, 'zzz') ASC, id ASC
    `

    // Os horarios do dia sao os COMBINADOS com os clientes: otimizar a rota
    // decide quem fica em cada um, e nao reescreve o relogio. Ver
    // `horarios-da-rota.ts` — era aqui que o sistema "mudava os horarios".
    const horarios = horariosDaRota(orderedSos.map((s) => s.hora_agendada), orderedSos.length)
    const updates: Array<{ id: number; hora: string | null }> = []
    for (let i = 0; i < orderedSos.length; i++) {
      const so = orderedSos[i]
      if (!so) continue
      const hora = horarios[i] ?? null
      await prisma.service_orders.update({
        where: { id: so.id },
        data: { hora_agendada: hora, updated_at: new Date() } as Record<string, unknown>,
      })
      updates.push({ id: Number(so.id), hora })
    }

    success(res, { date: input.date, installer_id: Number(installerId), total: orderedSos.length, updates })
  } catch (e) { next(e) }
})

// ============================================================
// POST /agenda/reorder - reordem manual (drag and drop)
// ============================================================
const reorderSchema = z.object({
  date: DATE,
  installer_id: z.union([z.number(), z.string()]),
  ordered_so_ids: z.array(z.union([z.number(), z.string()])).min(1),
})

agendaRouter.post('/agenda/reorder', async (req, res, next) => {
  try {
    const input = reorderSchema.parse(req.body)
    const tenantId = BigInt(tid(req))
    // A reordenacao ja e escopada pelas OS, mas o instalador vinha do corpo
    // sem dono e voltava ECOADO na resposta. Aceitar id alheio numa rota que
    // se chama "a rota deste instalador" e confirmar que ele existe.
    await exigirInstaladorDoTenant(input.installer_id, tenantId)
    const installerId = (await instaladorPermitido(req, BigInt(Number(input.installer_id)))) as bigint
    const updates: Array<{ id: number; hora: string | null }> = []

    // A rota, na ordem pedida, so com as ordens DESTE instalador. A lista vem
    // do corpo: sem o filtro, "reordenar a rota do Joao" mudava a hora de
    // ordens de qualquer um. Resolver tudo ANTES de gravar e o que permite
    // calcular os horarios olhando a rota inteira.
    const rota: Array<{ id: bigint; hora_agendada: string | null }> = []
    for (const bruto of input.ordered_so_ids) {
      const soId = BigInt(Number(bruto))
      // Ordem ENCERRADA nao entra na rota, do mesmo jeito que em
      // `/agenda/optimize`. A hora de uma ordem concluida e o registro de
      // quando o servico foi feito; a de uma cancelada nao e parada nenhuma.
      // Ate 06/10/2026 so a tela decidia isso, e a tela mandava todas.
      const existente = await prisma.service_orders.findFirst({
        where: {
          id: soId, tenant_id: tenantId, installer_id: installerId,
          status: { notIn: ['cancelada', 'concluida'] },
        },
        select: { id: true, hora_agendada: true },
      })
      if (!existente) continue
      rota.push({ id: existente.id, hora_agendada: existente.hora_agendada })
    }

    // Permutacao, nao reescrita: os horarios combinados do dia ficam, e a nova
    // ordem decide quem atende em cada um. Ver `horarios-da-rota.ts`.
    const horarios = horariosDaRota(rota.map((s) => s.hora_agendada), rota.length)
    for (let i = 0; i < rota.length; i++) {
      const so = rota[i]
      if (!so) continue
      const hora = horarios[i] ?? null
      await prisma.service_orders.update({
        where: { id: so.id },
        data: { hora_agendada: hora, updated_at: new Date() } as Record<string, unknown>,
      })
      updates.push({ id: Number(so.id), hora })
    }

    success(res, { date: input.date, installer_id: Number(input.installer_id), updates })
  } catch (e) { next(e) }
})

// ============================================================
// POST /agenda/confirm-d1 - dispara lembretes WhatsApp pra OS de amanha
// ============================================================
const confirmSchema = z.object({
  date: DATE.optional(),
})

agendaRouter.post('/agenda/confirm-d1', async (req, res, next) => {
  try {
    // Confirmar a D-1 manda WhatsApp aos clientes de TODOS os tecnicos: e
    // trabalho da gestao, e nao de quem esta em campo.
    if (req.auth?.perfil === 'instalador') throw errors.forbidden('A confirmação da vespera e feita pela gestao.')
    const input = confirmSchema.parse(req.body ?? {})
    const tenantId = BigInt(tid(req))

    // Se nao passou date, usa amanha
    let target: string
    if (input.date) {
      target = input.date
    } else {
      const t = new Date(); t.setDate(t.getDate() + 1)
      target = t.toISOString().slice(0, 10)
    }
    const dataDe = startOfDay(target)
    const dataAte = endOfDay(target)

    // OS agendadas naquele dia + telefone do cliente
    const sos = await prisma.$queryRaw<Array<{
      id: bigint; numero_os: string | null; hora_agendada: string | null;
      client_nome: string | null; client_telefone: string | null;
      installer_nome: string | null; endereco: string | null;
    }>>`
      SELECT so.id, so.numero_os, so.hora_agendada,
             c.nome AS client_nome, c.telefone AS client_telefone,
             i.nome AS installer_nome, so.endereco
      FROM service_orders so
      LEFT JOIN clients c ON c.id = so.client_id AND c.tenant_id = so.tenant_id
      LEFT JOIN installers i ON i.id = so.installer_id AND i.tenant_id = so.tenant_id
      WHERE so.tenant_id = ${tenantId}
        AND so.data_agendada BETWEEN ${dataDe} AND ${dataAte}
        AND so.status = 'agendada'
        AND c.telefone IS NOT NULL
    `

    let enfileirados = 0
    for (const so of sos) {
      if (!so.client_telefone) continue
      const numero = so.client_telefone.replace(/\D/g, '')
      const texto = `Olá ${so.client_nome ?? ''}! Lembramos que sua ${so.numero_os ? `OS ${so.numero_os}` : 'visita técnica'} está agendada para amanhã às ${so.hora_agendada ?? '08:00'}.${so.installer_nome ? ` Técnico: ${so.installer_nome}.` : ''}${so.endereco ? ` Local: ${so.endereco}.` : ''} Por favor confirme respondendo SIM ou NAO.`
      await prisma.whatsapp_queue.create({
        data: {
          tenant_id: tenantId,
          numero,
          cliente_nome: so.client_nome ?? null,
          texto,
          status: 'pendente',
          created_at: new Date(),
        },
      })
      enfileirados++
    }

    success(res, { date: target, total_os: sos.length, enfileirados })
  } catch (e) { next(e) }
})
