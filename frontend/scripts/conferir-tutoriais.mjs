/**
 * Confere o catalogo de tutoriais em video contra o codigo e contra o git.
 *
 * ─── O defeito que este script existe para impedir ────────────────────
 *
 * Video envelhece SOZINHO. A tela muda, o video continua no ar, e o tutorial
 * passa a ensinar com confianca um caminho que nao existe mais — o que e pior
 * do que nao ter tutorial nenhum, porque o usuario confia no que assistiu. E
 * exatamente assim que quase todo tutorial em video de sistema interno morre
 * em um ano: ninguem tem como saber que ele ficou errado.
 *
 * O git sabe. Cada item do catalogo declara QUAIS paginas ele mostra e a data
 * em que essas paginas estavam quando o video foi gravado; aqui a data e
 * comparada com `git log -1` de cada pagina. Se a tela mudou depois, o video
 * esta desatualizado e isto reprova, dizendo qual.
 *
 * Confere tambem o que so aparece quando se olha o conjunto:
 *   - rota declarada que nao existe no `App.jsx` (erro de digitacao no slug);
 *   - pagina declarada que nao existe mais no disco (tela renomeada);
 *   - perfil que nao existe no sistema;
 *   - slug repetido;
 *   - arquivo de video que o catalogo promete e que nao esta na pasta local
 *     de trabalho (aviso, nao erro: em producao ele vive no volume);
 *   - peso total acima do teto — a conta do 4G da oficina, nao a do escritorio.
 *
 * ─── Estado em 23/09/2026 ─────────────────────────────────────────────
 *
 * O catalogo existe e NENHUM video foi gravado: o dono pediu para preparar e
 * nao implementar. Neste estado o script informa o que falta e sai com 0 —
 * catalogo sem video nao e defeito, e ainda nao ha nada no ar para mentir.
 *
 * Uso, de `frontend/`:
 *   npm run conferir:tutoriais
 *   npm run conferir:tutoriais -- --estrito   # sem video gravado tambem reprova
 */

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TUTORIAIS, TETO_DE_PESO_MB } from '../src/tutoriais/catalogo.js'

const AQUI = dirname(fileURLToPath(import.meta.url))
const FRONTEND = resolve(AQUI, '..')
const RAIZ = resolve(FRONTEND, '..')
const APP_JSX = join(FRONTEND, 'src/App.jsx')
/** Onde os videos ficam na maquina de trabalho, se alguem tiver copiado. */
const PASTA_LOCAL = join(RAIZ, 'midia/tutoriais')

const estrito = process.argv.includes('--estrito')

/** Perfis que o sistema realmente tem (ver `CLAUDE.md` e `middleware/profile.ts`). */
const PERFIS = new Set([
  'super_admin', 'admin', 'financeiro', 'supervisor', 'vendedor', 'instalador', 'suporte',
])

const erros = []
const avisos = []

function dataDoUltimoCommit(caminhoRelativo) {
  try {
    const saida = execFileSync(
      'git',
      ['log', '-1', '--format=%cd', '--date=short', '--', caminhoRelativo],
      { cwd: RAIZ, encoding: 'utf8' },
    ).trim()
    return saida || null
  } catch {
    return null
  }
}

const rotasDoApp = new Set()
if (existsSync(APP_JSX)) {
  const app = readFileSync(APP_JSX, 'utf8')
  for (const m of app.matchAll(/path="([^"]+)"/g)) rotasDoApp.add(m[1].startsWith('/') ? m[1] : `/${m[1]}`)
  rotasDoApp.add('/')
} else {
  avisos.push('App.jsx nao encontrado — as rotas nao foram conferidas.')
}

const vistos = new Set()
let pesoTotal = 0
const desatualizados = []
const semArquivo = []

for (const t of TUTORIAIS) {
  const onde = `${t.slug}`

  if (vistos.has(t.slug)) erros.push(`${onde}: slug repetido no catalogo.`)
  vistos.add(t.slug)

  if (rotasDoApp.size && !rotasDoApp.has(t.rota)) {
    erros.push(`${onde}: rota "${t.rota}" nao existe no App.jsx.`)
  }

  for (const p of t.perfis) {
    if (!PERFIS.has(p)) erros.push(`${onde}: perfil "${p}" nao existe no sistema.`)
  }

  if (!t.paginas?.length) {
    erros.push(`${onde}: nao declara nenhuma pagina em "paginas" — a guarda de envelhecimento fica cega.`)
    continue
  }

  for (const pagina of t.paginas) {
    if (!existsSync(join(RAIZ, pagina))) {
      erros.push(`${onde}: a pagina "${pagina}" nao existe mais (tela renomeada ou removida?).`)
      continue
    }
    const mudouEm = dataDoUltimoCommit(pagina)
    if (!mudouEm) {
      avisos.push(`${onde}: nao consegui ler a data de "${pagina}" no git.`)
      continue
    }
    if (mudouEm > t.telaMudouEm) {
      desatualizados.push({ slug: t.slug, pagina, mudouEm, carimbo: t.telaMudouEm, gravado: Boolean(t.arquivo) })
    }
  }

  if (!t.arquivo) {
    semArquivo.push(t.slug)
    continue
  }

  if (existsSync(PASTA_LOCAL)) {
    const caminho = join(PASTA_LOCAL, t.arquivo)
    if (!existsSync(caminho)) {
      avisos.push(`${onde}: "${t.arquivo}" nao esta em midia/tutoriais/ (em producao ele vive no volume).`)
    } else {
      const mb = statSync(caminho).size / 1024 / 1024
      pesoTotal += mb
      if (mb > 5) avisos.push(`${onde}: ${mb.toFixed(1)} MB — acima dos 5 MB por video (4G da oficina).`)
    }
  }
}

if (existsSync(PASTA_LOCAL) && pesoTotal > TETO_DE_PESO_MB) {
  erros.push(`peso total ${pesoTotal.toFixed(1)} MB acima do teto de ${TETO_DE_PESO_MB} MB.`)
}

// ─── Relatorio ────────────────────────────────────────────────────────

console.log('CATALOGO DE TUTORIAIS EM VIDEO\n')
console.log(`  itens no catalogo ............. ${TUTORIAIS.length}`)
console.log(`  gravados ...................... ${TUTORIAIS.length - semArquivo.length}`)
console.log(`  abrem sozinhos (1a visita) .... ${TUTORIAIS.filter((t) => t.abreSozinho).length}`)
if (existsSync(PASTA_LOCAL)) console.log(`  peso local .................... ${pesoTotal.toFixed(1)} MB de ${TETO_DE_PESO_MB} MB`)

if (semArquivo.length) {
  console.log(`\n  ainda por gravar (${semArquivo.length}):`)
  for (const s of semArquivo) console.log(`    ${s}`)
}

if (desatualizados.length) {
  console.log('\n  TELA MUDOU DEPOIS DO CARIMBO:')
  for (const d of desatualizados) {
    const marca = d.gravado ? 'VIDEO DESATUALIZADO' : 'so o carimbo (video nao existe)'
    console.log(`    ${d.slug}: ${d.pagina} mudou em ${d.mudouEm}, carimbo diz ${d.carimbo} — ${marca}`)
  }
  console.log('\n    Conserto: reveja o video; se continua verdadeiro, carimbe a data nova em')
  console.log('    `telaMudouEm`. Se nao, regrave e suba o -vN do nome do arquivo.')
}

for (const a of avisos) console.log(`\n  aviso: ${a}`)
for (const e of erros) console.log(`\n  ERRO: ${e}`)

// Video GRAVADO com tela mais nova e defeito; carimbo velho sem video ainda
// nao mente para ninguem — no modo estrito, os dois reprovam.
const desatualizadosQueImportam = desatualizados.filter((d) => d.gravado || estrito)

if (erros.length || desatualizadosQueImportam.length) {
  console.log(`\nREPROVADO: ${erros.length} erro(s), ${desatualizadosQueImportam.length} tutorial(is) desatualizado(s).`)
  process.exit(1)
}

console.log('\nOK: catalogo coerente com o codigo.')
if (semArquivo.length === TUTORIAIS.length) {
  console.log('    (nenhum video gravado ainda — preparado em 23/09/2026, sem implementar)')
}
