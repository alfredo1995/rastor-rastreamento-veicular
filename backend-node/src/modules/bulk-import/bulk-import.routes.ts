import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../../config/database.js'
import { requireAuth } from '../../middleware/auth.js'
import { requireProfile } from '../../middleware/profile.js'
import { success, errors } from '../../core/response.js'
import { ident, placeholders, placeholder, placeholderDeTempo, paraTimestamp } from '../../config/dialeto.js'
import { ehViolacaoDeUnicidade } from '../../config/database.js'
import { mensagemDeDuplicado } from '../../core/registro-duplicado.js'
import { motivoDeDocumentoInvalido } from '../../core/documento.js'

/**
 * O que aparece na coluna de erro, ao lado do numero da linha da planilha.
 *
 * Duplicata merece tratamento proprio porque e o erro MAIS provavel aqui — a
 * planilha vem como o cliente digitou — e porque o texto cru do Prisma para os
 * indices de identidade e ilegivel: ele imprime a expressao do indice inteira,
 * quebrada em pedacos ("upper(regexp_replace(placa::text", "'[^A-Za-z0-9]'::text"...).
 * Quem esta conferindo cem linhas de importacao nao tem o que fazer com isso.
 *
 * Os demais erros continuam saindo como vieram: sao raros, variados, e o texto
 * original e a unica pista.
 */
function motivoDaLinha(err: unknown): string {
  if (ehViolacaoDeUnicidade(err)) return mensagemDeDuplicado(err)
  return err instanceof Error ? err.message : String(err)
}

export const bulkImportRouter = Router()
bulkImportRouter.use('/admin/bulk-import', requireAuth, requireProfile('super_admin'))

/**
 * POST /api/admin/bulk-import - Importa CSV/TSV ja parseado em rows.
 * Body: { tenant_id, entity: 'vehicles'|'clients'|'devices'|'chips', rows, modo? }
 *
 * Verifica duplicatas por placa/cpf_cnpj/imei/iccid.
 * Retorna { imported, updated, skipped, errors, errorDetails }.
 *
 * ─── Por que `chips` completa e os outros nao ─────────────────────────
 * Para veiculo, cliente e rastreador a planilha e de CADASTRO: traz o que
 * ainda nao existe, e achar um duplicado significa que a linha ja foi feita.
 * Pular e o certo.
 *
 * Com chip a situacao e outra. A sincronizacao com a plataforma ja trouxe os
 * chips — ela sabe o ICCID que esta dentro de cada rastreador — mas nao traz
 * o PACOTE DE DADOS, porque nenhum campo do Device carrega MB ou GB (docs/13,
 * 4.1.1). O resultado sao 376 chips cadastrados e sem pacote, e a unica fonte
 * do pacote e uma planilha da operadora. Uma importacao que pula ICCID
 * existente ignoraria essa planilha inteira — cada uma das 376 linhas cairia
 * em `skipped`, e o relatorio diria "concluida" sem ter mudado nada.
 */

const ENTITIES = ['vehicles', 'clients', 'devices', 'chips'] as const
type Entity = (typeof ENTITIES)[number]

/**
 * O que fazer quando a linha ja existe:
 *
 *   completar   preenche so o que esta vazio no banco (default)
 *   substituir  grava o que a planilha traz, por cima do que houver
 *   ignorar     comportamento antigo: encontrou, pula
 *
 * `completar` e o default porque e o unico que nao pode destruir dado: uma
 * planilha com coluna trocada, ou com celulas vazias onde o banco tem valor,
 * nao apaga nada. Quem esta corrigindo cadastro errado pede `substituir` de
 * proposito.
 */
const MODOS = ['completar', 'substituir', 'ignorar'] as const
type Modo = (typeof MODOS)[number]

const importSchema = z.object({
  tenant_id: z.coerce.number().int().positive(),
  entity: z.enum(ENTITIES),
  rows: z.array(z.record(z.unknown())).min(1),
  modo: z.enum(MODOS).default('completar'),
})

const ALLOWED_FIELDS: Record<Entity, readonly string[]> = {
  vehicles: ['placa', 'marca', 'modelo', 'ano', 'ano_fabricacao', 'ano_modelo', 'cor', 'chassi', 'tipo_veiculo', 'combustivel', 'municipio', 'uf', 'renavam', 'status'],
  clients: ['nome', 'cpf_cnpj', 'email', 'telefone', 'endereco', 'cidade', 'estado', 'cep'],
  // `numero_serie` NAO existe em `devices` — a coluna equivalente e
  // `identificador`. Ate 17/09/2026 a planilha oferecia "Nº Série", o valor
  // passava pela lista de permitidos e o INSERT quebrava na coluna
  // inexistente: TODA linha preenchida ali virava erro. Ver `APELIDOS` abaixo.
  devices: ['imei', 'identificador', 'modelo', 'fabricante', 'status'],
  // `pacote_dados` e o motivo desta planilha existir. `linha`, `telefone`,
  // `fornecedor` e `valor` vem junto porque a planilha da operadora costuma
  // trazer tudo na mesma exportacao, e pedir para apagar coluna antes de
  // importar e como se perde linha.
  chips: ['iccid', 'numero', 'linha', 'telefone', 'operadora', 'apn', 'pacote_dados', 'fornecedor', 'valor', 'status'],
}

/**
 * O nome que a PLANILHA usa -> a coluna que existe no banco.
 *
 * A planilha e preenchida por quem opera, e o cabecalho dela vem do fornecedor
 * do equipamento. Renomear a coluna da tela resolveria pela metade: as
 * planilhas ja distribuidas continuariam chegando com o nome antigo, e cada
 * linha viraria erro em vez de importar.
 */
const APELIDOS: Record<string, Record<string, string>> = {
  devices: { numero_serie: 'identificador', serie: 'identificador' },
}

function filterFields(
  row: Record<string, unknown>,
  allowed: readonly string[],
  entity?: string
): Record<string, string> {
  const apelidos = entity ? APELIDOS[entity] ?? {} : {}
  const out: Record<string, string> = {}
  for (const [bruto, v] of Object.entries(row)) {
    const k = apelidos[bruto] ?? bruto
    if (allowed.includes(k) && v !== '' && v !== null && v !== undefined) {
      out[k] = String(v).trim()
    }
  }
  return out
}

interface ImportResult {
  imported: number
  /** Linhas que ja existiam e foram completadas ou substituidas. */
  updated: number
  skipped: number
  errors: number
  errorDetails: Array<{ line: number; message: string }>
}

function resultadoVazio(): ImportResult {
  return { imported: 0, updated: 0, skipped: 0, errors: 0, errorDetails: [] }
}

async function runInsert(table: string, data: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(data)
  // Whitelist de tabelas (vem de ENTITIES) + colunas vem de ALLOWED_FIELDS:
  // ambos validados antes; query fora desses padroes nao chega aqui.
  // `ident` e `placeholders` cuidam da diferenca de sintaxe entre MariaDB e
  // PostgreSQL — ver config/dialeto.ts.
  const sql = `INSERT INTO ${ident(table)} (${cols.map(ident).join(', ')}) VALUES (${placeholders(cols.length)})`
  await prisma.$executeRawUnsafe(sql, ...cols.map((c) => data[c] as never))
}

/** UPDATE por id, com as mesmas garantias de whitelist do runInsert. */
async function runUpdate(table: string, id: bigint, data: Record<string, unknown>): Promise<void> {
  const cols = Object.keys(data)
  if (cols.length === 0) return
  const sets = cols.map((c, i) => `${ident(c)} = ${placeholder(i + 1)}`).join(', ')
  // `updated_at` vai como parametro em UTC, e nao com `NOW()`.
  //
  // As colunas de tempo sao SEM FUSO nos dois bancos, e o container roda em
  // America/Sao_Paulo: `NOW()` grava o relogio LOCAL, enquanto todo o resto do
  // sistema grava UTC. A linha importada ficaria com `updated_at` tres horas
  // deslocado das vizinhas — diferenca que so aparece quando alguem ordena por
  // data e a ordem sai errada.
  const posTempo = cols.length + 1
  const sql = `UPDATE ${ident(table)} SET ${sets}, ${ident('updated_at')} = ${placeholderDeTempo(posTempo)} WHERE ${ident('id')} = ${placeholder(posTempo + 1)}`
  await prisma.$executeRawUnsafe(sql, ...cols.map((c) => data[c] as never), paraTimestamp(new Date()) as never, id as never)
}

/**
 * O que gravar numa linha que ja existe, dado o modo.
 *
 * Em `completar`, "vazio" inclui a string em branco: a sincronizacao grava
 * `''` em campo que a plataforma nao informou, e tratar isso como preenchido
 * deixaria justamente os chips que precisam do pacote de fora.
 */
function camposParaAtualizar(
  existente: Record<string, unknown>,
  daPlanilha: Record<string, string>,
  modo: Modo
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [campo, valor] of Object.entries(daPlanilha)) {
    if (modo === 'substituir') { out[campo] = valor; continue }
    const atual = existente[campo]
    if (atual === null || atual === undefined || String(atual).trim() === '') out[campo] = valor
  }
  return out
}

async function importVehicles(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result = resultadoVazio()
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.vehicles)
      if (!data.placa) { result.skipped++; continue }
      data.placa = String(data.placa).toUpperCase().replace(/[^A-Z0-9]/g, '')

      for (const f of ['ano', 'ano_fabricacao', 'ano_modelo']) {
        if (data[f]) data[f] = String(data[f]).slice(0, 4)
      }
      if (!data.ano && data.ano_fabricacao) data.ano = data.ano_fabricacao
      if (!data.status) data.status = 'ativo'

      const dup = await prisma.vehicles.findFirst({
        where: { placa: String(data.placa), tenant_id: BigInt(tenantId) }, select: { id: true },
      })
      if (dup) { result.skipped++; continue }

      data.tenant_id = BigInt(tenantId)
      await runInsert('vehicles', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: motivoDaLinha(err) })
    }
  }
  return result
}

async function importClients(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result = resultadoVazio()
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.clients)
      if (!data.nome) { result.skipped++; continue }

      if (data.cpf_cnpj) {
        const cpf = String(data.cpf_cnpj).replace(/[^0-9]/g, '')
        data.cpf_cnpj = cpf
        // Documento errado entra calado e so e recusado meses depois, pelo
        // gateway, na hora de cobrar — quando nao ha retentativa que resolva.
        // Numa planilha isso e pior que no formulario: ninguem confere linha a
        // linha depois. Vira erro DA LINHA, com o numero dela, em vez de
        // derrubar o lote.
        const motivo = motivoDeDocumentoInvalido(cpf)
        if (motivo) {
          result.errors++
          result.errorDetails.push({ line, message: `CPF/CNPJ "${String(rows[i]?.cpf_cnpj ?? '')}": ${motivo}` })
          continue
        }
        const dup = await prisma.clients.findFirst({
          where: { cpf_cnpj: cpf, tenant_id: BigInt(tenantId) }, select: { id: true },
        })
        if (dup) { result.skipped++; continue }
      }

      data.tenant_id = BigInt(tenantId)
      data.status = 'ativo'
      await runInsert('clients', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: motivoDaLinha(err) })
    }
  }
  return result
}

async function importDevices(tenantId: number, rows: Array<Record<string, unknown>>): Promise<ImportResult> {
  const result = resultadoVazio()
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string | number | bigint> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.devices, 'devices')
      if (!data.imei) { result.skipped++; continue }
      // So digito, como a placa e o documento logo acima ja faziam — e como o
      // indice unico compara desde 27/08/2026. Sem isto, `860.111...` passaria
      // pela conferencia daqui e seria o BANCO a recusar, gastando uma linha de
      // erro para dizer o que esta busca ja sabia responder.
      data.imei = String(data.imei).replace(/[^0-9]/g, '')
      if (!data.imei) { result.skipped++; continue }

      const dup = await prisma.devices.findFirst({
        where: { imei: String(data.imei), tenant_id: BigInt(tenantId) }, select: { id: true },
      })
      if (dup) { result.skipped++; continue }

      if (!data.status) data.status = 'estoque'
      data.tenant_id = BigInt(tenantId)
      await runInsert('devices', data)
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: motivoDaLinha(err) })
    }
  }
  return result
}

/**
 * Grava numa linha de chip que ja existia. Devolve se algo mudou.
 *
 * O ICCID sai do que se grava: ele e a chave da busca, entao regrava-lo seria
 * escrever o que ja esta la — e, em `substituir`, abriria caminho para uma
 * coluna trocada na planilha reescrever a identidade da linha.
 */
async function completarChip(
  existente: { id: bigint },
  daPlanilha: Record<string, string>,
  modo: Modo
): Promise<boolean> {
  if (modo === 'ignorar') return false
  const { iccid, ...resto } = daPlanilha
  void iccid
  const mudar = camposParaAtualizar(existente as unknown as Record<string, unknown>, resto, modo)
  if (Object.keys(mudar).length === 0) return false
  await runUpdate('chips', existente.id, mudar)
  return true
}

/**
 * Chips: o ICCID identifica a linha, e chip que ja existe e COMPLETADO.
 *
 * Ver a nota no topo do arquivo — e a unica entidade em que a planilha chega
 * depois do cadastro, para trazer o que a plataforma nao sabe informar.
 */
async function importChips(
  tenantId: number,
  rows: Array<Record<string, unknown>>,
  modo: Modo
): Promise<ImportResult> {
  const result = resultadoVazio()
  for (let i = 0; i < rows.length; i++) {
    const line = i + 2
    try {
      const data: Record<string, string> = filterFields(rows[i] ?? {}, ALLOWED_FIELDS.chips)
      if (!data.iccid && !data.numero) { result.skipped++; continue }

      const existente = data.iccid
        ? await prisma.chips.findFirst({ where: { iccid: String(data.iccid), tenant_id: BigInt(tenantId) } })
        : null

      if (existente) {
        const mudou = await completarChip(existente, data, modo)
        if (mudou) result.updated++
        else result.skipped++
        continue
      }

      if (!data.status) data.status = 'disponivel'
      await runInsert('chips', { ...data, tenant_id: BigInt(tenantId) })
      result.imported++
    } catch (err) {
      result.errors++
      result.errorDetails.push({ line, message: motivoDaLinha(err) })
    }
  }
  return result
}

bulkImportRouter.post('/admin/bulk-import', async (req, res, next) => {
  try {
    const input = importSchema.parse(req.body)

    const tenant = await prisma.tenants.findUnique({ where: { id: BigInt(input.tenant_id) }, select: { id: true } })
    if (!tenant) throw errors.notFound('Empresa não encontrada.')

    let result: ImportResult
    switch (input.entity) {
      case 'vehicles': result = await importVehicles(input.tenant_id, input.rows); break
      case 'clients': result = await importClients(input.tenant_id, input.rows); break
      case 'devices': result = await importDevices(input.tenant_id, input.rows); break
      case 'chips': result = await importChips(input.tenant_id, input.rows, input.modo); break
    }

    success(res, result, `Importação de ${input.entity} concluida.`)
  } catch (e) { next(e) }
})

// Reuse Prisma type to silence unused import warning while typing the dynamic insert.
void Prisma
