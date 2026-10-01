#!/usr/bin/env node
/**
 * VISTORIA DO PADRÃO DE UI — tela por tela, medido no código.
 *
 * O padrão foi aprovado em 30/09/2026 e aplicado ao longo de 01/10. Esta
 * varredura existe porque "já apliquei em tudo" é afirmação que envelhece: a
 * cada tela nova, e a cada tela que alguém edita, ela pode deixar de ser
 * verdade — e ninguém percebe, porque nada quebra.
 *
 * O que ela mede, e por que cada item está aqui:
 *
 *   cabecalho   <PageHeader> com ícone, e não um <h1> solto. O <h1> não tem
 *               ícone nem subtítulo, e some no meio da página.
 *   tabela      <table> na tela. Tabela rola para o lado no celular, e a
 *               coluna que importa costuma ser a última.
 *   cartao      ios-card (ou CrudPage, que já entrega cartão).
 *   chip        pílula colorida por tipo de informação.
 *   borda       borderLeft 4px na cor do status.
 *   vazio       estado vazio com ícone grande, nunca tabela vazia nem "0" cru.
 *   secoes      formulário agrupado (ios-list-header / prop `secao`).
 *   letra       LETRA fazendo papel de ícone em botão (o defeito que o dono
 *               apontou três vezes em 01/10).
 *   quebra      cabeçalho flex com botão e SEM flexWrap: o botão sai pela
 *               direita da tela no celular.
 *
 * Nem toda tela precisa de tudo: uma tela só de formulário não tem lista, e o
 * portal público não usa o padrão do painel. Por isso o relatório separa
 * ESPERADO de ausente, e a nota final só conta o que se aplica.
 *
 * Uso: npm run vistoria:ui          (relatório completo)
 *      npm run vistoria:ui -- --só-falhas
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..')
const dirPaginas = join(raiz, 'src/pages')

/**
 * Telas que NÃO seguem o padrão do painel, de propósito.
 *
 * As públicas são vistas pelo CLIENTE FINAL, sem menu e sem sessão: ali o
 * desenho é outro (uma coluna, marca da empresa, sem cabeçalho de painel).
 * Listá-las aqui é a diferença entre uma vistoria útil e uma lista com nove
 * alarmes falsos que ninguém lê.
 */
const FORA_DO_PADRAO = new Set([
  'Login.jsx',
  'AssinarContrato.jsx',
  'ConferirContrato.jsx',
  'FaturaPublica.jsx',
  'NpsRespond.jsx',
  'ReferralLanding.jsx',
  'AdminDashboard.jsx',   // só redireciona por perfil
  'ApiDocs.jsx',          // documentação de API: é um documento, não uma tela de dados
])

/**
 * Telas cuja lista é FIXA — ela nunca chega vazia, então cobrar estado vazio
 * delas é cobrar um caso que não existe. Automações tem doze ações escritas no
 * código; Integrações, cinco cartões.
 */
const LISTA_FIXA = new Set(['Automations.jsx', 'Integrations.jsx'])

/**
 * Onde a TABELA é o formato certo, e trocá-la por cartão pioraria.
 *
 * `Migration` mostra uma amostra crua de OUTRO banco, com colunas que só se
 * conhecem em tempo de execução — é uma planilha de inspeção, não uma lista de
 * registros do RASTOR. Em cartão, oito colunas anônimas viram oito linhas de
 * "coluna: valor" sem hierarquia nenhuma. A rolagem ali já é contida
 * (`overflow: auto` com altura máxima), então não há coluna fora de alcance.
 */
const TABELA_LEGITIMA = new Set(['Migration.jsx'])

const arquivos = readdirSync(dirPaginas).filter((f) => f.endsWith('.jsx')).sort()

/** Um <table> dentro de template string é HTML GERADO (contrato, export), não tela. */
function tabelasDeTela(txt) {
  const semTemplates = txt.replace(/`[^`]*`/gs, '``')
  return (semTemplates.match(/<table/g) || []).length
}

/**
 * Botão cujo conteúdo é 1–2 letras maiúsculas: letra fazendo papel de ícone.
 *
 * `rotulo:` só conta quando o arquivo declara `rowActions` — a mesma chave é
 * usada para COLUNA de planilha (`{ chave: 'ip', rotulo: 'IP' }`), e contar
 * aquilo acusava a Auditoria de ter um botão "IP" que não existe. Guarda que
 * aponta o que está certo é pior que guarda nenhuma: ensina a ignorar a lista.
 */
function letrasComoIcone(txt) {
  const achados = []
  for (const m of txt.matchAll(/>([A-Z]{1,2}|\$|@)<\/button>/g)) achados.push(m[1])
  if (/rowActions/.test(txt)) {
    for (const m of txt.matchAll(/rotulo:\s*'([A-Z]{1,2}|\$|@)'/g)) achados.push(m[1])
  }
  return achados
}

/**
 * Cabeçalho flex com botão e sem flexWrap — o botão não desce, ele some.
 *
 * O `flexWrap` pode estar numa linha SEGUINTE do mesmo objeto de estilo, e
 * olhar só a linha do `space-between` acusava cinco cabeçalhos que já estavam
 * certos. O objeto termina no `}}`; é até lá que vale procurar.
 */
function cabecalhosSemQuebra(txt) {
  const linhas = txt.split('\n')
  let n = 0
  linhas.forEach((l, i) => {
    if (!l.includes("justifyContent: 'space-between'")) return
    const corpo = []
    for (let j = i; j < Math.min(linhas.length, i + 12); j++) {
      corpo.push(linhas[j])
      if (linhas[j].includes('}}')) break
    }
    if (/flexWrap|wrap: 'wrap'/.test(corpo.join(' '))) return
    const adiante = linhas.slice(i + 1, i + 13).join(' ')
    if (!/<button|ios-btn/.test(adiante)) return
    // O defeito é TÍTULO de um lado e botões do outro: o título ocupa a
    // largura e empurra o botão para fora. Um rodapé com "Voltar" e "Próximo"
    // nas pontas também usa `space-between`, e ali ele está CERTO — os dois
    // botões cabem. Acusar esses era mandar consertar o que não quebra.
    if (!/<h1|app-page-title|sectionTitle|fontWeight: 700|<h2/.test(adiante)) return
    n++
  })
  return n
}

const relatorio = []

for (const arq of arquivos) {
  const txt = readFileSync(join(dirPaginas, arq), 'utf8')
  const viaCrud = txt.includes('<CrudPage')
  const temLista = viaCrud || /\.map\(/.test(txt)
  /**
   * Formulário de VERDADE tem rótulo. Um `<select>` de mês ou uma caixa de
   * busca são filtro, e exigir "seções" neles acusava Fluxo de Caixa, NPS e
   * Comissões de não agrupar um formulário que elas não têm.
   */
  const temForm = /<label|ios-form-row|cadastro-campo/.test(txt)

  const m = {
    // O CrudPage RENDERIZA o PageHeader (components/CrudPage.jsx): a tela
    // passa `pageIcon`/`pageColor` e ele monta o cabeçalho. Contar só o
    // `<PageHeader` escrito à mão acusava 17 telas que estão certas.
    cabecalho: viaCrud || txt.includes('<PageHeader'),
    tabela: TABELA_LEGITIMA.has(arq) ? 0 : tabelasDeTela(txt),
    // Tres grafias para a mesma coisa no painel: a classe `ios-card`, o
    // objeto `cardStyle` e o objeto `card` (Leads, Dunning, Agenda).
    cartao: viaCrud || /ios-card|cardStyle|const card = \{/.test(txt),
    // O painel escreve pílula de três jeitos: `999`, `20` e o token
    // `--radius-full` (Clients, Veículos). Medir só o primeiro dizia que
    // Clientes não tinha chip — e o cartão dele é feito deles.
    chip: viaCrud || /borderRadius: 999|borderRadius: 20|radius-full|ios-badge|<Chip|ChipInfo|chip:\s*'/.test(txt),
    borda: viaCrud || txt.includes('borderLeft'),
    // Ícone de estado vazio: 46px quando ocupa a página, 36–38px quando mora
    // dentro de um cartão. Medir só o primeiro acusava quem tinha o segundo.
    vazio: viaCrud || LISTA_FIXA.has(arq) || /ios-empty|fontSize: 3[6-9]|fontSize: 4[0-9]/.test(txt),
    // Clientes agrupa com uma funcao local `secao(titulo, filhos)` e o seu
    // proprio `iconeDeSecao` — nao usa a classe do painel, mas entrega o
    // mesmo desenho. Medir so pela classe acusava a tela mais trabalhada.
    secoes: !temForm || viaCrud || /ios-list-header|secao:|SecaoTitulo|cadastro-campo|const secao|iconeDeSecao|<Secao\b/.test(txt),
    letras: letrasComoIcone(txt),
    quebra: cabecalhosSemQuebra(txt),
  }

  relatorio.push({ arq, viaCrud, temLista, temForm, fora: FORA_DO_PADRAO.has(arq), m })
}

const soFalhas = process.argv.includes('--só-falhas') || process.argv.includes('--so-falhas')
const S = (ok) => (ok ? '✅' : '❌')

console.log('\n════ VISTORIA DO PADRÃO DE UI ════\n')

let aplicaveis = 0
let conformes = 0
const pendencias = []

for (const r of relatorio) {
  if (r.fora) continue
  aplicaveis++

  const faltas = []
  if (!r.m.cabecalho) faltas.push('sem PageHeader')
  if (r.m.tabela > 0) faltas.push(`${r.m.tabela} tabela(s)`)
  if (r.temLista && !r.m.cartao) faltas.push('lista sem cartão')
  if (r.temLista && !r.m.chip) faltas.push('sem chips')
  if (r.temLista && !r.m.borda) faltas.push('sem borda de status')
  if (r.temLista && !r.m.vazio) faltas.push('sem estado vazio')
  if (!r.m.secoes) faltas.push('formulário sem seções')
  if (r.m.letras.length) faltas.push(`letra como ícone: ${[...new Set(r.m.letras)].join(' ')}`)
  if (r.m.quebra) faltas.push(`${r.m.quebra} cabeçalho(s) sem quebra`)

  if (faltas.length === 0) conformes++
  else pendencias.push({ arq: r.arq, faltas })

  if (soFalhas && faltas.length === 0) continue
  const nome = r.arq.replace('.jsx', '')
  console.log(`${faltas.length === 0 ? '✅' : '⚠️ '} ${nome.padEnd(22)} ${faltas.join(' · ') || 'no padrão'}${r.viaCrud ? '  (CrudPage)' : ''}`)
}

console.log('\n──── fora do padrão de propósito (públicas / documento) ────')
console.log(relatorio.filter((r) => r.fora).map((r) => r.arq.replace('.jsx', '')).join(', '))

console.log(`\n──── placar ────`)
console.log(`${conformes} de ${aplicaveis} telas no padrão (${Math.round((conformes / aplicaveis) * 100)}%)`)
if (pendencias.length) {
  console.log(`\n${pendencias.length} tela(s) com pendência, da mais crua para a menos:`)
  for (const p of pendencias.sort((a, b) => b.faltas.length - a.faltas.length)) {
    console.log(`  ${p.faltas.length}x  ${p.arq.replace('.jsx', '')} — ${p.faltas.join(' · ')}`)
  }
}
console.log('')
