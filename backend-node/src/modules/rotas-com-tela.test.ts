import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * TODA ROTA DE PAINEL TEM DE TER TELA.
 *
 * ─── O defeito que este arquivo existe para pegar ─────────────────────
 * Rota escrita, testada, publicada — e nenhuma tela a chama. O sintoma é o
 * pior possível: **não há sintoma.** A suíte fica verde, o deploy sobe, a rota
 * responde 200 para quem souber montar a requisição, e o operador não descobre
 * que a funcionalidade existe. Do lado de dentro parece entregue; do lado de
 * fora nunca foi.
 *
 * Já aconteceu três vezes, e as três em módulos diferentes:
 *
 *  1. **Assinatura de contrato** (v4.3, corrigida só em 25/08/2026). A API de
 *     assinar existia desde março; a página que o cliente abre nasceu quinze
 *     meses depois. O link que ia por WhatsApp era um caminho relativo que
 *     aplicativo nenhum transforma em link.
 *  2. **Cobranças** (v6.6.0 → v6.6.1). Emitir, carnê, assinatura e baixa
 *     manual só existiam por `curl`. A tela veio na entrega seguinte.
 *  3. **Privacidade / LGPD** (24/08 → 25/08/2026). O levantamento, o dossiê do
 *     titular e a eliminação nasceram sem tela. Um pedido de titular tem prazo
 *     legal para ser respondido, e a resposta dependia de alguém com acesso ao
 *     terminal estar disponível.
 *
 * O caso 3 é o que motivou esta guarda: ele foi criado NO MESMO DIA em que
 * outra entrega corrigia exatamente esse tipo de defeito. Sem verificação
 * automática, o hábito não se sustenta — depende de alguém lembrar.
 *
 * ─── O que se verifica, e o que NÃO ───────────────────────────────────
 * A leitura é de TEXTO, grosseira de propósito: para cada prefixo de rota
 * declarado num `*.routes.ts`, procura-se o mesmo prefixo escrito em
 * `frontend/src`. Ela prova que **alguma tela cita a rota**, não que a tela
 * funcione nem que esteja no menu. É o piso, não o teto — mas é o piso que os
 * três casos acima furaram.
 *
 * O mobile fica de fora de propósito: tela que só existe no aplicativo não
 * responde a quem opera pelo painel, que é de onde se atende cliente.
 *
 * ─── Como usar quando falhar ──────────────────────────────────────────
 * Ou nasce a tela, ou o prefixo entra em `SEM_TELA_POR_DECISAO` com o motivo
 * escrito. As duas são decisão; o que não pode é o silêncio. Cada linha da
 * lista é uma decisão registrada — igual à `SEM_DADO_PESSOAL` do levantamento
 * de privacidade e à `SEM_TELA_AINDA` dos links públicos.
 */

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const RAIZ_BACKEND = path.resolve(AQUI, '../..')
const MODULOS = path.join(RAIZ_BACKEND, 'src', 'modules')
const FRONTEND = path.resolve(RAIZ_BACKEND, '..', 'frontend', 'src')

/**
 * Prefixos que não têm tela no painel, e não devem ter.
 *
 * Nenhum deles é chamado por pessoa: são portas para outro programa falar com
 * o sistema. Tela para eles seria tela que ninguém abre.
 */
const SEM_TELA_POR_DECISAO: Record<string, string> = {
  webhooks:
    'Porta de entrada dos gateways de cobrança. Quem chama é o provedor, ' +
    'nunca uma pessoa. O que o operador precisa ver do resultado aparece em ' +
    'Cobranças (o histórico) e em Faturas (a baixa).',
  bot:
    'Webhook do bot de WhatsApp. Quem chama é o provedor de mensagem. A ' +
    'configuração do bot tem tela (`/bot/config`, em Configurações); o ' +
    'webhook em si não é para humano.',
  health:
    'Sonda de saúde, lida por monitor externo e pelo Docker. É de propósito ' +
    'que ela não dependa do painel: quando o painel cai, ela é o que ainda ' +
    'responde.',
}

function arquivos(dir: string, aceita: (p: string) => boolean, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entrada.name)
    if (entrada.isDirectory()) arquivos(p, aceita, acc)
    else if (aceita(p)) acc.push(p)
  }
  return acc
}

/**
 * Os prefixos de rota declarados no backend, e em qual arquivo.
 *
 * Casa `router.get('/algo` e as demais verbos. Só a PRIMEIRA parte do caminho
 * interessa: é ela que a tela escreve ao chamar `api.get('/algo/...')`.
 */
function prefixosDoBackend(): Map<string, string[]> {
  const saida = new Map<string, string[]>()
  for (const f of arquivos(MODULOS, (p) => p.endsWith('.routes.ts'))) {
    const src = fs.readFileSync(f, 'utf8')
    for (const m of src.matchAll(/\.(get|post|put|patch|delete)\(\s*'\/([a-z0-9-]+)/gi)) {
      const prefixo = (m[2] ?? '').toLowerCase()
      if (!prefixo) continue
      const relativo = path.relative(RAIZ_BACKEND, f).split(path.sep).join('/')
      const lista = saida.get(prefixo) ?? []
      if (!lista.includes(relativo)) lista.push(relativo)
      saida.set(prefixo, lista)
    }
  }
  return saida
}

/**
 * Navegacao NAO conta como tela.
 *
 * A primeira versao desta guarda passou VERDE com a tela de Privacidade
 * apagada, porque `Sidebar.jsx` tinha `path: '/privacidade'` e a busca por
 * texto casou com isso. O menu quase sempre repete o mesmo caminho da rota da
 * API (`/clients`, `/chips`, `/invoices`), entao a guarda inteira estava
 * medindo "o menu tem um item". E item de menu apontando para pagina que nao
 * chama nada e exatamente o defeito que ela existe para pegar.
 *
 * Foi descoberto exercitando: apagar a tela e ver se reprova. Nao ha outro
 * jeito de saber se uma guarda de texto enxerga.
 */
const NAVEGACAO = ['Sidebar.jsx', 'App.jsx']

/** O codigo do painel que CONSOME a API — a navegacao fica de fora. */
function textoDoPainel(): string {
  return arquivos(FRONTEND, (p) => /\.(jsx?|tsx?)$/.test(p))
    .filter((f) => !NAVEGACAO.includes(path.basename(f)))
    .map((f) => fs.readFileSync(f, 'utf8'))
    .join('\n')
}

/** O painel cita este prefixo em alguma chamada de API? */
function painelCita(painel: string, prefixo: string): boolean {
  return (
    painel.includes(`'/${prefixo}`) ||
    painel.includes(`"/${prefixo}`) ||
    painel.includes(`\`/${prefixo}`)
  )
}

describe('toda rota de painel tem tela', () => {
  it('nenhum prefixo de rota fica sem alguém no painel que o chame', () => {
    const painel = textoDoPainel()
    const orfas: string[] = []

    for (const [prefixo, onde] of [...prefixosDoBackend()].sort()) {
      if (SEM_TELA_POR_DECISAO[prefixo]) continue
      if (painelCita(painel, prefixo)) continue
      orfas.push(`/${prefixo} — declarado em ${onde.join(', ')}`)
    }

    expect(
      orfas,
      'Rota sem tela no painel. Ou nasce a tela, ou o prefixo entra em ' +
        'SEM_TELA_POR_DECISAO com o motivo:\n  ' + orfas.join('\n  ')
    ).toEqual([])
  })

  /**
   * A exceção tem de continuar sendo exceção.
   *
   * Sem isto, o jeito mais barato de calar a guarda seria despejar prefixos na
   * lista — e no dia em que a tela do webhook nascesse, a linha continuaria lá
   * dizendo que ela não existe. Mesmo critério da `SEM_TELA_AINDA` dos links
   * públicos.
   */
  it('o que está na lista de exceção realmente não tem tela', () => {
    const painel = textoDoPainel()
    const prefixos = prefixosDoBackend()

    for (const prefixo of Object.keys(SEM_TELA_POR_DECISAO)) {
      expect(
        prefixos.has(prefixo),
        `${prefixo} está em SEM_TELA_POR_DECISAO e não é mais uma rota — tire-o da lista`
      ).toBe(true)

      expect(
        painelCita(painel, prefixo),
        `${prefixo} ganhou tela — tire-o de SEM_TELA_POR_DECISAO`
      ).toBe(false)
    }
  })

  /**
   * A guarda enxerga?
   *
   * "Zero órfãs" e "não sei olhar" produzem exatamente a mesma saída. Este
   * projeto já teve uma guarda que passou dois dias verde sem nunca ter casado
   * com nada (o byte 0x08 no lugar da âncora `\b`, v6.6.3). Desde então, toda
   * guarda de texto prova que reprova.
   */
  it('reprova uma rota órfã plantada', () => {
    const painel = textoDoPainel()
    expect(painelCita(painel, 'privacidade')).toBe(true)
    expect(painelCita(painel, 'rota-que-ninguem-chama-de-lugar-nenhum')).toBe(false)
  })
})
