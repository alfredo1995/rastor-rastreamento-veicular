import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * O CONTRATO ENTRE AS TRES LISTAS DE VARIAVEIS DE AMBIENTE.
 *
 * ─── O defeito que este arquivo existe para pegar ─────────────────────
 *
 * A configuracao do sistema esta declarada em TRES lugares que precisam
 * concordar, e nada os mantinha em dia:
 *
 *   src/config/env.ts        valida e da o valor ao codigo
 *   docker-compose.yml       repassa ao container, ENUMERANDO uma a uma
 *   .env.docker.example      e o que quem instala le para saber o que existe
 *
 * Cada par tem a sua forma de falhar em silencio:
 *
 *   - Variavel no `env.ts` e nao no compose: o container nunca a recebe e o
 *     codigo usa o default. Nada avisa. Foi assim que a secao do agendador
 *     ficou de fora e servidor novo nascia com `sync-cadastros` desligado.
 *
 *   - Variavel no compose e nao no exemplo: quem instala nao descobre que ela
 *     existe. Na auditoria de 21/08/2026 eram DEZESSEIS, entre elas
 *     `DB_PROVIDER`, `PG_USERNAME`, `PG_PASSWORD` e `PG_DATABASE` — as quatro
 *     necessarias para instalar sobre PostgreSQL, que e o banco de producao.
 *     Quem seguisse o exemplo do repositorio subia em MariaDB sem saber que
 *     havia outro caminho.
 *
 * Este teste faz a conferencia que era feita a mao — e que, por isso, nao era
 * feita. Ele nao le o `.env` de ninguem: compara so os TRES arquivos
 * versionados.
 */

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const RAIZ = path.resolve(AQUI, '../../..')

const ler = (p: string) => fs.readFileSync(path.join(RAIZ, p), 'utf8')

/**
 * As chaves que o `env.ts` realmente recebe.
 *
 * Sai do objeto `decrypted`, e nao do schema Zod, porque e ele que liga
 * `process.env` ao schema: uma chave declarada no schema e ausente ali chega
 * sempre como `undefined`, por mais que o ambiente a tenha.
 */
function chavesDoEnvTs(): Set<string> {
  const s = ler('backend-node/src/config/env.ts')
  const bloco = s.slice(s.indexOf('const decrypted = {'), s.indexOf('const parsed ='))
  return new Set([...bloco.matchAll(/^ {2}([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]))
}

/** O que o bloco `environment:` do servico `api` repassa ao container. */
function chavesPassadasPeloCompose(): Set<string> {
  const s = ler('docker-compose.yml')
  const api = s.slice(s.indexOf('  api:'), s.indexOf('  web:'))
  return new Set([...api.matchAll(/^ {6}([A-Z][A-Z0-9_]+):/gm)].map((m) => m[1]))
}

/** Tudo que o compose LE do `.env` da raiz, em qualquer servico. */
function chavesLidasDoEnv(): Set<string> {
  const s = ler('docker-compose.yml')
  return new Set([...s.matchAll(/\$\{([A-Z][A-Z0-9_]+)/g)].map((m) => m[1]))
}

/** O que o molde documenta, incluindo linhas comentadas. */
function chavesDoExemplo(): Set<string> {
  const s = ler('.env.docker.example')
  return new Set([...s.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]))
}

/**
 * Definidas pela propria imagem, nao pelo `.env` — nao precisam estar no molde.
 */
const DEFINIDAS_NA_IMAGEM = new Set(['NODE_ENV', 'PORT'])

describe('contrato de ambiente', () => {
  it('toda variavel validada pelo env.ts e repassada pelo docker-compose', () => {
    const faltando = [...chavesDoEnvTs()]
      .filter((k) => !DEFINIDAS_NA_IMAGEM.has(k))
      .filter((k) => !chavesPassadasPeloCompose().has(k))
      .sort()

    expect(
      faltando,
      'Estas variaveis existem em src/config/env.ts e NAO sao repassadas no bloco\n' +
      '`environment:` do servico `api` do docker-compose.yml. O container nunca as\n' +
      'recebe, e o codigo usa o default em silencio.\n' +
      `Faltando: ${faltando.join(', ')}`
    ).toEqual([])
  })

  it('toda variavel lida do .env pelo compose esta documentada no .env.docker.example', () => {
    const faltando = [...chavesLidasDoEnv()]
      .filter((k) => !chavesDoExemplo().has(k))
      .sort()

    expect(
      faltando,
      'O docker-compose.yml le estas variaveis do .env e o .env.docker.example nao\n' +
      'as menciona. Quem instala seguindo o molde nao descobre que elas existem.\n' +
      `Faltando: ${faltando.join(', ')}`
    ).toEqual([])
  })

  it('o molde nao documenta variavel que ninguem le', () => {
    const lidas = chavesLidasDoEnv()
    const doEnvTs = chavesDoEnvTs()
    const sobrando = [...chavesDoExemplo()]
      .filter((k) => !lidas.has(k) && !doEnvTs.has(k))
      .sort()

    expect(
      sobrando,
      'Estas variaveis estao no .env.docker.example e nao sao lidas por ninguem.\n' +
      'Molde que pede configuracao inutil faz quem instala perder tempo e\n' +
      'desconfiar do resto do arquivo.\n' +
      `Sobrando: ${sobrando.join(', ')}`
    ).toEqual([])
  })

  it('nao ha segredo real no molde versionado', () => {
    const s = ler('.env.docker.example')
    const suspeitas: string[] = []
    for (const linha of s.split('\n')) {
      const m = linha.match(/^([A-Z][A-Z0-9_]+)=(.+)$/)
      if (!m) continue
      const [, chave, valor] = m
      const ehSegredo = /KEY|SECRET|TOKEN|PASSWORD|PASS|DSN/.test(chave)
      // Molde legitimo: vazio, placeholder entre <>, ou instrucao de geracao.
      const ehMolde = valor.trim() === '' || valor.includes('<') || valor.includes('GERAR')
      if (ehSegredo && !ehMolde) suspeitas.push(`${chave}=${valor.slice(0, 12)}...`)
    }
    expect(
      suspeitas,
      'O .env.docker.example e VERSIONADO. Estas linhas parecem ter valor real:\n' +
      suspeitas.join('\n')
    ).toEqual([])
  })

  /**
   * Chave repetida no bloco `environment:` faz o `docker compose` recusar o
   * arquivo INTEIRO — "mapping key already defined" — e a stack nao sobe.
   *
   * Aconteceu em 21/08/2026, ao acrescentar `UPLOADS_DIR` sem reparar que ela
   * ja existia mais abaixo, colada ao volume. O compose so reclama na hora de
   * subir, no servidor, com o deploy ja comecado.
   */
  it('nenhuma variavel repetida no bloco environment do api', () => {
    const s = ler('docker-compose.yml')
    const api = s.slice(s.indexOf('  api:'), s.indexOf('  web:'))
    const vistas = new Map<string, number>()
    for (const m of api.matchAll(/^ {6}([A-Z][A-Z0-9_]+):/gm)) {
      vistas.set(m[1], (vistas.get(m[1]) ?? 0) + 1)
    }
    const repetidas = [...vistas].filter(([, n]) => n > 1).map(([k, n]) => `${k} (${n}x)`).sort()

    expect(
      repetidas,
      'Variavel declarada mais de uma vez no docker-compose.yml. O compose ' +
      'recusa o arquivo inteiro e a stack nao sobe: ' + repetidas.join(', ')
    ).toEqual([])
  })
})
