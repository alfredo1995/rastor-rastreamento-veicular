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
import { parametros } from '../modules/empresa/empresa.parametros.js'

export interface ResultadoDasFaturas {
  tenant_id: number
  geradas: number
  /** Dia de vencimento usado, em ISO curto — o que a tela mostra. */
  vencimento: string | null
  /** Por que nao gerou nada, quando o motivo nao e "nao havia cliente". */
  motivo?: string
  /**
   * Clientes que ESTAVAM elegiveis e ficaram de fora porque a periodicidade
   * deles nao e mensal. Ver `PERIODICIDADE_QUE_SEI_FATURAR`.
   */
  adiados_por_periodicidade?: Record<string, number>
}

/**
 * As periodicidades que este worker sabe transformar em fatura.
 *
 * ─── Por que uma lista de permissao, e nao um `if (anual) pula` ───────
 *
 * A consulta abaixo seleciona por `valor_mensal > 0` e NUNCA leu
 * `clients.periodicidade`. Em producao, 12 dos clientes com valor estao
 * marcados como `anual` — e para eles `valor_mensal` guarda o valor do ANO.
 * A aritmetica confirma: R$ 28.000 / 40 veiculos / 12 = R$ 58,33 por
 * veiculo/mes, que e exatamente o que os clientes de UM veiculo pagam.
 *
 * Gerando mensal para todos, o sistema cobraria DOZE VEZES o devido, todo
 * mes, dos clientes maiores da base. Foi por isso que este worker nasceu
 * desligado.
 *
 * Qual e a regra certa — uma fatura por ano, ou doze de um doze avos — e
 * decisao COMERCIAL, e as duas sao defensaveis. Enquanto ela nao existe, o
 * certo nao e escolher no escuro: e nao gerar, e dizer quem ficou de fora.
 * Silencio aqui custa dinheiro do cliente.
 *
 * Lista de permissao, e nao de bloqueio, pelo motivo de sempre: no dia em que
 * alguem cadastrar `trimestral`, o cliente fica de fora e aparece no relatorio
 * — em vez de ser cobrado como mensal porque ninguem lembrou de acrescentar
 * mais um `if`.
 */
const PERIODICIDADE_QUE_SEI_FATURAR = new Set(['', 'mensal'])

/**
 * O dia do vencimento no mes corrente.
 *
 * Era o dia 10 escrito no codigo, "como sempre foi". Passou a sair de
 * `dia_vencimento_padrao`, que estava no cadastro desde a v6.3.0 e ninguem
 * lia — a empresa configurava o dia 5 e a fatura vencia no 10, todo mes.
 *
 * Quem gera depois do dia do vencimento recebe fatura ja vencida, e isso
 * continua de proposito: a mensalidade daquele mes existe mesmo que a geracao
 * atrase, e a regua depende dessa data para saber ha quanto tempo esta aberta.
 *
 * Preso entre 1 e 28: com 30 ou 31 em fevereiro, o `Date` avanca para marco
 * sozinho e a fatura do mes sai vencendo no mes seguinte.
 */
function vencimentoDoMes(hoje: Date, diaConfigurado: unknown): Date {
  const dia = Math.min(Math.max(Number(diaConfigurado ?? 10), 1), 28)
  return new Date(hoje.getFullYear(), hoje.getMonth(), dia)
}

/**
 * Por que NAO gerar agora, ou `null` para gerar.
 *
 * `manual: true` pula as duas travas de propósito: elas governam a ROTINA que
 * roda sozinha. Quem clicou em "Executar" na tela de Automacoes esta pedindo
 * explicitamente — barrar seria transformar uma preferencia sobre automacao em
 * proibicao de trabalhar.
 */
function motivoParaNaoGerar(
  cfg: Record<string, unknown>, hoje: Date, vencimento: Date, manual: boolean
): string | null {
  if (manual) return null

  if (cfg.gerar_fatura_automatica === false) return 'geracao automatica desligada'

  // Janela de antecedencia: com ela, a fatura nao nasce no dia 1 para ficar
  // trinta dias parada na tela do cliente — cobranca que aparece cedo demais e
  // cobranca que o cliente esquece. Zero desliga a janela.
  const antecedencia = Number(cfg.dias_antecedencia_geracao ?? 0)
  if (antecedencia <= 0) return null

  const abreEm = new Date(vencimento)
  abreEm.setDate(abreEm.getDate() - antecedencia)
  return hoje < abreEm
    ? `ainda fora da janela de ${antecedencia} dia(s) antes do vencimento`
    : null
}

export async function gerarFaturasDoTenant(
  tenantId: number,
  opcoes: { manual?: boolean } = {}
): Promise<ResultadoDasFaturas> {
  const id = BigInt(tenantId)
  const hoje = new Date()
  const inicioDoMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1)

  // QUATRO PARAMETROS QUE ESTAVAM NO CADASTRO E NINGUEM LIA.
  //
  // O mais grave e `dia_vencimento_padrao`: o dia 10 estava escrito aqui, e a
  // guarda `parametros-lidos.test.ts` nao o pegou porque a chave APARECE em
  // `variaveisDaEmpresa` — mencionada, e nao obedecida. A empresa configurava
  // vencimento no dia 5 e a fatura saia no dia 10, todo mes.
  //
  // Serve de licao sobre o limite da guarda: ela prova que alguem sabe que o
  // campo existe, nao que alguem o respeita.
  const cfg = await parametros(tenantId, [
    'gerar_fatura_automatica', 'dias_antecedencia_geracao',
    'dia_vencimento_padrao', 'carencia_primeira_fatura_dias',
  ])

  const vencimento = vencimentoDoMes(hoje, cfg.dia_vencimento_padrao)
  const recusa = motivoParaNaoGerar(cfg, hoje, vencimento, opcoes.manual === true)
  if (recusa) return { tenant_id: tenantId, geradas: 0, vencimento: null, motivo: recusa }

  const clientes = await prisma.$queryRaw<Array<{
    id: bigint; nome: string; valor_mensal: unknown; desconto: unknown;
    cpf_cnpj: string | null; telefone: string | null; created_at: Date | null;
    periodicidade: string | null;
    ja_faturado: bigint;
  }>>`
    SELECT c.id, c.nome, c.valor_mensal, c.desconto, c.cpf_cnpj, c.telefone, c.created_at,
           c.periodicidade,
           (SELECT COUNT(*) FROM invoices i2 WHERE i2.client_id = c.id AND i2.tenant_id = ${id}) AS ja_faturado
    FROM clients c
    WHERE c.tenant_id = ${id} AND c.status = 'ativo' AND c.valor_mensal > 0
      AND c.id NOT IN (
        SELECT inv.client_id FROM invoices inv
        WHERE inv.tenant_id = ${id} AND inv.vencimento >= ${inicioDoMes}
          AND inv.status != 'cancelado'
      )
  `

  const carencia = Number(cfg.carencia_primeira_fatura_dias ?? 0)
  let geradas = 0
  const adiados: Record<string, number> = {}
  for (const c of clientes) {
    const valor = Number(c.valor_mensal ?? 0) - Number(c.desconto ?? 0)
    if (valor <= 0) continue

    // Periodicidade que este worker nao sabe faturar sai daqui SEM cobranca e
    // COM registro. Gerar mensal para um contrato anual cobra doze vezes o
    // devido — e o erro so aparece na fatura do cliente.
    const periodicidade = String(c.periodicidade ?? '').trim().toLowerCase()
    if (!PERIODICIDADE_QUE_SEI_FATURAR.has(periodicidade)) {
      adiados[periodicidade] = (adiados[periodicidade] ?? 0) + 1
      continue
    }

    // CARENCIA DA PRIMEIRA FATURA. Cliente que assinou ontem nao recebe
    // cobranca hoje porque o dia do vencimento chegou: a carencia empurra o
    // vencimento dele para depois. So vale na PRIMEIRA — da segunda em diante
    // ele entra no ciclo normal da empresa.
    let vencimentoDele = vencimento
    if (carencia > 0 && Number(c.ja_faturado) === 0 && c.created_at) {
      const comCarencia = new Date(c.created_at)
      comCarencia.setDate(comCarencia.getDate() + carencia)
      if (comCarencia > vencimento) vencimentoDele = comCarencia
    }

    // Sequencial: sao poucas por mes e o custo de paralelizar nao se paga.
    // eslint-disable-next-line no-await-in-loop
    await prisma.invoices.create({
      data: {
        tenant_id: id,
        client_id: c.id,
        valor,
        vencimento: vencimentoDele,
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

  if (Object.keys(adiados).length > 0) {
    // `warn`, e nao `info`: sao clientes com valor cadastrado que NAO foram
    // cobrados este mes. Passar despercebido e receita que nao entra.
    logger.warn(
      { evento: 'faturas_adiadas_por_periodicidade', tenant_id: tenantId, adiados },
      'clientes com periodicidade nao mensal ficaram sem fatura — regra ainda nao definida'
    )
  }

  return {
    tenant_id: tenantId,
    geradas,
    vencimento: vencimento.toISOString().slice(0, 10),
    ...(Object.keys(adiados).length > 0 ? { adiados_por_periodicidade: adiados } : {}),
  }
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
