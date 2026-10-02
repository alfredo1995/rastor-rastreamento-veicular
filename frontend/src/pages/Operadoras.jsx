import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'tipo', label: 'Tipo', chip: 'blue' },
  { key: 'fornecedor_nome', label: 'Fornecedor' },
  { key: 'tecnologias', label: 'Tecnologias', pills: true },
  { key: 'site', label: 'Site' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '📡' },
  { key: 'tipo', label: 'Tipo', type: 'select', secao: 'Dados', options: [
    { value: 'movel', label: 'Movel' },
    { value: 'fixa', label: 'Fixa' },
    { value: 'mvno', label: 'MVNO' },
  ]},
  { key: 'fornecedor_id', label: 'Fornecedor', type: 'select', endpoint: '/fornecedores', optionLabel: 'nome', optionValue: 'id', secao: 'Vínculos', secaoIcone: '🔗' },
  { key: 'tecnologias', label: 'Tecnologias', type: 'multi-select', endpoint: '/tecnologias', optionLabel: 'nome', optionValue: 'id', secao: 'Vínculos' },
  { key: 'contato', label: 'Contato', secao: 'Contato', secaoIcone: '📞' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Contato' },
  { key: 'site', label: 'Site', lowercase: true, secao: 'Contato' },
  { key: 'observacao', label: 'Observacao', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function Operadoras() {
  return (
    <CrudPage
      title="Operadoras"
      pageIcon="OP"
      pageColor="pink"
      endpoint="/operadoras"
      // GRADE de cartoes, e nao uma faixa de largura cheia por operadora. Tipo,
      // fornecedor, tecnologias e site cabem num cartao, e em faixa sobrava
      // meia tela de branco entre o texto e os botoes.
      //
      // 330px e o TETO: `minmax(330px, 1fr)` NAO encolhe abaixo do minimo, e
      // num celular de 360 CSS px sobram 336 dentro do `.app-content` — com
      // 360 a pagina inteira ganharia rolagem lateral. As PILULAS de tecnologia
      // (2G, 3G, 4G, LTE-M, NB-IoT) quebram em duas linhas quando sao muitas, e
      // ai o cartao cresce para baixo — e o que a largura permite.
      grade
      larguraDoCartao={330}
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
      emptyIcon="📶"
    />
  )
}
