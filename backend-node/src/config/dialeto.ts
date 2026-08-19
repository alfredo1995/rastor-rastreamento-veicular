import { env } from './env.js'
import type { Prisma } from '@prisma/client'
import { raw } from './database.js'

/**
 * As poucas diferencas de sintaxe entre MariaDB e PostgreSQL.
 *
 * ─── Por que este arquivo existe ──────────────────────────────────────
 * Quase todo o sistema fala com o banco pelo Prisma, que ja resolve dialeto
 * sozinho, e as consultas cruas usam os construtores `sql`/`join` do cliente
 * ATIVO (ver config/database.ts), que embutem a sintaxe de parametro certa.
 *
 * Sobram tres lugares que montam SQL como texto porque a lista de colunas so
 * se conhece em tempo de execucao: a gravacao de posicoes, a importacao por
 * planilha e o importador de plataformas. Nesses, dialeto e responsabilidade
 * de quem escreve — e ficou em MySQL puro: crase para identificador, `?` para
 * parametro e `ON DUPLICATE KEY UPDATE`. Rodando a suite contra PostgreSQL,
 * exatamente esses dois modulos falham e o resto passa.
 *
 * Em vez de um `if` solto em cada um, as diferencas ficam aqui, nomeadas.
 */

export const ehPostgres = env.DB_PROVIDER === 'postgres'

/**
 * Nome de tabela ou coluna, citado como o banco espera.
 *
 * MariaDB usa crase, PostgreSQL usa aspas duplas. O nome NAO pode vir de fora:
 * quem chama passa valor de whitelist. A checagem aqui e a ultima linha, para
 * o caso de alguem esquecer disso um dia.
 */
export function ident(nome: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(nome)) {
    throw new Error(`identificador invalido em SQL: ${nome}`)
  }
  return ehPostgres ? `"${nome}"` : `\`${nome}\``
}

/**
 * `$1, $2, ...` no PostgreSQL; `?, ?, ...` no MariaDB.
 *
 * `inicio` e o numero do primeiro parametro (base 1) e so importa no
 * PostgreSQL, onde a numeracao e continua na consulta inteira — por isso quem
 * monta VALUES em bloco precisa ir somando.
 */
export function placeholders(quantos: number, inicio = 1): string {
  if (!ehPostgres) return Array.from({ length: quantos }, () => '?').join(', ')
  return Array.from({ length: quantos }, (_, i) => `$${inicio + i}`).join(', ')
}

/**
 * Parametro que carrega data/hora.
 *
 * O valor viaja como TEXTO em UTC (ver `paraTimestamp`), e o PostgreSQL nao
 * converte texto para `timestamp` sozinho num INSERT: recusa com
 * "column is of type timestamp but expression is of type text". O cast
 * explicito resolve. O MariaDB aceita o texto direto e nao tem sintaxe `::`.
 */
export function placeholderDeTempo(posicao: number): string {
  return ehPostgres ? `$${posicao}::timestamp` : '?'
}

/** Um parametro so, na posicao pedida. */
export function placeholder(posicao: number): string {
  return ehPostgres ? `$${posicao}` : '?'
}

/**
 * A clausula de "inserir ou atualizar" de cada banco.
 *
 * MariaDB     ON DUPLICATE KEY UPDATE col = VALUES(col)
 * PostgreSQL  ON CONFLICT (chave) DO UPDATE SET col = EXCLUDED.col
 *
 * `chaveDeConflito` so e usada no PostgreSQL, que exige saber sobre qual
 * restricao unica o conflito acontece; o MariaDB descobre sozinho.
 */
export function inserirOuAtualizar(colunas: string[], chaveDeConflito: string[]): string {
  if (ehPostgres) {
    const sets = colunas.map((c) => `${ident(c)} = EXCLUDED.${ident(c)}`).join(', ')
    return `ON CONFLICT (${chaveDeConflito.map(ident).join(', ')}) DO UPDATE SET ${sets}`
  }
  const sets = colunas.map((c) => `${ident(c)} = VALUES(${ident(c)})`).join(', ')
  return `ON DUPLICATE KEY UPDATE ${sets}`
}

/** Trecho literal de SQL, ja no formato que o cliente ativo aceita. */
export function literal(texto: string): Prisma.Sql {
  return raw(texto)
}

/**
 * Data/hora para parametro de SQL cru.
 *
 * As colunas de tempo dos dois bancos sao SEM FUSO (`datetime(3)` no MariaDB,
 * `timestamp(3) without time zone` no PostgreSQL): elas guardam um relogio de
 * parede, nao um instante. Passar um `Date` do JavaScript direto deixa a
 * conversao com o driver — e o do PostgreSQL escreve a hora LOCAL do processo.
 * Num servidor em America/Sao_Paulo, a posicao das 10:30Z virava 07:30 no
 * banco, e voltava lida como 07:30Z: tres horas a menos, em silencio.
 *
 * Enviando o texto ja em UTC, os dois bancos guardam exatamente o que se
 * mandou, e a leitura devolve o mesmo instante.
 */
export function paraTimestamp(d: Date): string {
  return d.toISOString().replace('T', ' ').replace('Z', '')
}
