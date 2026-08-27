import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * O SISTEMA PRECISA PODER SER INSTALADO OUTRA VEZ, EM OUTRO LUGAR.
 *
 * ─── Os defeitos que este arquivo existe para pegar ───────────────────
 *
 * Auditoria de 21/08/2026. Nenhum deles quebrava nada aqui; todos quebrariam
 * a SEGUNDA instalacao, e em silencio:
 *
 *  1. `https://painel.rastor.com.br` estava escrito dentro de tres funcoes que
 *     montam link para o CLIENTE FINAL — cobranca, pesquisa de satisfacao e
 *     indicacao. Num servidor novo, de outra empresa, o cliente receberia o
 *     link do painel da primeira. O texto e valido, o link abre, e a pagina
 *     que abre e de outra empresa.
 *
 *  2. Treze dos dezenove deltas de `prisma/sql/` eram MySQL puro (`AFTER`,
 *     `UNSIGNED`, `ADD INDEX`) e quebram no PostgreSQL, que e o banco de
 *     producao. Nada dizia qual era qual — descobriu-se ao rodar.
 *
 *  3. `UPLOADS_DIR` estava escrito como `/app/storage/uploads` — o caminho de
 *     DENTRO do container — em dois modulos. Fora do Docker, os dois
 *     escreviam na raiz do disco.
 *
 * Estes testes leem o codigo-fonte como texto. Sao grosseiros de proposito:
 * a alternativa e conferir a mao, e conferencia a mao nao acontece.
 */

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const RAIZ_BACKEND = path.resolve(AQUI, '../..')
const SRC = path.join(RAIZ_BACKEND, 'src')
const PASTA_SQL = path.join(RAIZ_BACKEND, 'prisma', 'sql')
const PUBLIC = path.resolve(RAIZ_BACKEND, '..', 'public')
const RAIZ_REPO = path.resolve(RAIZ_BACKEND, '..')

function arquivosDe(dir: string, ext: string[], acc: string[] = []): string[] {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entrada.name)
    if (entrada.isDirectory()) arquivosDe(p, ext, acc)
    else if (ext.some((e) => entrada.name.endsWith(e))) acc.push(p)
  }
  return acc
}

/** Codigo que roda em producao — teste e apoio de teste ficam de fora. */
function fontesDeProducao(): string[] {
  return arquivosDe(SRC, ['.ts']).filter(
    (p) => !p.includes('.test.') && !p.includes(`${path.sep}test-support${path.sep}`)
  )
}

/** Remove comentarios: explicar o defeito nao pode ser o defeito. */
function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

const relativo = (p: string) => path.relative(RAIZ_BACKEND, p).replace(/\\/g, '/')

describe('portabilidade do codigo', () => {
  it('nenhum dominio do negocio escrito no codigo de producao', () => {
    // `sms.trackmax.com.br` NAO entra: e a base da API de um fornecedor, como
    // seria `api.stripe.com`, e o proprio servico aceita `url` por tenant.
    const proibido = /https?:\/\/[a-z0-9.-]*\b(rastor\.com\.br|painel\.rastor)/i
    const achados: string[] = []

    for (const arquivo of fontesDeProducao()) {
      const codigo = semComentarios(fs.readFileSync(arquivo, 'utf8'))
      for (const [i, linha] of codigo.split('\n').entries()) {
        if (proibido.test(linha)) achados.push(`${relativo(arquivo)}:${i + 1}  ${linha.trim()}`)
      }
    }

    expect(
      achados,
      'Dominio fixo no codigo. Use `core/url-publica.ts`, que le `APP_URL` do\n' +
      'ambiente — numa segunda instalacao o cliente final receberia link do\n' +
      'painel da PRIMEIRA empresa.\n' + achados.join('\n')
    ).toEqual([])
  })

  it('nenhum caminho absoluto de servidor no codigo de producao', () => {
    const proibido = /['"]\/(opt|home|root|var|etc|app)\//
    const achados: string[] = []

    for (const arquivo of fontesDeProducao()) {
      // `config/env.ts` e o UNICO lugar onde um caminho absoluto e legitimo:
      // ali ele e o valor padrao de uma variavel, declarado num so lugar e
      // sobrescrivel pelo ambiente. E a forma certa; o que se combate e o
      // caminho repetido no meio de um modulo, que ninguem consegue trocar.
      if (relativo(arquivo) === 'src/config/env.ts') continue
      const codigo = semComentarios(fs.readFileSync(arquivo, 'utf8'))
      for (const [i, linha] of codigo.split('\n').entries()) {
        if (proibido.test(linha)) achados.push(`${relativo(arquivo)}:${i + 1}  ${linha.trim()}`)
      }
    }

    expect(
      achados,
      'Caminho absoluto no codigo. Declare a variavel em `config/env.ts` com um\n' +
      'padrao — fora do container, este caminho aponta para a raiz do disco.\n' +
      achados.join('\n')
    ).toEqual([])
  })

  it('todo delta de banco declara a que dialeto serve', () => {
    const semCabecalho: string[] = []
    const pastas = [PASTA_SQL, path.join(PASTA_SQL, 'repetiveis')]

    for (const pasta of pastas) {
      if (!fs.existsSync(pasta)) continue
      for (const nome of fs.readdirSync(pasta).filter((f) => f.endsWith('.sql'))) {
        const conteudo = fs.readFileSync(path.join(pasta, nome), 'utf8')
        if (!/^--\s*dialeto:\s*(postgres|mysql|ambos)\s*$/mi.test(conteudo)) {
          semCabecalho.push(path.relative(RAIZ_BACKEND, path.join(pasta, nome)).replace(/\\/g, '/'))
        }
      }
    }

    expect(
      semCabecalho,
      'Delta sem a primeira linha `-- dialeto: postgres|mysql|ambos`.\n' +
      'Sem ela o migrador nao sabe se o arquivo serve ao banco ativo, e a\n' +
      'instalacao quebra no meio. Ver prisma/migrar.mjs.\n' + semCabecalho.join('\n')
    ).toEqual([])
  })

  it('variavel de ambiente e lida por config/env.ts, e nao por process.env solto', () => {
    const permitido = new Set<string>([
      // O proprio arquivo que le o ambiente, e o unico que pode.
      'src/config/env.ts',
    ])
    const achados: string[] = []

    for (const arquivo of fontesDeProducao()) {
      const rel = relativo(arquivo)
      if (permitido.has(rel)) continue
      const codigo = semComentarios(fs.readFileSync(arquivo, 'utf8'))
      for (const [i, linha] of codigo.split('\n').entries()) {
        if (/process\.env\.[A-Z]/.test(linha)) achados.push(`${rel}:${i + 1}  ${linha.trim()}`)
      }
    }

    expect(
      achados,
      'Leitura direta de `process.env` fora de config/env.ts. Assim a variavel\n' +
      'nao e validada e a API sobe sem ela — o contrato deste sistema e falhar\n' +
      'no boot, nao na primeira requisicao.\n' + achados.join('\n')
    ).toEqual([])
  })

  /**
   * O build do painel e VERSIONADO (o deploy e `git archive`), e o Vite gera
   * nome novo a cada build. Sem faxina, cada publicacao deixa o bundle antigo
   * para tras — no repositorio E no servidor, porque `tar -x` nunca apaga.
   *
   * Em 21/08/2026 eram OITO bundles e um CSS mortos, 6,6 MB, viajando em todo
   * deploy. Nada quebra por causa disso; so cresce.
   */
  it('public/assets tem so o que o index.html referencia', () => {
    if (!fs.existsSync(PUBLIC)) return
    const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8')
    const vivos = new Set([...html.matchAll(/assets\/([A-Za-z0-9._-]+)/g)].map((m) => m[1]))

    const pastaAssets = path.join(PUBLIC, 'assets')
    const mortos = fs.readdirSync(pastaAssets).filter((f) => !vivos.has(f)).sort()

    expect(
      mortos,
      'Sobra de build em public/assets. Nenhum destes e carregado pelo ' +
      'index.html — sao bundles de publicacoes anteriores. ' +
      'Apague-os no repositorio E no servidor (o `tar -x` do deploy nao apaga): ' +
      mortos.join(', ')
    ).toEqual([])
  })

  /**
   * O `index.html` tem de apontar para `/assets/...`, e nao para outro lugar.
   *
   * ─── O defeito, e ele derrubou o painel ───────────────────────────────
   * Em 25/08/2026 o `index.html` publicado apontava para
   * `/Program Files/Git/assets/index-CP0uxxJr.js`. O navegador pedia esse
   * caminho, o nginx nao o encontrava, o **fallback do SPA devolvia o proprio
   * index.html** — com `Content-Type: text/html` — e o modulo nao executava.
   * Tela branca.
   *
   * A causa: `npx vite build --base /` rodado no **Git Bash do Windows**. O
   * MSYS converte o argumento `/` no caminho da instalacao do Git antes de o
   * Vite ve-lo. O `CLAUDE.md` avisa disso desde a v6.0.0 ("precisa
   * `MSYS_NO_PATHCONV=1`"), e mesmo assim aconteceu — quatro commits seguidos
   * publicaram o caminho errado.
   *
   * ─── Por que a guarda vizinha nao pegou ───────────────────────────────
   * Ela procura `assets\/([A-Za-z0-9._-]+)` para saber quais arquivos estao
   * VIVOS. Esse padrao casa dentro de `/Program Files/Git/assets/index-x.js`
   * tao bem quanto em `/assets/index-x.js`: ela conferia o NOME e nunca o
   * caminho. Duas guardas sobre a mesma linha, cada uma cega para o que a
   * outra olha.
   *
   * ─── Por que nao apareceu antes ───────────────────────────────────────
   * O `curl` que eu usei para "conferir o deploy" procurava
   * `assets/index-...` na resposta — o mesmo erro do detector. E o navegador
   * de quem ja tinha o painel aberto servia o bundle do cache. O sintoma so
   * aparece para quem abre a pagina limpa.
   */
  it('o index.html aponta para /assets/, e nao para um caminho de outra maquina', () => {
    if (!fs.existsSync(PUBLIC)) return
    const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8')

    const errados: string[] = []
    for (const m of html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)) {
      const caminho = m[1] ?? ''
      if (!caminho.startsWith('/assets/')) errados.push(caminho)
    }

    expect(
      errados,
      'O index.html aponta para fora de `/assets/`. O navegador recebe o ' +
      'fallback do SPA (text/html) no lugar do bundle e a tela fica BRANCA. ' +
      'Refaca o build com `MSYS_NO_PATHCONV=1 npx vite build --base /` — ou ' +
      'simplesmente `npm run build`, que ja traz a base certa:\n  ' +
      errados.join('\n  ')
    ).toEqual([])
  })

  /**
   * O deploy e `git archive | tar -x`, e `tar -x` NAO APAGA. Delta removido ou
   * renomeado num commit fica no servidor para sempre — e o migrador roda TUDO
   * que encontra na pasta.
   *
   * Aconteceu em 21/08/2026: um repetivel foi renomeado, a versao velha ficou
   * no servidor, e ela recriava a coluna gerada que a nova acabara de converter
   * em comum. So nao quebrou porque a ordem alfabetica pos a velha antes da
   * nova. Sorte, nao desenho.
   *
   * `.manifesto` e a lista que o deploy usa para apagar o que sobrou. Este
   * teste garante que ela nao mente.
   */
  it('o manifesto de deltas corresponde a pasta', () => {
    const manifesto = path.join(PASTA_SQL, '.manifesto')
    expect(fs.existsSync(manifesto), 'prisma/sql/.manifesto nao existe').toBe(true)

    const declarados = new Set(
      fs.readFileSync(manifesto, 'utf8')
        .split(String.fromCharCode(10))
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#'))
    )

    const naPasta = new Set<string>()
    for (const pasta of [PASTA_SQL, path.join(PASTA_SQL, 'repetiveis'), path.join(PASTA_SQL, 'antes-do-push')]) {
      if (!fs.existsSync(pasta)) continue
      const prefixo = path.relative(PASTA_SQL, pasta).split(path.sep).join('/')
      for (const f of fs.readdirSync(pasta).filter((x) => x.endsWith('.sql'))) {
        naPasta.add(prefixo ? `${prefixo}/${f}` : f)
      }
    }

    const faltando = [...naPasta].filter((f) => !declarados.has(f)).sort()
    const sobrando = [...declarados].filter((f) => !naPasta.has(f)).sort()

    expect(
      { faltando, sobrando },
      'prisma/sql/.manifesto divergiu da pasta. O deploy usa esse arquivo para ' +
      'apagar delta orfao do servidor: um nome faltando ali faz o deploy APAGAR ' +
      'um delta valido. Atualize-o ao acrescentar ou renomear arquivo.'
    ).toEqual({ faltando: [], sobrando: [] })
  })

  /**
   * CHAVE ESTRANGEIRA CRIADA POR DELTA COMUM E CHAVE ESTRANGEIRA CONDENADA.
   *
   * Medido em 27/08/2026, no banco de teste, nesta ordem exata:
   *
   *     FKs no banco ............................. 22
   *     npm run db:schema   (= prisma db push)
   *     FKs no banco .............................  3
   *     npm run db:migrar
   *     FKs no banco ............................. 22
   *
   * O `prisma db push` apaga TODA chave estrangeira que o schema Prisma nao
   * declara — e nenhuma destas e declarada la, porque elas existem em SQL cru
   * justamente para carregar o `ON DELETE` certo, que o Prisma nao expressa.
   *
   * Como delta comum o estrago era silencioso e permanente: o push derrubava,
   * `schema_migrations` continuava dizendo "aplicado", e o migrador nunca mais
   * as recriava. E `deploy/vps/deploy.sh` roda o push ANTES do migrador — ou
   * seja, TODO DEPLOY destruia as 19 chaves entregues na v6.8.15, e nada
   * avisava. Producao so estava inteira porque nenhum deploy havia acontecido
   * desde que elas foram criadas a mao.
   *
   * Esta guarda existe porque o erro e facil de repetir: quem precisar da
   * proxima FK vai copiar o delta datado do vizinho, que e o formato de 30 dos
   * 32 arquivos da pasta.
   */
  it('nenhum delta de uma vez so cria chave estrangeira — elas vivem em repetiveis/', () => {
    const culpados: string[] = []
    for (const f of fs.readdirSync(PASTA_SQL).filter((x) => x.endsWith('.sql'))) {
      const bruto = fs.readFileSync(path.join(PASTA_SQL, f), 'utf8')
      // Comentario nao e codigo: os cabecalhos destes arquivos EXPLICAM as
      // chaves, e a explicacao casaria com o padrao.
      if (criaChaveEstrangeira(semComentariosSql(bruto))) culpados.push(f)
    }

    expect(
      culpados,
      'delta de `prisma/sql/` criando FOREIGN KEY. O `prisma db push` do deploy ' +
      'apaga essas chaves e o migrador nao as recria, porque o delta ja consta ' +
      'como aplicado. Mova o arquivo para `prisma/sql/repetiveis/`, que roda ' +
      'DEPOIS do push a cada execucao.'
    ).toEqual([])
  })

  /**
   * A prova de que a guarda acima ENXERGA.
   *
   * Guarda de texto que ninguem exercitou e indistinguivel de guarda
   * satisfeita — foi assim que o byte 0x08 passou tres vezes neste projeto. O
   * padrao e exercitado contra a forma que um humano escreve de verdade: com o
   * `ADD CONSTRAINT` e o `FOREIGN KEY` em LINHAS diferentes, que e como estao
   * os arquivos reais, e com o arquivo em CRLF, que e como este repositorio
   * guarda tudo.
   */
  it('a guarda de chave estrangeira reprova um delta plantado', () => {
    const LF = String.fromCharCode(10)
    const CRLF = String.fromCharCode(13) + String.fromCharCode(10)

    const linhas = [
      'ALTER TABLE service_orders',
      '  ADD CONSTRAINT fk_teste_plantado',
      '  FOREIGN KEY (contract_id) REFERENCES contracts(id) ON DELETE SET NULL;',
    ]
    expect(criaChaveEstrangeira(linhas.join(LF)), 'nao viu FK em varias linhas').toBe(true)
    expect(criaChaveEstrangeira(linhas.join(CRLF)), 'nao viu FK num arquivo CRLF').toBe(true)

    // O cabecalho destes arquivos fala de FK o tempo todo. Se o comentario
    // contasse, os dois repetiveis legitimos apareceriam como culpados e a
    // guarda seria desligada por barulho.
    const soComentario = [
      '-- ALTER TABLE x ADD CONSTRAINT fk_y FOREIGN KEY (z) REFERENCES w(id);',
      'ALTER TABLE vehicles ADD COLUMN sem_placa SMALLINT;',
    ].join(CRLF)
    expect(criaChaveEstrangeira(semComentariosSql(soComentario)), 'acusou um comentario').toBe(false)

    const inocente = 'ALTER TABLE service_orders ADD COLUMN contract_id BIGINT NULL;'
    expect(criaChaveEstrangeira(inocente), 'acusou um ALTER que nao cria FK').toBe(false)
  })

  /**
   * A guarda de dominio fixo cobria SO o backend, e por isso deixou passar
   * quatro no app mobile — `services/api.ts`, `navigation/DrawerNavigator.tsx`,
   * `screens/placeholders.tsx` e `screens/FechamentosScreen.tsx`, cada um com o
   * seu proprio fallback.
   *
   * No mobile isso e pior que no servidor: o app e COMPILADO. Quem trocasse o
   * `app.json` acertaria so os que leem `expoConfig`; os outros viajariam para
   * a loja apontando para o painel da primeira empresa, e a correcao exigiria
   * uma publicacao nova.
   *
   * Os arquivos de configuracao sao a excecao: e neles que o valor DEVE morar,
   * num lugar so, sobrescrivel por quem instala.
   */
  it('nenhum dominio do negocio no frontend nem no app mobile', () => {
    const permitido = new Set([
      // Resolve a URL a partir de `app.json`; o fallback vive aqui, e so aqui.
      'mobile/src/config.ts',
      // Registro de novidades: o texto CITA o dominio como conteudo historico.
      'frontend/src/data/infoUpdates.js',
    ])
    /**
     * O `\b` aqui e a ANCORA de limite de palavra — e ate 23/08/2026 era, por
     * engano, o byte 0x08 (backspace de verdade, invisivel no editor).
     *
     * Escrito com barra, `\b` e ancora; o caractere 0x08 sozinho e um
     * backspace literal, que so casaria com um backspace no texto — coisa que
     * nao existe em codigo-fonte. **Esta verificacao nasceu cega na v6.6.1**,
     * justamente a entrega que a anunciou como "a guarda passou a cobrir
     * `frontend/src` e `mobile/src`". A copia de cima (backend, linha 66) tem
     * a ancora certa e sempre funcionou; ao duplica-la, o byte se perdeu.
     *
     * Nada acusou porque **o sintoma de um teste cego e o mesmo de um teste
     * satisfeito**. Quem revelou foi o ESLint (`no-control-regex`) — e o unico
     * ERRO de lint do projeto, e nao um aviso, por este motivo. Um erro solto
     * no meio de 208 avisos passou dois dias parecendo ruido de fundo.
     *
     * Se mexer nesta linha, confira que o `\b` sao dois caracteres (`\` e
     * `b`), e nao um.
     */
    const proibido = /https?:\/\/[a-z0-9.-]*\b(rastor\.com\.br|painel\.rastor)/i
    const achados: string[] = []

    for (const base of ['frontend/src', 'mobile/src']) {
      const dir = path.join(RAIZ_REPO, base)
      if (!fs.existsSync(dir)) continue
      for (const arquivo of arquivosDe(dir, ['.js', '.jsx', '.ts', '.tsx'])) {
        const rel = path.relative(RAIZ_REPO, arquivo).split(path.sep).join('/')
        if (permitido.has(rel)) continue
        const codigo = semComentarios(fs.readFileSync(arquivo, 'utf8'))
        for (const [i, linha] of codigo.split(String.fromCharCode(10)).entries()) {
          if (proibido.test(linha)) achados.push(`${rel}:${i + 1}  ${linha.trim()}`)
        }
      }
    }

    expect(
      achados,
      'Dominio fixo fora do arquivo de configuracao. No painel use caminho ' +
      'relativo; no app use `src/config.ts`, que le o `app.json`. ' + achados.join(' | ')
    ).toEqual([])
  })
})

/**
 * Tira as linhas de comentario do SQL, com o fim de linha normalizado antes.
 *
 * Separada da `semComentarios` do topo deste arquivo porque aquela apaga
 * comentario de JAVASCRIPT (`//` e blocos), e SQL comenta com `--`. Rodar a
 * de cima sobre um `.sql` nao removeria nada e a guarda leria os cabecalhos
 * como se fossem codigo.
 */
function semComentariosSql(sql: string): string {
  const LF = String.fromCharCode(10)
  const CRLF = String.fromCharCode(13) + String.fromCharCode(10)
  return sql
    .split(CRLF).join(LF)
    .split(LF)
    .filter((l) => !l.trimStart().startsWith('--'))
    .join(LF)
}

/**
 * O SQL cria chave estrangeira?
 *
 * `[\s\S]` e nao `.`: entre o `ADD CONSTRAINT` e o `FOREIGN KEY` ha uma quebra
 * de linha nos arquivos reais, e o `.` do JavaScript recusa terminador de
 * linha. Foi assim que uma guarda deste projeto nasceu cega em 2026-08-26.
 */
function criaChaveEstrangeira(sql: string): boolean {
  return /ADD\s+CONSTRAINT[\s\S]{0,200}?FOREIGN\s+KEY/i.test(sql)
}
