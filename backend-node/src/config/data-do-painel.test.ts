/**
 * A DATA QUE APARECIA UM DIA ANTES.
 *
 * Em 03/09/2026, percorrendo o cadastro no painel de producao, montei um
 * conjunto escolhendo 03/09 e o cartao de Montar Veiculo exibiu **02/09**. O
 * banco tinha 03/09: quem errava era so a exibicao.
 *
 * A causa: a API serializa coluna DATE como `2026-09-03T00:00:00.000Z` —
 * meia-noite EM UTC. `toLocaleDateString('pt-BR')` sem fuso explicito mostra
 * esse instante no fuso de quem le, e no Brasil (-3h) ele cai no dia anterior.
 *
 * **E o pior tipo de defeito: nao ha erro, nao ha log, nada quebra.** So uma
 * data um dia atras num documento de instalacao, que confunde quem confere e
 * ninguem liga a fuso horario. Estava em SETE telas ao mesmo tempo, enquanto
 * outras quatro faziam certo — a diferenca vivia em copias soltas do mesmo
 * formatador.
 *
 * Esta suite guarda as duas metades:
 *
 *   1. o COMPORTAMENTO de `dataBr`, importando o arquivo do painel de verdade
 *      (nao uma copia da regra aqui, que divergiria no primeiro ajuste);
 *   2. a VARREDURA: nenhuma tela pode voltar a formatar data sem declarar de
 *      que tipo ela e.
 */
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { semComentarios } from '../test-support/sem-comentarios.js'

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const RAIZ_REPO = path.resolve(AQUI, '../../..')
const PAINEL = path.join(RAIZ_REPO, 'frontend', 'src')

/**
 * O instante que expoe o defeito: meia-noite de 03/09 em UTC.
 *
 * Em qualquer fuso negativo — todo o Brasil — este mesmo instante e o dia 2.
 */
const MEIA_NOITE_UTC = '2026-09-03T00:00:00.000Z'

/** Coluna DATE tambem chega assim, sem hora nenhuma, em algumas rotas. */
const SO_A_DATA = '2026-09-03'

function arquivosDe(dir: string, ext: string[], acc: string[] = []): string[] {
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entrada.name)
    if (entrada.isDirectory()) arquivosDe(p, ext, acc)
    else if (ext.some((e) => entrada.name.endsWith(e))) acc.push(p)
  }
  return acc
}

const relativo = (p: string) => path.relative(RAIZ_REPO, p).split(path.sep).join('/')

/**
 * Onde formatar SEM `timeZone: 'UTC'` esta CERTO, e por que.
 *
 * Todo campo aqui guarda hora de verdade — foi conferido no banco de producao
 * em 03/09/2026, e nao deduzido do schema: `expires_at` veio
 * `2026-09-27 22:37:12`, `respondido_em` e `data_indicacao` vieram
 * `2026-08-28 23:04:5x`. Para instante o fuso de quem le e o CORRETO: um
 * contrato assinado as 22h de 03/09 em Sao Paulo foi assinado no dia 3, e
 * forcar UTC diria dia 4 — o mesmo defeito no sentido contrario.
 *
 * A lista e por ARQUIVO e cobra que a excecao continue verdadeira: arquivo que
 * sai, ou que deixa de formatar data, reprova aqui em vez de virar comentario
 * velho.
 */
const INSTANTES: Record<string, string> = {
  'frontend/src/components/ConversaDaOrdem.jsx':
    'service_order_mensagens.created_at e o INSTANTE em que o recado foi escrito; a faixa de dia ("Hoje", "Ontem") compara com a meia-noite LOCAL de quem le, e forcar UTC jogaria o recado das 22h para o dia seguinte',
  'frontend/src/components/GerarContrato.jsx':
    'contracts.expires_at tem hora (medido: 22:37:12)',
  'frontend/src/pages/AssinarContrato.jsx':
    'contracts.expires_at tem hora',
  'frontend/src/pages/Auditoria.jsx':
    'trilha_de_auditoria: mostra data E hora, no fuso de quem le',
  'frontend/src/pages/Contracts.jsx':
    'new Date() (agora), created_at e assinado_em — todos instantes',
  'frontend/src/pages/Leads.jsx':
    'proxima_acao vem de um input datetime-local: a hora foi escolhida',
  'frontend/src/pages/Referrals.jsx':
    'data_indicacao e o instante da indicacao (medido: 23:04:58)',
  'frontend/src/pages/Tracking.jsx':
    'tracking_events.data_hora e o instante do evento; o agrupamento por dia compara com a meia-noite LOCAL, entao forcar UTC partiria o grupo errado',
  'frontend/src/utils/formatting.js':
    'e a implementacao de dataDoInstanteBr, o formatador de instante',
  'frontend/src/utils/planilha.js':
    'formata um Date que quem exporta construiu; hoje nenhuma tela passa Date',
}

/** Toda formatacao de data do painel, com o arquivo e a linha. */
function formatacoesDeData(): Array<{ arquivo: string; linha: number; codigo: string }> {
  const achados: Array<{ arquivo: string; linha: number; codigo: string }> = []
  for (const caminho of arquivosDe(PAINEL, ['.js', '.jsx'])) {
    const codigo = semComentarios(fs.readFileSync(caminho, 'utf8'))
    for (const [i, linha] of codigo.split(String.fromCharCode(10)).entries()) {
      if (linha.includes('toLocaleDateString')) {
        achados.push({ arquivo: relativo(caminho), linha: i + 1, codigo: linha.trim() })
      }
    }
  }
  return achados
}

const semFusoExplicito = (codigo: string) => !codigo.includes("timeZone: 'UTC'")

describe('data do painel: coluna DATE nao pode aparecer um dia antes', () => {
  it('dataBr mostra o DIA gravado, em qualquer fuso de quem le', async () => {
    const { dataBr } = await import('../../../frontend/src/utils/formatting.js')

    expect(dataBr(MEIA_NOITE_UTC)).toBe('03/09/2026')
    expect(dataBr(SO_A_DATA)).toBe('03/09/2026')
  })

  /**
   * A PROVA DE QUE O FUSO EXPLICITO E O QUE RESOLVE.
   *
   * Nao depende do fuso da maquina que roda a suite — o fuso entra na propria
   * afirmacao. Sem isto, o teste de cima passaria numa maquina em UTC e o
   * defeito continuaria vivo para quem usa o painel no Brasil.
   */
  it('o MESMO instante, lido em Sao Paulo sem forcar o fuso, e o dia ANTERIOR', () => {
    const ingenuo = new Date(MEIA_NOITE_UTC).toLocaleDateString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
    })

    expect(ingenuo).toBe('02/09/2026')
  })

  it('dataDoInstanteBr continua no fuso de quem le — e ali isso e o certo', async () => {
    const { dataDoInstanteBr } = await import('../../../frontend/src/utils/formatting.js')

    // Um contrato assinado as 22h em Sao Paulo (01h do dia seguinte em UTC)
    // pertence ao dia 3. Forcar UTC aqui diria dia 4.
    const vinteEDuasHorasEmSaoPaulo = '2026-09-04T01:00:00.000Z'
    const emUtc = new Date(vinteEDuasHorasEmSaoPaulo).toLocaleDateString('pt-BR', {
      timeZone: 'UTC',
    })

    expect(emUtc).toBe('04/09/2026')
    expect(dataDoInstanteBr(vinteEDuasHorasEmSaoPaulo)).not.toBe(emUtc)
  })

  it('valor vazio nao vira "Invalid Date"', async () => {
    const { dataBr, dataDoInstanteBr } = await import('../../../frontend/src/utils/formatting.js')

    for (const vazio of [null, undefined, '']) {
      expect(dataBr(vazio)).toBe('—')
      expect(dataBr(vazio, '-')).toBe('-')
      expect(dataDoInstanteBr(vazio)).toBe('—')
    }
  })

  /**
   * AFIRMA SOBRE A COLHEITA ANTES DO RESULTADO.
   *
   * Varredura que nao encontra arquivo nenhum tem o mesmo verde de varredura
   * satisfeita — e neste projeto guarda cega ja passou quatro vezes. Aqui:
   * conta as formatacoes achadas e exige que as telas do defeito estejam
   * entre elas.
   */
  it('a varredura enxerga o painel, e distingue os dois casos', () => {
    const achados = formatacoesDeData()
    const arquivos = new Set(achados.map((a) => a.arquivo))

    expect(achados.length).toBeGreaterThan(12)

    // As telas do defeito NAO aparecem mais: elas chamam `dataBr` agora, e nao
    // formatam nada por conta propria. Cobrar a presenca delas aqui foi o meu
    // primeiro erro ao escrever esta guarda — a colheita tem de ser provada
    // pelo que ficou, e nao pelo que a correcao esvaziou.
    for (const conhecido of [
      'frontend/src/utils/formatting.js',
      'frontend/src/pages/Contracts.jsx',
      'frontend/src/pages/Agenda.jsx',
    ]) {
      expect(arquivos, `a varredura perdeu ${conhecido}`).toContain(conhecido)
    }

    // E precisa saber separar: se `semFusoExplicito` estivesse quebrado, um dos
    // dois lados sairia vazio e a guarda ficaria verde sem olhar nada.
    expect(achados.filter((a) => semFusoExplicito(a.codigo)).length).toBeGreaterThan(0)
    expect(achados.filter((a) => !semFusoExplicito(a.codigo)).length).toBeGreaterThan(0)
  })

  it('nenhuma tela formata data sem dizer se e DIA ou INSTANTE', () => {
    const naoDeclarados = formatacoesDeData()
      .filter((a) => semFusoExplicito(a.codigo))
      .filter((a) => !(a.arquivo in INSTANTES))
      .map((a) => `${a.arquivo}:${a.linha}  ${a.codigo}`)

    expect(
      naoDeclarados,
      'Data formatada sem `timeZone: \'UTC\'` num arquivo que nao esta em ' +
      'INSTANTES. Coluna DATE (vencimento, competencia, data_instalacao, ' +
      'data_agendada) aparece UM DIA ANTES no Brasil: use `dataBr` de ' +
      'utils/formatting. Se o campo tem hora de verdade, use ' +
      '`dataDoInstanteBr` e declare o arquivo em INSTANTES com o motivo. ' +
      naoDeclarados.join(' | ')
    ).toEqual([])
  })

  it('nenhuma excecao de INSTANTES esta vencida', () => {
    const porArquivo = new Map<string, boolean>()
    for (const a of formatacoesDeData()) {
      if (semFusoExplicito(a.codigo)) porArquivo.set(a.arquivo, true)
    }

    const vencidas = Object.keys(INSTANTES)
      .filter((arquivo) => !porArquivo.has(arquivo))
      .sort()

    expect(
      vencidas,
      'Arquivo declarado em INSTANTES que nao formata mais data no fuso local. ' +
      'Tire da lista: excecao que sobra depois de o codigo mudar e o comentario ' +
      'velho que manda procurar o que nao ha. ' + vencidas.join(', ')
    ).toEqual([])
  })

  /**
   * A guarda enxerga o defeito? Com o trecho exato de 03/09/2026 plantado num
   * arquivo NAO declarado, ela precisa acusar.
   */
  it('acusa o defeito original quando ele volta', () => {
    const defeito =
      "{item.data_instalacao ? new Date(item.data_instalacao).toLocaleDateString('pt-BR') : '-'}"

    expect(defeito.includes('toLocaleDateString')).toBe(true)
    expect(semFusoExplicito(defeito)).toBe(true)
    expect('frontend/src/pages/VehicleAssembly.jsx' in INSTANTES).toBe(false)
  })

  /**
   * As quatro telas que faziam certo mantinham cada uma a SUA copia de
   * `dataBr`. Foi por serem copias que as outras sete puderam divergir.
   */
  it('o formatador vive num lugar so', () => {
    const copias: string[] = []
    for (const caminho of arquivosDe(PAINEL, ['.js', '.jsx'])) {
      const rel = relativo(caminho)
      if (rel === 'frontend/src/utils/formatting.js') continue
      const codigo = semComentarios(fs.readFileSync(caminho, 'utf8'))
      if (/const\s+(dataBr|dataDoInstanteBr)\s*=/.test(codigo)) copias.push(rel)
    }

    expect(
      copias,
      'Copia local de dataBr. Importe de utils/formatting: eram quatro copias, ' +
      'e as telas que nao tinham copia nenhuma mostravam a data um dia antes. ' +
      copias.join(', ')
    ).toEqual([])
  })
})
