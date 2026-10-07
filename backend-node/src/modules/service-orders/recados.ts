/**
 * OS RECADOS DA ORDEM — o técnico escreve, o escritório responde.
 *
 * ─── O defeito que originou ───────────────────────────────────────────
 *
 * Pedido do dono em 06/10/2026: "tanto na vistoria quanto na conta de técnico,
 * ambos editam a MESMA mensagem. A intenção é o técnico mandar a mensagem dele,
 * e o auditor, admin, supervisor verem a mensagem e conseguirem responder."
 *
 * O que havia era UMA coluna de texto (`service_orders.observacoes`) com duas
 * pessoas digitando dentro. Não era falta de recurso: era PERDA DE DADO em
 * silêncio. O técnico escrevia "aguardando a peça chegar"; o escritório abria o
 * mesmo campo e escrevia a resposta por cima; o recado do técnico sumia sem
 * deixar vestígio, e ninguém ficava sabendo que tinha sumido. Campo único não
 * guarda conversa — guarda a última pessoa que clicou em Salvar.
 *
 * ─── Quem alcança o quê ───────────────────────────────────────────────
 *
 * Nada de controle de acesso mora aqui, de propósito. `/service-orders/:id`
 * inteiro já passa por `soODono(escopoDoTecnico, ...)` nas rotas: o instalador
 * só alcança a ordem DELE, por qualquer sub-rota — e isto é uma sub-rota. Uma
 * segunda checagem aqui seria uma segunda versão da mesma regra, que é
 * exatamente como uma delas acaba ficando para trás (ver
 * `memory/rede-de-baixo-esconde-rede-de-cima`).
 *
 * ─── O nome do autor fica gravado ─────────────────────────────────────
 *
 * Além do `user_id`. Conta de funcionário que sai da empresa é apagada ou
 * renomeada, e o recado precisa continuar dizendo quem o escreveu: a conversa é
 * o registro do que foi combinado em campo, e ela vale justamente depois.
 */
import type { RequestHandler } from 'express'
import { z } from 'zod'
import { prisma } from '../../config/database.js'
import { success, errors } from '../../core/response.js'

const schema = z.object({
  // 2.000 caracteres é recado, não relatório. O limite existe porque este
  // texto é lido num cartão de celular; o que não cabe aqui é anexo ou
  // observação da ordem.
  texto: z.string().trim().min(1, 'Escreva a mensagem.').max(2000),
})

/**
 * A linha do banco como a tela a le — UMA vez, e nao uma em cada rota.
 *
 * `listar` e `criar` montavam este objeto separadamente, campo por campo. Duas
 * copias da mesma resposta e como uma delas fica para tras: a mensagem recem
 * enviada entra na tela pela resposta do POST e as antigas vem do GET, entao um
 * campo esquecido num dos dois lugares faz o balao RECEM criado desenhar
 * diferente do mesmo balao depois de recarregar — e e o tipo de diferenca que
 * se atribui a "cache" em vez de procurar no codigo.
 *
 * `do_tecnico` responde "quem escreveu foi o tecnico de campo?". A tela usa isto
 * para separar os dois lados da conversa, e o PERFIL DO AUTOR e o que decide —
 * nao o perfil de quem esta lendo agora.
 */
function paraTela(m: {
  id: bigint
  user_id: bigint | null
  autor_nome: string | null
  autor_perfil: string | null
  texto: string
  created_at: Date | null
}) {
  return {
    id: Number(m.id),
    user_id: m.user_id == null ? null : Number(m.user_id),
    autor_nome: m.autor_nome,
    autor_perfil: m.autor_perfil,
    texto: m.texto,
    created_at: m.created_at,
    do_tecnico: m.autor_perfil === 'instalador',
  }
}

function tid(req: { auth?: { tenantId: number | null } }): number {
  if (!req.auth?.tenantId) throw errors.forbidden('Tenant não definido.')
  return req.auth.tenantId
}

/** A ordem existe e é desta empresa? Sem isto, recado de ordem inexistente entraria. */
async function exigirOrdem(id: number, tenantId: number): Promise<void> {
  const ordem = await prisma.service_orders.findFirst({
    where: { id: BigInt(id), tenant_id: BigInt(tenantId) },
    select: { id: true },
  })
  if (!ordem) throw errors.notFound('Ordem de serviço não encontrada.')
}

export const listar: RequestHandler = async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = Number(req.params.id)
    await exigirOrdem(id, tenantId)
    const linhas = await prisma.service_order_mensagens.findMany({
      where: { tenant_id: BigInt(tenantId), service_order_id: BigInt(id) },
      orderBy: { id: 'asc' },
    })
    success(res, linhas.map(paraTela))
  } catch (e) { next(e) }
}

export const criar: RequestHandler = async (req, res, next) => {
  try {
    const tenantId = tid(req)
    const id = Number(req.params.id)
    const { texto } = schema.parse(req.body ?? {})
    await exigirOrdem(id, tenantId)
    const criada = await prisma.service_order_mensagens.create({
      data: {
        tenant_id: BigInt(tenantId),
        service_order_id: BigInt(id),
        user_id: req.auth?.userId == null ? null : BigInt(req.auth.userId),
        autor_nome: req.auth?.user?.nome ?? null,
        autor_perfil: req.auth?.perfil ?? null,
        texto,
      },
    })
    success(res, paraTela(criada), 'Mensagem enviada.')
  } catch (e) { next(e) }
}
