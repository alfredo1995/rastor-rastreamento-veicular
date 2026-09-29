/**
 * Como o APLICATIVO pinta e escreve o resultado de "o rastreador esta
 * transmitindo?".
 *
 * ─── Por que isto e um arquivo separado, e em `lib/` ──────────────────
 *
 * Nada aqui importa React Native, de proposito: `mobile/src/lib/` e a pasta
 * que a suite do BACKEND consegue testar (ver o `tsconfig.json` ao lado, e
 * `png.ts`/`assinatura.ts`, que ja seguem esse caminho). O aplicativo nao tem
 * suite propria — o unico guarda dele e o `tsc`, que confere tipo e nao
 * confere julgamento.
 *
 * E aqui ha julgamento de sobra: decidir QUE COR um resultado recebe e decidir
 * se o tecnico vai desmontar o painel do carro ou ir embora. Deixar essa regra
 * dentro do componente a colocaria no unico lugar do repositorio onde nao ha
 * como prova-la. O teste vive em
 * `backend-node/src/modules/service-orders/transmissao-no-app.test.ts`.
 *
 * ─── Tres cores, e nao duas ───────────────────────────────────────────
 *
 * Vermelho e reprovacao MEDIDA: o aparelho esta na plataforma e esta calado.
 * Ambar e "nao deu para medir" — a empresa e manual, a placa nao tem par la, a
 * plataforma nao respondeu. Pintar isso de vermelho manda o tecnico procurar
 * defeito num aparelho que talvez esteja perfeito, por causa de um servidor
 * fora do ar; pintar de verde encerra a instalacao de um aparelho mudo. As
 * duas cores erradas custam caro, em direcoes opostas.
 *
 * E a mesma separacao que o servidor faz em `transmissao.ts`, onde
 * `transmitindo` e `true | false | null` — aqui ela so ganha cor.
 */

/** As cores do sistema iOS, iguais as de `mobile/src/theme.ts`. */
const VERDE = '#34C759'
const VERMELHO = '#FF3B30'
const AMBAR = '#FF9500'
const CINZA = '#8E8E93'

export interface VisualDoVeredito {
  cor: string
  rotulo: string
}

/**
 * Um visual para CADA status que o servidor sabe devolver.
 *
 * A guarda no backend confere esta lista contra a constante `TRANSMISSAO` de
 * `transmissao.ts`: status novo la sem entrada aqui faria o aplicativo medir a
 * transmissao e nao mostrar nada — a tela ficaria igual a de quem nunca
 * apertou o botao, que e o pior resultado possivel para uma conferencia.
 */
export const VISUAL_DA_TRANSMISSAO: Record<string, VisualDoVeredito> = {
  transmitindo: { cor: VERDE, rotulo: 'Transmitindo' },
  sem_posicao: { cor: VERMELHO, rotulo: 'Sem posição' },
  posicao_antiga: { cor: VERMELHO, rotulo: 'Posição antiga' },
  sem_montagem: { cor: AMBAR, rotulo: 'Falta montar' },
  sem_veiculo: { cor: AMBAR, rotulo: 'Sem placa' },
  sem_vinculo: { cor: AMBAR, rotulo: 'Sem par na plataforma' },
  sem_plataforma: { cor: CINZA, rotulo: 'Modo manual' },
  plataforma_indisponivel: { cor: AMBAR, rotulo: 'Plataforma fora do ar' },
}

/**
 * A SEGUNDA pergunta: transmitindo, sim — mas DE ONDE?
 *
 * IMEI trocado na montagem (um digito, ou o aparelho de cima da caixa) faz a
 * montagem apontar para um rastreador que esta em outro carro, ou na
 * prateleira do escritorio. Esse aparelho esta ligado, entao reporta posicao,
 * entao "Transmitindo" aparece em verde e a instalacao e encerrada. O cliente
 * descobre semanas depois, abrindo o mapa e vendo o carro de outra pessoa.
 *
 * Por isso a divergencia e VERMELHA mesmo com a transmissao verde: e o unico
 * aviso que existe antes de a fatura sair.
 */
export const VISUAL_DO_LOCAL: Record<string, VisualDoVeredito> = {
  confere: { cor: VERDE, rotulo: 'Local confere' },
  divergente: { cor: VERMELHO, rotulo: 'Local divergente' },
  sem_referencia: { cor: AMBAR, rotulo: 'Sem referência para comparar' },
  sem_coordenada: { cor: CINZA, rotulo: 'Posição sem GPS' },
}

/**
 * O status do local que NAO vira quadro, de proposito.
 *
 * `nao_medido` significa "nao houve posicao para comparar" — e a linha de cima
 * ja disse por que. Repetir aqui encheria a tela de um aviso que nao pede acao
 * nenhuma, e aviso que nao pede acao ensina a ignorar os que pedem.
 *
 * Fica declarado em vez de simplesmente faltar no mapa para que a guarda
 * consiga distinguir DECISAO de esquecimento: sem esta lista, qualquer status
 * novo que alguem esquecesse de pintar passaria como se tambem fosse
 * intencional.
 */
export const LOCAL_SEM_QUADRO = ['nao_medido']

/** "180 m" / "2,4 km" — a mesma regra de `core/distancia.ts`, no celular. */
export function distanciaEmTexto(metros: number | null | undefined): string | null {
  if (metros === null || metros === undefined || !Number.isFinite(metros)) return null
  if (metros < 1000) return `${Math.round(metros)} m`
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`
}

/**
 * A frase do veredito do local.
 *
 * Escrita aqui, e nao recebida pronta, porque este quadro tambem aparece na
 * RELEITURA da ordem — quando so existem o status e a distancia gravados, e
 * nao a mensagem que o servidor montou. Se dependesse da frase do backend,
 * reabrir a OS mostraria o quadro do local em branco justamente na consulta
 * que nao gasta chamada a plataforma.
 */
export function textoDoLocal(
  local: { status?: string | null; distancia_m?: number | null } | null | undefined
): string {
  const quanto = distanciaEmTexto(local?.distancia_m)

  if (local?.status === 'confere') {
    return quanto
      ? `A posição reportada fica a ${quanto} do local do atendimento.`
      : 'A posição reportada fica no local do atendimento.'
  }
  if (local?.status === 'divergente') {
    return `A posição reportada fica a ${quanto ?? 'muita distância'} do local do atendimento. `
      + 'Confira se o IMEI montado é o do aparelho que está neste veículo — '
      + 'rastreador de outro carro também responde "transmitindo".'
  }
  if (local?.status === 'sem_referencia') {
    return 'Falta uma coordenada do atendimento para comparar. Tire a foto da instalação '
      + '(ou colha a assinatura) com o GPS do celular ligado e confira de novo.'
  }
  return 'A posição veio sem coordenada utilizável, então não há como conferir o local.'
}

/**
 * A cor da MOLDURA do quadro — o pior dos dois vereditos, nao o da transmissao.
 *
 * Aparelho falando em verde com o local divergente e o caso perigoso: quase
 * sempre e o rastreador de outro carro. Um quadro verde com um aviso vermelho
 * pequeno dentro e lido como "aprovado" por quem esta com pressa, no sol, ao
 * lado do veiculo — que e exatamente a situacao em que esta tela e usada.
 */
export function corDaMoldura(
  statusDaTransmissao: string | null | undefined,
  statusDoLocal: string | null | undefined
): string | null {
  if (statusDoLocal === 'divergente') return VERMELHO
  return VISUAL_DA_TRANSMISSAO[statusDaTransmissao ?? '']?.cor ?? null
}
