/**
 * O ÍCONE DE CADA TIPO DE VEÍCULO.
 *
 * Até 05/10/2026 o painel inteiro usava um 🚗 só, em 28 lugares, para carro,
 * caminhão, moto, trator e barco igualmente. Pedido do dono: cada veículo com
 * o seu.
 *
 * ─── Qual coluna manda, e por que isso não é detalhe ──────────────────
 *
 * O cadastro guarda o tipo em DUAS colunas, e elas discordam. Medido no banco
 * de produção em 05/10/2026, cruzando as duas:
 *
 *   tipo       tipo_veiculo    veículos
 *   CAMINHAO   (nulo)            133
 *   CARRO      (nulo)            114
 *   TRATOR     (nulo)             75
 *   CARRO      CAMINHONETE        33   <- não é carro
 *   CARRO      MOTO               23   <- não é carro
 *   CARRO      CAMINHAO           22   <- não é carro
 *   CARRO      ONIBUS             10   <- não é carro
 *   CARRO      VAN                10   <- não é carro
 *
 * Quando `tipo_veiculo` está preenchido, `tipo` está SEMPRE em "CARRO" — que é
 * o `@default("carro")` da coluna, e não uma informação. Ou seja: `tipo` sozinho
 * poria 98 veículos com o ícone errado, as 23 motos entre eles.
 *
 * Por isso `tipo_veiculo` vem primeiro, e `tipo` é o reserva de quem não o tem.
 *
 * ─── Por que emoji, e não desenho ─────────────────────────────────────
 *
 * Escolha do dono em 05/10, com o precedente medido dos cadeados do
 * Mapa/Posições: no tamanho em que o ícone é visto, o emoji já vem com a forma
 * inteira resolvida, e o desenho vetorial dependeria de um ou dois pixels de
 * traço para separar caminhão de van. O custo aceito é que a cor é fixa e o
 * desenho muda conforme o aparelho de quem olha.
 */

/** Emoji por tipo, nas grafias que o banco realmente tem. */
const POR_TIPO = {
  CARRO: '🚗',
  CAMINHAO: '🚚',
  MOTO: '🏍️',
  TRATOR: '🚜',
  PICAPE: '🛻',
  CAMINHONETE: '🛻',
  VAN: '🚐',
  ONIBUS: '🚌',
  OFFROAD: '🚙',
  BARCO: '🛥️',
  // Rastreador de PESSOA não é veículo, e desenhar um carro nele mentiria
  // sobre o que está sendo rastreado. São 2 em produção.
  PESSOA: '🧍',
}

/** Nome por extenso, para o `title` e para a leitura de quem usa leitor de tela. */
const ROTULO = {
  CARRO: 'Carro',
  CAMINHAO: 'Caminhão',
  MOTO: 'Moto',
  TRATOR: 'Trator',
  PICAPE: 'Picape',
  CAMINHONETE: 'Caminhonete',
  VAN: 'Van',
  ONIBUS: 'Ônibus',
  OFFROAD: 'Off-road',
  BARCO: 'Barco',
  PESSOA: 'Pessoa',
}

/** O 🚗 de quem não declarou tipo — 1 veículo em produção, e todo cadastro novo. */
export const EMOJI_PADRAO = '🚗'

/**
 * Normaliza a bagunça do cadastro: `carro`, `CARRO`, `Caminhão`, `CAMINHAO`.
 *
 * O acento entra na conta porque o banco tem as duas formas — a importação de
 * planilha gravou sem, e a tela grava com.
 */
function normalizar(v) {
  if (!v) return null
  return String(v)
    .normalize('NFD')
    // Faixa dos acentos combinantes, escrita por CÓDIGO e não pelo caractere:
    // colado literalmente, o acento solto some em qualquer editor ou diff que
    // normalize o arquivo, e a regra passa a não tirar acento nenhum.
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
}

/** O tipo que vale, de um veículo (ou de qualquer objeto que carregue os campos). */
export function tipoDoVeiculo(veiculo) {
  if (!veiculo) return null
  const especifico = normalizar(veiculo.tipo_veiculo ?? veiculo.veiculo_tipo_veiculo)
  if (especifico && POR_TIPO[especifico]) return especifico
  const generico = normalizar(veiculo.tipo ?? veiculo.veiculo_tipo ?? veiculo.vehicle_tipo)
  if (generico && POR_TIPO[generico]) return generico
  return null
}

/** O emoji do veículo. Nunca devolve vazio: sem tipo, carro. */
export function emojiDoVeiculo(veiculo) {
  const t = tipoDoVeiculo(veiculo)
  return t ? POR_TIPO[t] : EMOJI_PADRAO
}

/** O nome do tipo por extenso, ou null quando não há tipo declarado. */
export function rotuloDoTipo(veiculo) {
  const t = tipoDoVeiculo(veiculo)
  return t ? ROTULO[t] : null
}

export const TIPOS_CONHECIDOS = Object.keys(POR_TIPO)
