// Utilidades compartilhadas de formatação e UI
// Consumido por CrudPage, Clients, Vehicles, VehicleAssembly, Tenants, PlatformPlans...

/**
 * Data de coluna DATE — a que representa um DIA, sem hora.
 *
 * `timeZone: 'UTC'` nao e enfeite. A API serializa coluna DATE como
 * `2026-09-03T00:00:00.000Z` — meia-noite EM UTC. Sem forcar o fuso, o
 * navegador mostra esse instante no fuso de quem le, e no Brasil (-3h) ele cai
 * no DIA ANTERIOR.
 *
 * Achado em 03/09/2026 percorrendo o cadastro: montei um conjunto escolhendo
 * 03/09 e o cartao de Montar Veiculo exibiu 02/09. O banco tinha 03/09 — quem
 * errava era so a exibicao, e por isso ninguem tinha notado: nao ha erro, nao
 * ha log, so uma data um dia atras num documento de instalacao.
 *
 * Use aqui: vencimento, competencia, data_instalacao, data_compra,
 * data_agendada, cashflow.data, periodo_inicio/fim, vigencia.
 * NAO use para campo que tem hora de verdade (created_at, assinado_em,
 * respondido_em, expires_at, proxima_acao) — ali o fuso de quem le e o certo,
 * e forcar UTC passaria a errar o dia no outro sentido, de noite.
 */
export function dataBr(v, vazio = '—') {
  return v ? new Date(v).toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : vazio
}

/**
 * Data de um INSTANTE (coluna com hora), mostrada so como data.
 *
 * Aqui o fuso local e o CORRETO: um contrato assinado as 22h de 03/09 em
 * Sao Paulo foi assinado no dia 3, e mostrar em UTC diria dia 4. Existe
 * separada de `dataBr` para a escolha ficar visivel em quem chama — foi
 * confundir as duas que produziu o defeito de 03/09/2026.
 */
export function dataDoInstanteBr(v, vazio = '—') {
  return v ? new Date(v).toLocaleDateString('pt-BR') : vazio
}

/**
 * O valor de um `<input type="date">` — e por que ele precisa de uma funcao.
 *
 * O input de data do HTML so aceita `YYYY-MM-DD`. A API devolve a coluna como
 * ISO completo (`2026-10-26T00:00:00.000Z`), e o navegador, recebendo isso,
 * NAO reclama: ele descarta o valor e desenha o campo VAZIO, com o
 * `dd/mm/aaaa` cinza. Para quem usa, a data "nao foi salva" — e ela esta no
 * banco, intacta.
 *
 * Medido em 06/10/2026, a partir do relato do dono sobre a Data de Compra do
 * rastreador: o valor estava gravado (`2026-10-06T00:00:00.000Z`) e o
 * formulario abria em branco. Pior nas telas com data OBRIGATORIA — fatura e
 * despesa: o campo vazio reprova no `required` do HTML, e a edicao inteira
 * fica travada ate alguem redigitar o vencimento.
 *
 * `time`, `month` e `datetime-local` tem a mesma regra, com recortes
 * diferentes; por isso o tipo entra como parametro e o padrao e `date`.
 *
 * O recorte e do ISO EM UTC de proposito: estas colunas guardam dia civil a
 * meia-noite UTC (ver `core/dates.ts` no backend). Converter para o fuso local
 * antes de cortar jogaria o dia para tras no Brasil.
 */
export function paraCampoDeData(valor, tipo = 'date') {
  if (valor == null || valor === '') return ''
  const s = String(valor)
  if (tipo === 'month') return s.slice(0, 7)
  if (tipo === 'time') return s.slice(0, 5)
  /*
   * `datetime-local` NAO pode ser recortado do ISO em UTC — e a excecao da
   * regra escrita acima, que vale para as colunas de DIA CIVIL.
   *
   * ─── O prejuizo real, medido em 08/10/2026 ────────────────────────
   *
   * Relato: "o agendamento fica trocando o horario", e antes dele "o
   * agendamento ainda troca o horario". O campo e a Proxima Acao do lead — o
   * UNICO `datetime-local` do painel, e o que a vendedora chama de
   * agendamento.
   *
   * `client_leads.proxima_acao` e `timestamp without time zone`, e a API roda
   * com `TZ=America/Sao_Paulo`: digitar 14:30 faz `new Date('...T14:30')`
   * virar `17:30Z`, que e o instante CERTO, e e isso que o banco guarda.
   * Recortar esse ISO em 16 caracteres devolve "17:30" — a hora do relogio de
   * Greenwich — e o formulario reabria tres horas adiante. Pior: salvar de
   * novo lia 17:30 como hora local e gravava `20:30Z`. **O horario andava +3h
   * a cada Salvar**, e era literalmente isso que "fica trocando" descrevia.
   *
   * A ficha do lead mostrava o valor CERTO ao lado (ela usa
   * `dataDoInstanteBr`, que converte), entao as duas telas discordavam em tres
   * horas sobre o mesmo lead — o que faz o defeito parecer que o sistema mexe
   * no dado sozinho.
   *
   * ─── A regra ──────────────────────────────────────────────────────
   *
   * Coluna de DIA CIVIL (`date`, `month`) guarda meia-noite UTC e se recorta
   * do ISO em UTC. Coluna de INSTANTE se converte para o relogio de quem le,
   * como manda o cabecalho deste arquivo ("ali o fuso de quem le e o certo").
   *
   * So converte o que declara fuso (`Z` ou `+03:00`). String sem fuso ja e
   * hora de parede e passa recortada, como antes: assim a funcao continua
   * servindo campo que nunca viu um instante, e nao inventa deslocamento em
   * valor que o proprio formulario acabou de digitar.
   */
  if (tipo === 'datetime-local') {
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/.test(s)) return s.slice(0, 16)
    const d = new Date(s)
    if (Number.isNaN(d.getTime())) return s.slice(0, 16)
    const dd = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${dd(d.getMonth() + 1)}-${dd(d.getDate())}T${dd(d.getHours())}:${dd(d.getMinutes())}`
  }
  if (tipo === 'date') return s.slice(0, 10)
  /*
   * QUALQUER OUTRO TIPO PASSA INTEIRO — e esta linha e um conserto, nao um
   * detalhe. A primeira versao terminava com `return s.slice(0, 10)` como
   * PADRAO, e o `CrudPage` chama esta funcao para TODO campo do formulario.
   * Resultado, no ar por uma hora em 06/10/2026: nome, cidade e telefone
   * cortados em 10 caracteres em cerca de 30 telas — "TEC OPERAC",
   * "BELO HORIZ", "(31) 5256-". O dono percebeu pelo telefone, que e onde o
   * corte doi primeiro: nao dava para digitar o numero completo.
   *
   * A licao: funcao que recorta precisa recortar SO o que ela sabe recortar.
   * Padrao silencioso aplicado a entrada desconhecida vira perda de dado.
   */
  return s
}

export function removeAccents(str) {
  if (str == null) return ''
  return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/**
 * A CAIXA DO PAINEL — texto de cadastro em maiusculas, sem acento.
 *
 * Existe para o catalogo nao ganhar "Suntech", "SUNTECH" e "suntech" como tres
 * coisas diferentes (foi assim que o parque chegou a 22 grafias de modelo), e
 * para "SAO PAULO" e "São Paulo" serem a mesma cidade na busca e no
 * agrupamento.
 *
 * Esta funcao e o UNICO lugar onde a regra mora. Ate 28/09/2026 ela estava
 * copiada em cinco: `aplicarCaixa` do CrudPage, `handleField` de Clientes, o
 * `up` de Empresas, o `up` de Montar Veiculo e o `comoOPainelGrava` da busca
 * de CEP — e cada copia tinha a sua propria lista de excecoes, o que e
 * exatamente como a mesma cidade acabava gravada de dois jeitos conforme a
 * tela por onde foi cadastrada.
 *
 * ─── O QUE NAO PASSA POR AQUI ──────────────────────────────────────
 * Campo cujo conteudo o COMPUTADOR le, e em que a caixa muda o significado:
 * e-mail, senha, URL, dominio, APN, protocolo, token, fuso horario e chave
 * PIX aleatoria. Maiuscula neles nao padroniza nada — quebra. Quem chama
 * declara a excecao (`lowercase`, `caixa: 'baixa'`, `caixa: 'livre'` do
 * catalogo da empresa); ela nunca e deduzida do tipo do dado.
 */
export function caixaDoPainel(valor) {
  return removeAccents(valor).toUpperCase()
}

export function formatCpfCnpj(val) {
  const digits = String(val || '').replace(/\D/g, '').slice(0, 14)
  if (digits.length <= 11) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, (_, a, b, c, d) =>
      d ? `${a}.${b}.${c}-${d}` : c ? `${a}.${b}.${c}` : b ? `${a}.${b}` : a
    )
  }
  return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, (_, a, b, c, d, e) =>
    e ? `${a}.${b}.${c}/${d}-${e}` : d ? `${a}.${b}.${c}/${d}` : c ? `${a}.${b}.${c}` : b ? `${a}.${b}` : a
  )
}

/**
 * O 55 do codigo do pais fora da frente — quando o que sobra e um numero daqui.
 *
 * ─── O prejuizo real, medido em 08/10/2026 ──────────────────────────
 *
 * Relato: "os leads, por exemplo o numero 11991785801, estao ficando salvos
 * como (55) 119917858, ai nao ta dando pra discar". Medido no banco de
 * producao no mesmo dia: a empresa 65 tinha **1.018 de 1.311 leads** com
 * treze digitos no telefone, todos comecando em 55 — a carteira dela inteira,
 * subida por planilha exportada de sistema que grava no formato internacional
 * (`5511991785801`).
 *
 * Ninguem recusou e ninguem avisou: a coluna cabe, e `formatPhone` mascarava
 * pela regra brasileira, que le os dois primeiros digitos como DDD. Entao
 * `5511991785801` virava "(55) 11991-7858" — o 55 no lugar do DDD, o 11
 * engolido pelo prefixo e o ultimo digito cortado pelo teto de onze. Tres
 * defeitos num campo so, nenhum com cara de erro: so o telefone errado na
 * hora de ligar para o cliente.
 *
 * ─── Por que e seguro tirar ─────────────────────────────────────────
 *
 * Telefone brasileiro tem 10 digitos (fixo) ou 11 (celular); com o codigo do
 * pais, 12 ou 13. So nesses dois tamanhos o 55 da frente e codigo de pais —
 * porque **nao existe DDD 55 no Brasil**. Em qualquer outro tamanho o numero
 * passa intacto: campo de cadastro que "corrige" o que nao entende perde
 * dado, e telefone estranho gravado como esta ainda pode ser conferido por
 * quem atende.
 *
 * A MESMA regra vive no backend em `core/telefone.ts`, que limpa a importacao
 * de planilha — a porta por onde as 1.018 linhas entraram. Aqui ela conserta
 * a LEITURA: as linhas que ja estao no banco voltam a discar sem esperar
 * correcao de dado, porque toda tela mascara na abertura.
 */
function semCodigoDoPais(digitos) {
  if (!digitos.startsWith('55')) return digitos
  if (digitos.length !== 12 && digitos.length !== 13) return digitos
  return digitos.slice(2)
}

export function formatPhone(val, maxDigits = 11) {
  // O 55 sai ANTES do `slice`: decidir depois de cortar e impossivel, porque
  // o corte e justamente o que apaga o digito que faria a conta fechar —
  // `5511991785801` cortado em 11 vira `55119917858`, que parece um celular
  // valido com DDD 55. E com `maxDigits` 10 (telefone fixo) o corte derrubaria
  // dois digitos do numero de verdade.
  const digits = semCodigoDoPais(String(val || '').replace(/\D/g, '')).slice(0, maxDigits)
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, (_, a, b, c) =>
      c ? `(${a}) ${b}-${c}` : b ? `(${a}) ${b}` : a ? `(${a}` : ''
    )
  }
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, (_, a, b, c) =>
    c ? `(${a}) ${b}-${c}` : b ? `(${a}) ${b}` : a ? `(${a}` : ''
  )
}

// Toast singleton timer compartilhado
let _toastTimer = null
export function copyToClipboard(text, setToast) {
  if (!text || text === '-') return
  navigator.clipboard.writeText(String(text)).then(() => {
    clearTimeout(_toastTimer)
    setToast('Copiado!')
    _toastTimer = setTimeout(() => setToast(''), 1800)
  }).catch(() => {})
}

// Opções de motivo usadas nos modais de inativar/excluir (Clients, Vehicles, VehicleAssembly, Tenants...)
export const MOTIVO_OPTIONS = [
  { value: 'inadimplente', label: 'Inadimplente' },
  { value: 'servicos_cancelados', label: 'Serviços Cancelados' },
  { value: 'outros', label: 'Outros' },
]

/**
 * Estilo do botao de acao so-icone da LINHA DE TABELA (editar, excluir...).
 *
 * Era 30x30 com raio 8. Foi para 32x32 com raio 9 em 02/10/2026, quando o dono
 * mandou todo botao do sistema ter o tamanho da pilula de Indicacoes: dois
 * pixels de diferenca ninguem mede sozinho, mas na mesma tela o quadrinho da
 * tabela e a pilula do cartao ficavam desalinhados na mesma linha.
 *
 * Os numeros vem do CSS (`--btn-altura`, `--btn-raio`) e nao estao escritos
 * aqui: mudar o tamanho do botao tem que continuar sendo UMA edicao, no
 * cupertino.css, e nao duas em arquivos de linguagens diferentes.
 *
 * O corpo padrao subiu de 12 para 16 pelo mesmo motivo do `AcaoBtn` sem
 * rotulo: sem palavra ao lado, e o icone quem precisa ser lido.
 */
export function actionBtnStyle(color, fontSize = 16) {
  return {
    width: 'var(--btn-altura)', height: 'var(--btn-altura)',
    borderRadius: 'var(--btn-raio)', border: 'none', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontSize, fontWeight: 700, color: '#fff', background: color,
  }
}

/**
 * A cor do badge de CADA status (usado por `getStatusBadge` em ui.jsx).
 *
 * ─── O defeito que isto corrige, medido em 02/10/2026 ─────────────────
 *
 * Pedido do dono em cima de um print de Chamados: "trocar a cor de acordo com
 * cada status". ABERTO, AGUARDANDO, RESOLVIDO e FECHADO saiam os quatro
 * CINZAS — nao porque alguem escolheu cinza, mas porque nenhum deles estava
 * neste mapa e `getStatusBadge` cai em `ios-badge-gray` quando nao acha a
 * chave. O fallback e silencioso: a tela desenha, o build passa, e a coluna
 * que existe para diferenciar nao diferencia nada.
 *
 * Contados no banco de producao no mesmo dia, QUINZE estados em uso caiam
 * nesse cinza — os cinco de chamado, `em_andamento` e `agendada` das ordens,
 * `em_uso` dos chips, `novo`/`convertido`/`descartado` dos leads, `assinado`
 * dos contratos, `confirmado` do pagamento e `enviado`/`lido`/`erro` das
 * notificacoes. 528 chips "em uso" entre eles.
 *
 * ─── De onde sai cada cor ─────────────────────────────────────────────
 *
 * Dos CARTOES DE FILTRO da propria tela (`utils/statusFilters.js`): o topo de
 * Chamados ja mostrava "Abertos" em ciano e "Resolvidos" em verde enquanto os
 * badges embaixo eram cinza. A cor certa ja estava escolhida — faltava o badge
 * usar a mesma. Por isso `aberta`, `estoque` e `instalado` TROCARAM de cor
 * aqui: estavam azul, cinza e azul contra o ciano, o indigo e o verde que a
 * mesma tela ja usava no filtro.
 *
 * `conferir:badges` (CI) reprova status oferecido num filtro e ausente daqui,
 * e classe `ios-badge-*` que o CSS nao define — foi assim que `ios-badge-cyan`
 * viveu sem existir desde que este mapa nasceu.
 */
export const STATUS_BADGE_MAP = {
  // Cadastro
  ativo: 'ios-badge-green',
  inativo: 'ios-badge-gray',
  suspenso: 'ios-badge-orange',
  inadimplente: 'ios-badge-red',
  excluido: 'ios-badge-gray',

  // Dinheiro
  pendente: 'ios-badge-orange',
  pago: 'ios-badge-green',
  atrasado: 'ios-badge-red',
  confirmado: 'ios-badge-green',
  cancelado: 'ios-badge-red',

  // Ordem de servico
  aberta: 'ios-badge-cyan',
  agendada: 'ios-badge-indigo',
  em_andamento: 'ios-badge-orange',
  aguardando_peca: 'ios-badge-yellow',
  concluida: 'ios-badge-green',
  cancelada: 'ios-badge-red',

  // Chamado de suporte — a ordem e a da vida do chamado
  aberto: 'ios-badge-cyan',
  aguardando: 'ios-badge-yellow',
  resolvido: 'ios-badge-green',
  // Cinza de PROPOSITO, e nao por falta de cor: fechado e o estado em que o
  // chamado sai da fila. Quem varre a tela procura o que ainda pede trabalho.
  fechado: 'ios-badge-gray',

  // Rastreador e chip
  estoque: 'ios-badge-indigo',
  instalado: 'ios-badge-green',
  manutencao: 'ios-badge-orange',
  disponivel: 'ios-badge-green',
  em_uso: 'ios-badge-cyan',
  defeito: 'ios-badge-orange',
  removido: 'ios-badge-gray',
  livre: 'ios-badge-green',
  vinculado: 'ios-badge-blue',
  bancada: 'ios-badge-orange',
  com_tecnico: 'ios-badge-purple',
  enviado_instalacao: 'ios-badge-cyan',

  // Lead
  novo: 'ios-badge-blue',
  convertido: 'ios-badge-green',
  descartado: 'ios-badge-gray',

  // Contrato
  assinado: 'ios-badge-green',

  // Mensagem: pendente (laranja) -> enviado -> lido, e `erro` em vermelho.
  // `lido` e o fim feliz, entao fica com o verde; `enviado` e meio do caminho.
  enviado: 'ios-badge-blue',
  lido: 'ios-badge-green',
  erro: 'ios-badge-red',
}

/**
 * A ignicao tem TRES estados, e o terceiro e o que faltava.
 *
 * `last_positions.ignicao` e nulavel de proposito: nem todo rastreador
 * reporta a entrada de ignicao. Em producao, 9 dos 400 aparelhos nao mandam
 * o atributo. Ate 27/08/2026 a tela escrevia `p.ignicao ? 'ON' : 'OFF'`, e
 * como nulo e falso em JavaScript esses 9 apareciam DESLIGADOS — a mesma
 * afirmacao de quem realmente respondeu "desligado", sem nada distinguindo
 * "o carro esta parado" de "este aparelho nao sabe dizer".
 *
 * A diferenca importa em quem chama a central: mandar o cliente para um
 * veiculo dito desligado que na verdade nunca informou nada e como o
 * atendimento erra. Sem informacao, a tela diz que nao tem informacao.
 */
export function ignicaoTexto(v) {
  if (v === null || v === undefined) return 'N/D'
  return v ? 'ON' : 'OFF'
}

export function ignicaoClasse(v) {
  // Desligado e o estado NORMAL — 268 dos 400 veiculos, a qualquer hora — e
  // por isso fica cinza. Laranja e para o que pede providencia, e aqui isso e
  // o "nao informado": aparelho a conferir na proxima manutencao. Pintar OFF
  // de laranja deixaria a tela inteira em alerta e ninguem olharia os 9 que
  // importam.
  if (v === null || v === undefined) return 'ios-badge-orange'
  return v ? 'ios-badge-green' : 'ios-badge-gray'
}

/** Frase para o balao do mapa e para o detalhe. */
export function ignicaoFrase(v) {
  if (v === null || v === undefined) return 'ignição não informada'
  return v ? 'ignição ligada' : 'ignição desligada'
}

/**
 * A fonte da IMAGEM do QR Code do PIX — que vem em duas formas.
 *
 * Asaas e Mercado Pago mandam base64 puro (PNG). A **Efí manda o data URI
 * inteiro, e em SVG** (`data:image/svg+xml;base64,...`) — medido em produção
 * em 16/09/2026, e só em produção: a homologação dela não devolve PIX nenhum.
 *
 * Acrescentar `data:image/png;base64,` por cima de um data URI produz o
 * prefixo DUAS vezes e a imagem não aparece; declarar `png` para um SVG também
 * não renderiza. Perguntar custa uma linha, e o defeito é invisível até alguém
 * abrir a fatura e ver um quadrado vazio.
 *
 * Vive aqui, e não numa das telas, porque são DUAS que montam essa imagem: a
 * de Cobranças e a Fatura Pública — e a segunda é a que o CLIENTE abre. Uma
 * cópia divergiria na primeira correção.
 */
export function fonteDoQrCode(imagem) {
  return String(imagem).startsWith('data:') ? imagem : `data:image/png;base64,${imagem}`
}
