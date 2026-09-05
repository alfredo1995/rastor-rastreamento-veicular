import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * OS CABECALHOS DE SEGURANCA PRECISAM ALCANCAR O QUE O NAVEGADOR PEDE.
 *
 * ─── O defeito que este arquivo existe para pegar ─────────────────────
 * O vhost do container declarava `X-Content-Type-Options`, `X-Frame-Options`,
 * `Referrer-Policy` e `Permissions-Policy` no nivel `server`, o que da a
 * impressao de valerem para o site inteiro. Nao valiam, por causa de uma regra
 * do nginx que nao perdoa:
 *
 *   "These directives are inherited from the previous configuration level
 *    IF AND ONLY IF there are no add_header directives defined on the
 *    current level."
 *
 * Quatro locations declaravam `add_header` proprio — todas por `Cache-Control`
 * — e com isso DESCARTAVAM os quatro herdados:
 *
 *   location /            o index.html do painel
 *   location /assets/     o bundle do React
 *   location /uploads/    imagem enviada por usuario
 *   location = /sw.js     o service worker
 *
 * O efeito e o inverso do que a configuracao aparentava: o documento do painel
 * ia SEM `X-Frame-Options` (emoldurar o painel e roubar clique passava a ser
 * possivel) e `/uploads/` ia SEM `nosniff` — que e justamente onde ele mais
 * importa, porque e o unico caminho que serve conteudo vindo de fora. Os
 * cabecalhos so chegavam ao que ninguem pede: pagina de erro e `deny all`.
 *
 * ─── Por que um teste, e nao so a correcao ────────────────────────────
 * A correcao (um snippet incluido em cada location) e invisivel: quem
 * acrescentar amanha uma location com `expires` e `add_header Cache-Control`
 * reabre exatamente o mesmo buraco, sem nada quebrar e sem nada avisar. E o
 * tipo de defeito que so aparece quando alguem vai conferir cabecalho a mao —
 * e conferencia a mao nao acontece.
 *
 * Ele afirma sobre a COLHEITA antes do resultado: conta as locations lidas e
 * exige que as quatro conhecidas estejam entre elas. Guarda que varre zero
 * arquivo tem o mesmo verde de guarda satisfeita, e isso ja aconteceu quatro
 * vezes neste projeto.
 */

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const RAIZ = path.resolve(AQUI, '../../..')
const VHOST = path.join(RAIZ, 'docker', 'nginx', 'conf.d', 'rastor.conf')
const SNIPPET = path.join(RAIZ, 'docker', 'nginx', 'conf.d', 'snippets', 'seguranca.conf')

const INCLUDE = 'include /etc/nginx/conf.d/snippets/seguranca.conf;'

/** Uma location do vhost: o cabecalho dela e o corpo, sem comentarios. */
interface Location {
  cabecalho: string
  corpo: string
}

/**
 * Le as locations de um vhost.
 *
 * Sem parser de nginx: as locations deste arquivo nao aninham, entao casar do
 * `{` ate o `}` na coluna da abertura basta. Comentario sai ANTES da busca —
 * uma location comentada nao serve conteudo nenhum, e um `add_header` dentro
 * de comentario nao protege coisa alguma.
 */
function locationsDe(texto: string): Location[] {
  const semComentario = texto
    .split(/\r?\n/)
    .filter((l) => !/^\s*#/.test(l))
    .join('\n')

  const achadas: Location[] = []
  const re = /^(\s*location[^\n{]*)\{([\s\S]*?)^\s*\}/gm
  let m: RegExpExecArray | null
  while ((m = re.exec(semComentario)) !== null) {
    achadas.push({ cabecalho: (m[1] ?? '').trim(), corpo: m[2] ?? '' })
  }
  return achadas
}

const vhost = fs.readFileSync(VHOST, 'utf8')
const snippet = fs.readFileSync(SNIPPET, 'utf8')
const locations = locationsDe(vhost)

describe('a colheita', () => {
  it('leu o vhost e achou as locations', () => {
    expect(locations.length).toBeGreaterThanOrEqual(8)
  })

  it('as quatro que causaram o defeito estao entre as lidas', () => {
    // Se um dia estes nomes mudarem, o teste falha e obriga a reler o vhost —
    // que e melhor do que passar verde sobre um arquivo que ele nao entende
    // mais.
    const alvos = ['location /uploads/ ', 'location = /sw.js ', 'location ~* ^/assets/', 'location /']
    for (const alvo of alvos) {
      const achou = locations.some((l) => (l.cabecalho + ' ').startsWith(alvo))
      expect(achou, `nao achei "${alvo}" no vhost`).toBe(true)
    }
  })
})

describe('cabecalhos de seguranca no vhost do container', () => {
  it('toda location com add_header proprio inclui o snippet', () => {
    const faltando = locations
      .filter((l) => /add_header/.test(l.corpo) && !l.corpo.includes(INCLUDE))
      // `/api/` e a excecao declarada: quem responde ali e o Node, e o helmet
      // ja poe os mesmos cabecalhos. Incluir tambem no proxy mandaria
      // `X-Frame-Options` duplicado, que parte dos navegadores trata como
      // conflito e ignora.
      .filter((l) => !l.cabecalho.startsWith('location /api/'))
      .map((l) => l.cabecalho)

    expect(faltando, `estas locations descartam os cabecalhos herdados: ${faltando.join(', ')}`).toEqual([])
  })

  it('a location que serve o painel inclui o snippet', () => {
    // A mais importante das quatro, afirmada em separado: e o DOCUMENTO, e e
    // sobre ele que CSP e X-Frame-Options agem.
    const painel = locations.find((l) => l.cabecalho.replace(/\s+/g, ' ') === 'location /')
    expect(painel, 'location / sumiu do vhost').toBeDefined()
    expect(painel?.corpo ?? '').toContain(INCLUDE)
  })

  it('a pasta de uploads inclui o snippet', () => {
    // O cabecalho vem sem o `{`, entao a comparacao e EXATA — `startsWith`
    // pegaria tambem `/uploads/payouts/` e `/uploads/ordens/`, que sao os dois
    // blocos de `deny all` e nao servem arquivo nenhum.
    const uploads = locations.find((l) => l.cabecalho.replace(/\s+/g, ' ') === 'location /uploads/')
    expect(uploads, 'location /uploads/ sumiu do vhost').toBeDefined()
    expect(uploads?.corpo ?? '').toContain(INCLUDE)
  })

  it('enxerga uma location que esqueca o include', () => {
    // A prova de que os testes acima nao passam por nao saber olhar. Sem isto,
    // "0 problemas" seria indistinguivel de "nao sei procurar".
    const plantado = [
      '    location /nova/ {',
      '        expires 1h;',
      '        add_header Cache-Control "public";',
      '    }',
      '',
    ].join('\n')

    const achadas = locationsDe(plantado)
    expect(achadas).toHaveLength(1)
    expect(/add_header/.test(achadas[0]?.corpo ?? '')).toBe(true)
    expect((achadas[0]?.corpo ?? '').includes(INCLUDE)).toBe(false)
  })
})

describe('o snippet', () => {
  const linhaDe = (nome: string): string | undefined =>
    snippet.split(/\r?\n/).find((l) => l.trim().startsWith(`add_header ${nome}`))

  it('declara os cinco cabecalhos, sempre', () => {
    for (const h of [
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Permissions-Policy',
      'Content-Security-Policy',
    ]) {
      const linha = linhaDe(h)
      expect(linha, `${h} nao esta no snippet`).toBeDefined()
      // `always` faz valer tambem em 403/404/502 — que e quando parte deles
      // mais serve.
      expect((linha ?? '').trim().endsWith('always;'), `${h} sem "always"`).toBe(true)
    }
  })

  it('a CSP nao devolve com uma mao o que tira com a outra', () => {
    const csp = linhaDe('Content-Security-Policy') ?? ''
    const scriptSrc = /script-src ([^;"]*)/.exec(csp)?.[1] ?? ''
    expect(scriptSrc.trim().length, 'nao achei script-src na CSP').toBeGreaterThan(0)

    // `'unsafe-inline'` ou `'unsafe-eval'` em script-src anulam a politica
    // inteira: com qualquer um dos dois, um script injetado volta a executar e
    // o token em localStorage volta a poder ser levado embora. O build do Vite
    // nao precisa de nenhum dos dois — conferido no bundle de public/assets,
    // que nao tem script inline, `eval` nem `new Function`.
    expect(scriptSrc).not.toContain('unsafe-inline')
    expect(scriptSrc).not.toContain('unsafe-eval')

    // Sem estes dois a politica tem porta dos fundos conhecida: plugin
    // embutido, e `<base>` injetado redirecionando todo caminho relativo.
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("base-uri 'self'")
  })
})
