/**
 * Geracao das faturas mensais recorrentes.
 *
 * Estava dentro de `POST /automations/generate-invoices` e so acontecia se
 * alguem clicasse. Como e a mesma regra que o job diario precisa, virou funcao:
 * a rota continua existindo para o disparo manual e chama isto.
 *
 * ─── Por que rodar todo dia, e nao no dia 1 ───────────────────────────
 * A regra nao e "gerar no dia 1": e "todo cliente ativo com mensalidade deve
 * ter uma fatura neste mes". A consulta exclui quem ja tem fatura vencendo
 * dentro do mes corrente, entao rodar de novo no dia seguinte nao duplica —
 * so alcanca quem entrou depois, ou quem ficou de fora porque o servico
 * estava parado no dia 1. Um job mensal que falha uma vez perde o mes inteiro;
 * este se conserta sozinho no dia seguinte.
 *
 * A idempotencia esta na consulta, nao em trava externa. E o que torna seguro
 * o job diario, o clique manual e um reinicio do container conviverem.
 */

import { prisma } from '../config/database.js'
import { logger } from '../utils/logger.js'

export interface ResultadoDasFaturas {
  tenant_id: number
  geradas: number
  /** Dia de vencimento usado, em ISO curto — o que a tela mostra. */
  vencimento: string
}

/**
 * Gera as faturas do mes corrente para uma empresa.
 *
 * Vencimento no dia 10 do mes corrente, como sempre foi. Quem gera depois do
 * dia 10 recebe fatura ja vencida — comportamento herdado, preservado de
 * proposito: a mensalidade daquele mes existe mesmo que a geracao atrase, e a
 * regua de cobranca depende dessa data para saber ha quanto tempo esta aberta.
 */
export async function gerarFaturasDoTenant(tenantId: number): Promise<ResultadoDasFaturas> {
  const id = BigInt(tenantId)
  const hoje = new Date()
  const inicioDoMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  const vencimento = new Date(hoje.getFullYear(), hoje.getMonth(), 10)

  const clientes = await prisma.$queryRaw<Array<{
    id: bigint; nome: string; valor_mensal: unknown; desconto: unknown;
    cpf_cnpj: string | null; telefone: string | null
  }>>`
    SELECT c.id, c.nome, c.valor_mensal, c.desconto, c.cpf_cnpj, c.telefone
    FROM clients c
    WHERE c.tenant_id = ${id} AND c.status = 'ativo' AND c.valor_mensal > 0
      AND c.id NOT IN (
        SELECT inv.client_id FROM invoices inv
        WHERE inv.tenant_id = ${id} AND inv.vencimento >= ${inicioDoMes}
          AND inv.status != 'cancelado'
      )
  `

  let geradas = 0
  for (const c of clientes) {
    const valor = Number(c.valor_mensal ?? 0) - Number(c.desconto ?? 0)
    if (valor <= 0) continue
    // Sequencial: sao poucas por mes e o custo de paralelizar nao se paga.
    // eslint-disable-next-line no-await-in-loop
    await prisma.invoices.create({
      data: {
        tenant_id: id,
        client_id: c.id,
        valor,
        vencimento,
        status: 'pendente',
        cpf_cliente: c.cpf_cnpj,
        telefone_cliente: c.telefone,
        recorrente: 1,
        created_at: new Date(),
        updated_at: new Date(),
      },
    })
    geradas++
  }

  return { tenant_id: tenantId, geradas, vencimento: vencimento.toISOString().slice(0, 10) }
}

/**
 * Roda a geracao para todas as empresas ativas.
 *
 * A lista sai de `tenants` com status ativo: aqui nao da para partir de uma
 * fila, porque o trabalho e justamente descobrir quem ainda NAO tem fatura.
 */
export async function gerarFaturasDeTodosOsTenants(): Promise<ResultadoDasFaturas[]> {
  const empresas = await prisma.tenants.findMany({
    where: { status: 'ativo' },
    select: { id: true },
  })

  const resultados: ResultadoDasFaturas[] = []
  for (const e of empresas) {
    try {
      // eslint-disable-next-line no-await-in-loop
      resultados.push(await gerarFaturasDoTenant(Number(e.id)))
    } catch (err) {
      logger.error({ err, tenant_id: Number(e.id) }, 'faturas recorrentes: empresa falhou')
    }
  }
  return resultados
}
