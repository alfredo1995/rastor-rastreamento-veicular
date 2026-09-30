import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'descricao', label: 'Conexão/Dados' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Tecnologia', secaoIcone: '📶' },
  { key: 'descricao', label: 'Conexão/Dados', type: 'textarea', secao: 'Tecnologia' },
]

export default function Tecnologias() {
  return <CrudPage title="Tecnologias" pageIcon="TC" pageColor="red" endpoint="/tecnologias" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} emptyIcon="📶" />
}
