#!/usr/bin/env node
/**
 * O TETO POR FUNCAO — o que a catraca de avisos nao pega.
 *
 * ─── Por que isto existe ─────────────────────────────────────────────
 *
 * `npm run lint` tem um teto de QUANTIDADE (`--max-warnings`): ele impede a
 * divida crescer em numero. So que uma funcao pode ir de complexidade 10 para
 * 49 sem mexer no contador — continua sendo UM aviso. Foi exatamente o que
 * aconteceu: em 18/09/2026 o handler de `POST /integrations/:id/test` estava
 * com complexidade ciclomatica 49 e 105 linhas, contra um teto declarado de
 * 10 e 50, e a suite ficava verde.
 *
 * Este script afirma sobre o PIOR CASO, e nao sobre a soma. Uma funcao nova
 * pode nascer com 12 (vira aviso, cabe na catraca); nenhuma pode passar dos
 * limites abaixo.
 *
 * ─── Os numeros nao sao a meta, sao a foto ───────────────────────────
 *
 * Eles foram medidos em 18/09/2026 e valem "ninguem piora daqui". A meta
 * continua sendo a do `eslint.config.js` (complexidade 10, 50 linhas, 30
 * statements). Ao refatorar e baixar o pior caso, BAIXE o numero aqui junto —
 * senao o teto deixa de apertar e vira enfeite, que e o mesmo defeito que a
 * catraca de avisos ja teve.
 *
 * ─── Como ler uma falha ──────────────────────────────────────────────
 *
 * A saida diz funcao, arquivo, linha e quanto passou. Duas saidas honestas:
 * quebrar a funcao em partes com nome (foi o que se fez com o `switch` de
 * integracoes: 49 -> 3), ou, quando a complexidade for essencial e nao
 * acidental, justificar com `eslint-disable-next-line` explicando o porque na
 * linha — e ai o pior caso nao muda, porque a regra deixa de reportar.
 */
import { execFileSync } from 'node:child_process'

/** Medido em 18/09/2026. Baixe junto com cada refatoracao. */
const TETO = {
  complexity: 40,             // sync.routes.ts > gravarDispositivo
  'max-lines-per-function': 255, // dashboard.service.ts > snapshot
  // app.ts > createApp. 80 -> 81 em 25/09: `createApp` e uma LISTA de registro
  // de routers (`app.use(...)`), e cresce 1 statement por modulo novo — aqui,
  // o router `marca` (feature de 24/09). E crescimento essencial, nao divida
  // acidental. Se este numero virar tripwire a cada modulo, a saida real e
  // montar os routers por um laco sobre uma lista, e nao subir o teto de novo.
  'max-statements': 81,
}

/** De que jeito cada regra anuncia o numero na mensagem. */
const EXTRAIR = {
  complexity: /complexity of (\d+)/,
  'max-lines-per-function': /too many lines \((\d+)\)/,
  'max-statements': /too many statements \((\d+)\)/,
}

function rodarEslint() {
  // `--format json` sai por stdout; o eslint sai com codigo != 0 quando ha
  // aviso acima do `--max-warnings`, e aqui isso nao interessa — queremos o
  // relatorio, nao o veredito dele.
  try {
    return execFileSync('npx', ['eslint', 'src', '--format', 'json'], {
      encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: process.platform === 'win32',
    })
  } catch (err) {
    if (err.stdout) return err.stdout
    throw err
  }
}

const relatorio = JSON.parse(rodarEslint())

const estouros = []
const piores = {}

for (const arquivo of relatorio) {
  const caminho = arquivo.filePath.split(/[\\/]backend-node[\\/]/).pop() ?? arquivo.filePath
  for (const aviso of arquivo.messages) {
    const regra = aviso.ruleId
    const padrao = EXTRAIR[regra]
    if (!padrao) continue

    const achado = padrao.exec(aviso.message ?? '')
    if (!achado) continue

    const valor = Number(achado[1])
    const ondeMaximo = piores[regra]
    if (!ondeMaximo || valor > ondeMaximo.valor) {
      piores[regra] = { valor, caminho, linha: aviso.line }
    }
    if (valor > TETO[regra]) {
      estouros.push({ regra, valor, teto: TETO[regra], caminho, linha: aviso.line, msg: aviso.message })
    }
  }
}

console.log('teto por funcao — pior caso de cada regra:')
for (const [regra, teto] of Object.entries(TETO)) {
  const p = piores[regra]
  const onde = p ? `${p.caminho}:${p.linha}` : '(nenhuma ocorrencia)'
  const folga = p ? teto - p.valor : teto
  console.log(`  ${regra.padEnd(24)} ${String(p?.valor ?? 0).padStart(4)} / ${teto}   folga ${folga}   ${onde}`)
}

if (estouros.length === 0) {
  console.log('\nok: ninguem passou do teto.')
  process.exit(0)
}

console.error(`\n${estouros.length} funcao(oes) acima do teto:\n`)
for (const e of estouros) {
  console.error(`  ${e.caminho}:${e.linha}`)
  console.error(`    ${e.regra}: ${e.valor} (teto ${e.teto}) — ${e.msg}`)
}
console.error(
  '\nQuebre a funcao em partes com nome, ou justifique com eslint-disable\n' +
  'explicando o porque na linha. Subir o numero em TETO so vale quando a\n' +
  'complexidade for essencial, e com o motivo escrito aqui.'
)
process.exit(1)
