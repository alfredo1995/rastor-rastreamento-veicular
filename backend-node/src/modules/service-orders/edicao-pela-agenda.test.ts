import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { subirApi, tenantDeTeste, type ApiDeTeste } from '../../test-support/api.js'
import { prisma } from '../../config/database.js'

/**
 * O QUE A AGENDA MANDA QUANDO ALGUEM CLICA EM SALVAR.
 *
 * Tres recusas medidas em producao em 06/10/2026 (empresa de teste 66), todas
 * com a mesma cara para quem usa — "Dados invalidos", sem campo nenhum para
 * corrigir:
 *
 * 1. **Ordem SEM instalador.** O modal da Agenda manda sempre `installer_id`,
 *    e o `<select>` em branco vale `''`. `z.coerce.number()` faz `''` virar 0
 *    e `.positive()` reprova. Resultado: nao havia como marcar a HORA de uma
 *    ordem que ainda nao tinha tecnico — justamente a ordem que mais precisa
 *    ser agendada. O service ja tratava `''` como "limpar o vinculo"
 *    (`coerceFKs`): quem recusava era o schema, antes de chegar la.
 *
 * 2. **`aguardando_peca` era um estado INALCANCAVEL.** O painel conta esse
 *    status no resumo, a lista de Ordens o oferece como filtro, a Agenda o
 *    pinta com cor propria e o app do tecnico tambem — e nenhuma porta da API
 *    conseguia grava-lo. Pior: uma ordem que por acaso estivesse nele nao
 *    podia ser salva nem para corrigir a observacao, porque o modal reenvia o
 *    status atual.
 *
 * 3. **Concluir e cancelar continuam FORA da edicao.** Isto nao e defeito, e a
 *    regra de 16/09/2026: `PUT status: concluida` fechava a ordem sem
 *    check-list, fotos, assinatura, montagem, ativacao da placa nem comissao;
 *    `cancelada` contornava o DELETE. O teste existe para o conserto dos dois
 *    primeiros nao derrubar isto junto.
 */

let api: ApiDeTeste
let tenantA: number
const ordens: bigint[] = []
const instaladores: bigint[] = []

async function clienteDaCasa(): Promise<number> {
  const c = await prisma.clients.findFirst({
    where: { tenant_id: BigInt(tenantA) }, select: { id: true },
  })
  if (!c) throw new Error('semente sem cliente para a empresa de teste')
  return Number(c.id)
}

async function criarInstalador(nome: string): Promise<number> {
  const i = await prisma.installers.create({
    data: {
      tenant_id: BigInt(tenantA), nome, status: 'ativo',
      created_at: new Date(), updated_at: new Date(),
    },
    select: { id: true },
  })
  instaladores.push(i.id)
  return Number(i.id)
}

/** Manutencao de proposito: instalacao exige veiculo e montagem, e nada aqui e sobre isso. */
async function criarOrdem(extra: Record<string, unknown> = {}): Promise<number> {
  const r = await api.post('/api/service-orders', {
    tipo_servico: 'manutencao',
    client_id: await clienteDaCasa(),
    data_agendada: new Date().toISOString().slice(0, 10),
    ...extra,
  })
  expect(r.status, `criar OS devolveu ${r.status}: ${r.texto.slice(0, 200)}`).toBe(201)
  const id = Number(r.json.data.id)
  ordens.push(BigInt(id))
  return id
}

beforeAll(async () => {
  api = await subirApi()
  await api.autenticar()
  tenantA = await tenantDeTeste()
})

afterAll(async () => {
  if (ordens.length) await prisma.service_orders.deleteMany({ where: { id: { in: ordens } } })
  if (instaladores.length) await prisma.installers.deleteMany({ where: { id: { in: instaladores } } })
  await api.encerrar()
})

describe('o corpo que o modal da Agenda manda', () => {
  it('aceita instalador em branco e marca a hora (ordem ainda sem tecnico)', async () => {
    const id = await criarOrdem()

    const r = await api.put(`/api/service-orders/${id}`, {
      data_agendada: new Date().toISOString().slice(0, 10),
      hora_agendada: '09:30',
      installer_id: '',          // <select> vazio: e assim que o HTML manda "nenhum"
      status: 'agendada',
      observacoes: '',
    })
    expect(r.status, `salvar devolveu ${r.status}: ${r.texto.slice(0, 200)}`).toBe(200)

    const depois = await prisma.service_orders.findFirst({
      where: { id: BigInt(id) }, select: { hora_agendada: true, installer_id: true },
    })
    expect(depois?.hora_agendada, 'a hora combinada com o cliente nao foi gravada').toBe('09:30')
    expect(depois?.installer_id, 'instalador em branco deveria ficar sem ninguem').toBeNull()
  })

  it('instalador em branco DESATRIBUI quem estava na ordem', async () => {
    const tecnico = await criarInstalador('TECNICO DA AGENDA')
    const id = await criarOrdem({ installer_id: tecnico })

    const r = await api.put(`/api/service-orders/${id}`, { installer_id: '' })
    expect(r.status).toBe(200)

    const depois = await prisma.service_orders.findFirst({
      where: { id: BigInt(id) }, select: { installer_id: true },
    })
    expect(depois?.installer_id, 'escolher "nenhum" manteve o tecnico anterior').toBeNull()
  })

  it('grava aguardando_peca — o status que o painel conta e ninguem conseguia marcar', async () => {
    const id = await criarOrdem()

    const r = await api.put(`/api/service-orders/${id}`, { status: 'aguardando_peca' })
    expect(r.status, `salvar devolveu ${r.status}: ${r.texto.slice(0, 200)}`).toBe(200)

    const depois = await prisma.service_orders.findFirst({
      where: { id: BigInt(id) }, select: { status: true },
    })
    expect(depois?.status).toBe('aguardando_peca')

    // E, estando nele, a ordem continua editavel: o modal reenvia o status
    // atual, e era isso que travava ate uma correcao de observacao.
    const r2 = await api.put(`/api/service-orders/${id}`, {
      status: 'aguardando_peca', observacoes: 'peca pedida ao fornecedor',
    })
    expect(r2.status, 'ordem parada por peca nao pode ficar impossivel de editar').toBe(200)
  })

  it('continua recusando concluir e cancelar pela edicao', async () => {
    const id = await criarOrdem()
    for (const status of ['concluida', 'cancelada']) {
      const r = await api.put(`/api/service-orders/${id}`, { status })
      expect(r.status, `${status} pela edicao pula check-list, assinatura e ativacao`).toBe(422)
    }
    const depois = await prisma.service_orders.findFirst({
      where: { id: BigInt(id) }, select: { status: true },
    })
    expect(depois?.status).not.toBe('concluida')
    expect(depois?.status).not.toBe('cancelada')
  })
})
