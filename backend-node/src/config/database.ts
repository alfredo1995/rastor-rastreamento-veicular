import { PrismaClient, Prisma as PrismaMySQL } from '@prisma/client'
import { logger } from '../utils/logger.js'
import { env } from './env.js'

/**
 * PrismaClient singleton.
 *
 * ─── Transicao MariaDB -> PostgreSQL ──────────────────────────────
 * Os dois bancos convivem enquanto a migracao nao e concluida. `DB_PROVIDER`
 * decide qual cliente sobe:
 *
 *   DB_PROVIDER=mysql     (padrao)  -> @prisma/client, le DATABASE_URL
 *   DB_PROVIDER=postgres            -> cliente gerado a partir de
 *                                      prisma/schema.postgres.prisma,
 *                                      le DATABASE_URL_POSTGRES
 *
 * Os dois clientes tem a MESMA superficie: mesmos models, mesmos campos.
 * O tipo `PrismaClient` do MySQL descreve ambos, e por isso o resto do codigo
 * nao precisa saber qual esta ativo.
 *
 * O valor pratico e poder voltar atras: se o corte der problema em producao,
 * troca-se a variavel de ambiente e o sistema volta ao MariaDB, sem deploy.
 */

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }

/**
 * Construtores de SQL do cliente ATIVO — use estes, nunca `Prisma.sql`
 * importado direto de '@prisma/client'.
 *
 * Cada cliente gerado traz o seu proprio construtor, e ele embute a sintaxe de
 * parametro do banco: o do MySQL produz `?`, o do PostgreSQL produz `$1`.
 * Montar a consulta com o construtor de um e executar no outro gera erro de
 * sintaxe no primeiro parametro — foi o que travou praticamente toda listagem
 * na primeira execucao da suite contra o PostgreSQL.
 *
 * Declarados com `let` de proposito: um `export let` do ESM e uma LIGACAO
 * VIVA, entao quem importa enxerga o valor atual e nao uma copia do momento do
 * import. Precisam vir ANTES do `await` que os reatribui, senao a atribuicao
 * cai na zona morta temporal e o modulo nem carrega.
 *
 * Envolver `empty` num Proxy tambem nao funciona: o Prisma inspeciona o objeto
 * `Sql` internamente e um proxy nao passa nessa verificacao.
 *
 * Os TIPOS (`Prisma.Sql`) continuam podendo vir de '@prisma/client': sao
 * identicos nos dois clientes e desaparecem na compilacao.
 */
export let sql = PrismaMySQL.sql
export let join = PrismaMySQL.join
export let raw = PrismaMySQL.raw
export let empty = PrismaMySQL.empty

async function criarCliente(): Promise<PrismaClient> {
  const log: Array<'warn' | 'error'> = env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']

  if (env.DB_PROVIDER === 'postgres') {
    // Import dinamico: o cliente do PostgreSQL so existe depois de
    // `prisma generate --schema prisma/schema.postgres.prisma`, e nao deve
    // ser exigido de quem roda em MariaDB.
    const mod = await import('../../node_modules/.prisma/client-postgres/index.js')
    const Cliente = (mod as { PrismaClient: new (o?: unknown) => unknown }).PrismaClient
    const ns = (mod as unknown as { Prisma: typeof PrismaMySQL }).Prisma
    // Aponta os construtores de SQL para o cliente do PostgreSQL.
    sql = ns.sql; join = ns.join; raw = ns.raw; empty = ns.empty
    logger.info('banco: PostgreSQL')
    return new Cliente({ log }) as PrismaClient
  }

  return new PrismaClient({ log })
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? (await criarCliente())

if (env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma

/**
 * Identifica erro do Prisma pelo CODIGO, sem depender da classe.
 *
 * `e instanceof Prisma.PrismaClientKnownRequestError` nao serve enquanto os
 * dois clientes convivem: o erro vem da classe do cliente ATIVO, e comparar
 * com a classe importada de '@prisma/client' falha silenciosamente quando o
 * ativo e o do PostgreSQL — o erro cai no tratador generico e o usuario recebe
 * "Erro interno do servidor" em vez da mensagem correta.
 *
 * Os codigos sao estaveis e documentados pelo Prisma:
 *   P2002 violacao de restricao unica
 *   P2003 violacao de chave estrangeira
 *   P2025 registro nao encontrado
 */
export function erroPrismaComCodigo(e: unknown, codigo: string): boolean {
  return typeof e === 'object' && e !== null && 'code' in e
    && (e as { code?: unknown }).code === codigo
}

/** Atalho para o caso mais comum: registro duplicado. */
export const ehViolacaoDeUnicidade = (e: unknown): boolean => erroPrismaComCodigo(e, 'P2002')

/**
 * O banco recusou um valor por ser LONGO DEMAIS para a coluna (P2000).
 *
 * Descoberto em 28/08/2026 pelo pior caminho: oito tentativas de cadastrar a
 * chave do Asaas responderam 500 com "Estamos passando por uma instabilidade",
 * e do lado de quem usava parecia que o valor salvava e sumia.
 */
export const ehValorLongoDemais = (e: unknown): boolean => erroPrismaComCodigo(e, 'P2000')

export async function disconnectPrisma(): Promise<void> {
  try {
    await prisma.$disconnect()
  } catch (err) {
    logger.warn({ err }, 'erro ao desconectar Prisma')
  }
}
