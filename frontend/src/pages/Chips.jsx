import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_CHIPS } from '../utils/statusFilters'

const columns = [
  { key: 'linha', label: 'Linha' },
  { key: 'iccid', label: 'ICCID' },
  { key: 'operadora', label: 'Operadora' },
  { key: 'fornecedor', label: 'Fornecedor' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'pacote_dados', label: 'Pacote Dados' },
  { key: 'status', label: 'Status' },
]

/**
 * Seletores acima da tabela. `optionsKey` e o nome da lista em /chips/facets.
 *
 * Operadora e fornecedor sao texto livre no cadastro: o mesmo fornecedor
 * aparece como TRACK MAX e TRACKMAX. O backend agrupa as grafias, entao cada
 * opcao aqui ja traz todos os chips daquele fornecedor, e nao so os de uma
 * das grafias.
 *
 * Status repete os cartoes contadores de proposito: os dois escrevem o MESMO
 * filtro, entao escolher pelo cartao marca a lista suspensa e vice-versa —
 * com a diferenca de que a lista mostra tambem status fora dos quatro
 * cartoes, se houver algum no banco.
 */
const FILTROS_DE_VALOR = [
  { key: 'operadora', label: 'Operadora', optionsKey: 'operadoras' },
  { key: 'fornecedor', label: 'Fornecedor', optionsKey: 'fornecedores' },
  { key: 'pacote_dados', label: 'Pacote', optionsKey: 'pacotes' },
  { key: 'status', label: 'Status', optionsKey: 'status' },
]

const formFields = [
  { key: 'linha', label: 'Linha', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'iccid', label: 'ICCID', required: true },
  { key: 'operadora', label: 'Operadora' },
  { key: 'multioperadora', label: 'Multioperadora', type: 'select', options: [
    { value: '0', label: 'Não' },
    { value: '1', label: 'Sim' },
  ]},
  { key: 'fornecedor', label: 'Fornecedor' },
  { key: 'valor', label: 'Valor', type: 'number' },
  { key: 'pacote_dados', label: 'Pacote de Dados', placeholder: 'Ex: 1GB, 5GB, Ilimitado' },
  { key: 'apn', label: 'APN', lowercase: true },
]

export default function Chips() {
  return (
    <CrudPage
      title="Chips"
      pageIcon="CH"
      pageColor="pink"
      endpoint="/chips"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_CHIPS}
      // As opcoes saem do que existe cadastrado, nao de uma lista fixa: quem
      // opera troca de operadora e de fornecedor sem passar por aqui, e uma
      // lista escrita a mao envelheceria no primeiro lote novo.
      facetsEndpoint="/chips/facets"
      facetFilters={FILTROS_DE_VALOR}
    />
  )
}
