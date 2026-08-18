import { useState } from 'react'
import CrudPage from '../components/CrudPage'
import VincularChips from '../components/VincularChips'
import { STATUS_FILTERS_CHIPS } from '../utils/statusFilters'
import { Toast } from '../utils/ui'

const columns = [
  { key: 'linha', label: 'Linha' },
  { key: 'iccid', label: 'ICCID' },
  { key: 'operadora', label: 'Operadora' },
  { key: 'fornecedor', label: 'Fornecedor' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'pacote_dados', label: 'Pacote Dados' },
  // Em que rastreador este chip esta. Vem da listagem (rastreador_imei); sem
  // esta coluna o vinculo ficaria gravado e invisivel.
  { key: 'rastreador_imei', label: 'Rastreador' },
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
  { key: 'status', label: 'Status', optionsKey: 'status', sempreVisivel: true },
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
  const [vincularAberto, setVincularAberto] = useState(false)
  const [aviso, setAviso] = useState('')

  return (
    <>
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
      headerActions={({ recarregar }) => (
        <>
          <button className="ios-btn ios-btn-secondary" onClick={() => setVincularAberto(true)}>
            Vincular a rastreadores
          </button>
          <VincularChips
            aberto={vincularAberto}
            onFechar={() => setVincularAberto(false)}
            onPronto={(msg) => {
              setAviso(msg)
              setTimeout(() => setAviso(''), 5000)
              // A lista e os seletores precisam refletir o vinculo na hora: o
              // chip acabou de mudar de status e ganhou rastreador.
              recarregar()
            }}
          />
        </>
      )}
    />
    <Toast message={aviso} />
    </>
  )
}
