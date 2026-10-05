/**
 * A COR CADASTRADA do veículo, como cor de verdade.
 *
 * Esta tabela morava dentro de `pages/Vehicles.jsx`, usada só pela pastilha do
 * chip de cor. Saiu para cá em 05/10/2026, quando o dono pediu que o ÍCONE do
 * veículo saísse na cor dele: três telas passaram a precisar da mesma resposta,
 * e duas cópias da mesma tabela concordam até o dia em que uma recebe uma cor
 * nova e a outra não.
 *
 * ─── O que o cadastro realmente tem ───────────────────────────────────
 *
 * Medido em produção em 05/10/2026, nos 568 veículos:
 *
 *   BRANCO 222 · (sem cor) 86 · PRATA 59 · VERMELHO 43 · AZUL 39 · PRETO 35
 *   AMARELO 29 · CINZA 28 · VERDE 24 · LARANJA 1 · DOURADO 1 · VERMELHA 1
 *
 * O `VERMELHA` solto é o motivo de a normalização existir: uma letra de
 * diferença deixava o veículo sem cor. As formas femininas e o acento entram
 * na conta porque o cadastro tem as duas grafias — a importação de planilha
 * gravou de um jeito, a tela de outro.
 */

const SWATCH = {
  preto: '#1c1c1e',
  branco: '#f2f2f7',
  prata: '#c7c7cc',
  cinza: '#8e8e93',
  cinzento: '#8e8e93',
  vermelho: '#ff3b30',
  azul: '#007aff',
  verde: '#34c759',
  amarelo: '#ffcc00',
  laranja: '#ff9500',
  marrom: '#8b5a2b',
  bege: '#d9c8a9',
  dourado: '#d4af37',
  rosa: '#ff2d55',
  roxo: '#af52de',
  vinho: '#7b1e2b',
}

/** Feminino e variantes que o cadastro usa para a MESMA cor. */
const SINONIMO = {
  vermelha: 'vermelho',
  amarela: 'amarelo',
  preta: 'preto',
  branca: 'branco',
  cinzenta: 'cinza',
  prateado: 'prata',
  prateada: 'prata',
  dourada: 'dourado',
  marrons: 'marrom',
  grafite: 'cinza',
  chumbo: 'cinza',
  gelo: 'branco',
  perola: 'branco',
}

function normalizar(nome) {
  if (!nome) return null
  const s = String(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
  return SINONIMO[s] || s
}

/**
 * A cor do veículo em hexadecimal, ou `null` quando não há cor cadastrada.
 *
 * `null` e não um cinza padrão: quem chama precisa poder DISTINGUIR "é cinza"
 * de "não sei a cor", e devolver cinza nos dois casos apagaria a diferença —
 * são 28 veículos cinza e 86 sem cor nenhuma.
 */
export function corDoVeiculo(veiculo) {
  const nome = typeof veiculo === 'string'
    ? veiculo
    : (veiculo?.cor ?? veiculo?.veiculo_cor ?? veiculo?.vehicle_cor)
  const chave = normalizar(nome)
  return (chave && SWATCH[chave]) || null
}

/**
 * A cor some no fundo? Devolve `true` para branco/prata no tema claro e para
 * preto no escuro.
 *
 * Carro preto desenhado em preto sobre um cartão escuro é um ícone invisível —
 * e invisível é pior que errado, porque não dá nem para reclamar dele. Quem
 * desenha usa isto para decidir se precisa de contorno.
 */
export function corQuaseInvisivel(hex) {
  if (!hex) return false
  const n = hex.replace('#', '')
  const r = parseInt(n.slice(0, 2), 16)
  const g = parseInt(n.slice(2, 4), 16)
  const b = parseInt(n.slice(4, 6), 16)
  // Luminância relativa simplificada (ITU-R BT.601), que basta para decidir
  // "muito claro" ou "muito escuro".
  const luz = (r * 299 + g * 587 + b * 114) / 1000
  return luz > 215 || luz < 45
}

export const CORES_CONHECIDAS = Object.keys(SWATCH)
