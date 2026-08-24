/**
 * Modelos de check-list de instalacao, por forma do veiculo.
 *
 * POR QUE NO CODIGO, E NAO NO BANCO
 * Os itens nao sao decisao comercial da empresa: sao o que existe para testar
 * num carro e numa moto. Trocar um deles nao e configurar o sistema, e mudar o
 * que se considera uma vistoria — e isso exige tela nova, texto novo e, na
 * pratica, codigo. Mesmo raciocinio de `precos.catalogo.ts`: o QUE existe fica
 * no codigo, o QUANTO custa fica no banco.
 *
 * DE ONDE VIERAM OS ITENS
 * Do sistema que roda hoje na operacao (`check_list.php` e
 * `check_list_moto.php`), item por item, na mesma ordem e nos mesmos grupos.
 * A ordem importa: o tecnico confere andando ao redor do veiculo, e a lista
 * segue esse caminho. Reordenar por "ficar mais bonito" faz ele pular item.
 *
 * OS GRUPOS NAO SAO ENFEITE
 * Na moto, "Seta Lado Direito" aparece DUAS vezes — uma em Frontal, outra em
 * Traseira. Sem o grupo, as duas linhas ficam identicas na tela e no
 * comprovante, e nao da para saber qual das duas o tecnico reprovou. O grupo e
 * o que distingue.
 */

export type FormaDoVeiculo = 'carro' | 'moto'

export interface ItemDeChecklist {
  /** Identificador estavel. Nunca muda, mesmo que o rotulo mude. */
  chave: string
  grupo: string
  rotulo: string
}

/**
 * Estados possiveis de um item.
 *
 * O sistema de origem tinha DOIS ("Funcionando" / "Nao Funcionando OU
 * Inexistente") e isso junta duas coisas diferentes: um carro sem farol de
 * neblina nao tem defeito nenhum, e um carro COM farol de neblina queimado
 * tem. Numa disputa sobre avaria preexistente, e exatamente essa a diferenca
 * que se discute.
 *
 * Os numeros cabem no `SMALLINT` que a coluna `status` ja e — separar os dois
 * casos nao custou migracao.
 */
export const ESTADO_ITEM = {
  /** Testado e nao funciona. E o estado que vira avaria preexistente. */
  NAO_FUNCIONA: 0,
  /** Testado e funciona. */
  FUNCIONA: 1,
  /** O veiculo nao tem esse item. Nao e defeito. */
  NAO_SE_APLICA: 2,
} as const

export type EstadoItem = (typeof ESTADO_ITEM)[keyof typeof ESTADO_ITEM]

export const ESTADOS_VALIDOS: readonly number[] = Object.values(ESTADO_ITEM)

/** Rotulo de cada estado, para tela e comprovante. */
export const ROTULO_DO_ESTADO: Record<number, string> = {
  [ESTADO_ITEM.NAO_FUNCIONA]: 'Não funciona',
  [ESTADO_ITEM.FUNCIONA]: 'Funciona',
  [ESTADO_ITEM.NAO_SE_APLICA]: 'Não se aplica',
}

const CARRO: ItemDeChecklist[] = [
  { chave: 'farois', grupo: 'Elétrica externa', rotulo: 'Faróis' },
  { chave: 'farois_auxiliares', grupo: 'Elétrica externa', rotulo: 'Faróis auxiliares' },
  { chave: 'retrovisor_eletrico', grupo: 'Elétrica externa', rotulo: 'Retrovisor elétrico' },
  { chave: 'limpador_parabrisa', grupo: 'Elétrica externa', rotulo: 'Limpadores de para-brisa' },
  { chave: 'limpador_vigia', grupo: 'Elétrica externa', rotulo: 'Limpador do vigia' },
  { chave: 'pisca_ld', grupo: 'Elétrica externa', rotulo: 'Pisca lado direito' },
  { chave: 'pisca_le', grupo: 'Elétrica externa', rotulo: 'Pisca lado esquerdo' },
  { chave: 'lanternas_freio', grupo: 'Elétrica externa', rotulo: 'Lanternas de freio' },
  { chave: 'luz_marcha_re', grupo: 'Elétrica externa', rotulo: 'Luz de marcha ré' },
  { chave: 'farol_alto', grupo: 'Elétrica externa', rotulo: 'Farol alto' },
  { chave: 'travas_eletricas', grupo: 'Elétrica externa', rotulo: 'Travas elétricas' },
  { chave: 'alarme', grupo: 'Elétrica externa', rotulo: 'Alarme' },

  { chave: 'sinal_farois_principais', grupo: 'Elétrica interna', rotulo: 'Sinal dos faróis principais' },
  { chave: 'sinal_farois_auxiliares', grupo: 'Elétrica interna', rotulo: 'Sinal dos faróis auxiliares' },
  { chave: 'sinal_luz_painel', grupo: 'Elétrica interna', rotulo: 'Sinal de luz acesa no painel' },
  { chave: 'sinal_pisca_ld', grupo: 'Elétrica interna', rotulo: 'Sinal do pisca lado direito' },
  { chave: 'sinal_pisca_le', grupo: 'Elétrica interna', rotulo: 'Sinal do pisca lado esquerdo' },
  { chave: 'sinal_ar_condicionado', grupo: 'Elétrica interna', rotulo: 'Sinal de ar-condicionado ativo' },
  { chave: 'carga_bateria', grupo: 'Elétrica interna', rotulo: 'Carga da bateria' },
  { chave: 'vidros_eletricos', grupo: 'Elétrica interna', rotulo: 'Vidros elétricos' },
  { chave: 'buzina', grupo: 'Elétrica interna', rotulo: 'Buzina' },
]

const MOTO: ItemDeChecklist[] = [
  { chave: 'farol', grupo: 'Frontal', rotulo: 'Farol' },
  { chave: 'farol_alto', grupo: 'Frontal', rotulo: 'Farol alto' },
  { chave: 'lanterna_adicional', grupo: 'Frontal', rotulo: 'Lanterna adicional' },
  { chave: 'seta_frontal_ld', grupo: 'Frontal', rotulo: 'Seta lado direito' },
  { chave: 'seta_frontal_le', grupo: 'Frontal', rotulo: 'Seta lado esquerdo' },
  { chave: 'luz_painel', grupo: 'Frontal', rotulo: 'Luz do painel' },
  { chave: 'buzina', grupo: 'Frontal', rotulo: 'Buzina' },

  { chave: 'seta_traseira_le', grupo: 'Traseira', rotulo: 'Seta lado esquerdo' },
  { chave: 'seta_traseira_ld', grupo: 'Traseira', rotulo: 'Seta lado direito' },
  { chave: 'luz_freio', grupo: 'Traseira', rotulo: 'Luz de freio' },
  { chave: 'luz_placa', grupo: 'Traseira', rotulo: 'Luz da placa' },
  { chave: 'seta_reboque_le', grupo: 'Traseira', rotulo: 'Seta do reboque, lado esquerdo' },
  { chave: 'seta_reboque_ld', grupo: 'Traseira', rotulo: 'Seta do reboque, lado direito' },
  { chave: 'freio_reboque', grupo: 'Traseira', rotulo: 'Freio do reboque' },
  { chave: 'carga_bateria', grupo: 'Traseira', rotulo: 'Carga da bateria' },
]

export const MODELOS: Record<FormaDoVeiculo, ItemDeChecklist[]> = {
  carro: CARRO,
  moto: MOTO,
}

export const FORMAS: readonly FormaDoVeiculo[] = ['carro', 'moto']

/**
 * Chave repetida dentro do mesmo modelo apagaria um item silenciosamente:
 * `saveChecklist` grava por `item`, e a segunda linha viraria a primeira no
 * comprovante. Quebrar na carga do modulo e melhor que descobrir isso na
 * primeira instalacao.
 */
for (const [forma, itens] of Object.entries(MODELOS)) {
  const vistas = new Set<string>()
  for (const it of itens) {
    if (vistas.has(it.chave)) {
      throw new Error(`Checklist de ${forma}: chave "${it.chave}" declarada duas vezes.`)
    }
    vistas.add(it.chave)
  }
}

/**
 * Palavras que identificam duas rodas no texto livre de `vehicles.tipo_veiculo`.
 *
 * Esse campo NAO e uma lista fechada: quem o preenche e a consulta de placa de
 * terceiro (wdapi2), e ela devolve o que quiser — "MOTOCICLETA", "CICLOMOTOR",
 * "Motoneta". Por isso a classificacao e por palavra contida, e nao por
 * igualdade.
 */
const PALAVRAS_DE_DUAS_RODAS = [
  'moto', 'motoneta', 'motociclo', 'ciclomotor', 'triciclo', 'quadriciclo', 'scooter',
]

function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/**
 * SUGESTAO de modelo a partir do tipo do veiculo. Sugestao, e nao decisao: quem
 * escolhe e o tecnico, que esta olhando para o veiculo.
 *
 * O padrao e `carro` porque e o caso comum da operacao (403 veiculos, quase
 * todos automoveis) e porque o erro nessa direcao e visivel — o tecnico ve
 * "Limpador do vigia" numa moto e troca o modelo. Ao contrario, a lista curta
 * da moto num carro parece simplesmente uma lista curta.
 */
export function formaSugerida(tipoVeiculo?: string | null): FormaDoVeiculo {
  const t = semAcento(String(tipoVeiculo ?? '')).toLowerCase()
  return PALAVRAS_DE_DUAS_RODAS.some((p) => t.includes(p)) ? 'moto' : 'carro'
}

export function ehFormaValida(v: unknown): v is FormaDoVeiculo {
  return v === 'carro' || v === 'moto'
}

export function modeloDeChecklist(forma: FormaDoVeiculo): ItemDeChecklist[] {
  return MODELOS[forma]
}
