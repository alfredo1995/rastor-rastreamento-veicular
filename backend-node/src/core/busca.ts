import { ehPostgres } from '../config/dialeto.js'

/**
 * Filtro de "contem este texto", insensivel a maiusculas nos DOIS bancos.
 *
 * ─── Por que nao basta `{ contains: termo }` ──────────────────────────
 * O `contains` do Prisma vira `LIKE '%termo%'`, e ai os bancos discordam:
 *
 *   MariaDB     collation `_ci` (case-insensitive) — "adilson" acha ADILSON
 *   PostgreSQL  comparacao literal              — "adilson" acha NADA
 *
 * Enquanto a producao era MariaDB isso nunca apareceu. No corte de 19/08/2026
 * a busca de TODAS as listagens passou a exigir a grafia exata, em silencio:
 * a tela nao da erro, so devolve "nenhum resultado" para um nome que existe.
 * E o dado quase todo esta gravado em MAIUSCULAS (o cadastro forca), enquanto
 * gente digita em minusculas — entao o normal passou a ser nao achar.
 *
 * ─── Por que um helper e nao `mode: 'insensitive'` direto ─────────────
 * `mode` so existe no Prisma do PostgreSQL. Os tipos deste projeto vem do
 * cliente do MySQL (ver config/database.ts), entao escrever `mode` direto nao
 * compila — e, se compilasse, quebraria ao voltar para o MariaDB, que nao
 * conhece a opcao. Aqui a escolha e feita uma vez, pelo banco ativo.
 *
 * Uso:  { nome: contem(p.search) }
 */
export function contem(termo: string): { contains: string } {
  return (
    ehPostgres ? { contains: termo, mode: 'insensitive' } : { contains: termo }
  ) as { contains: string }
}
