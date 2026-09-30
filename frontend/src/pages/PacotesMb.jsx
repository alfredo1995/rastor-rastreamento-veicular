import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'operadora_nome', label: 'Operadora' },
  { key: 'franquia_mb', label: 'Franquia (MB)' },
  { key: 'valor', label: 'Valor (R$)' },
  { key: 'periodicidade', label: 'Periodicidade' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Pacote', secaoIcone: '📦' },
  { key: 'operadora_id', label: 'Operadora', type: 'select', endpoint: '/operadoras', optionLabel: 'nome', optionValue: 'id', secao: 'Pacote' },
  { key: 'franquia_mb', label: 'Franquia (MB)', type: 'number', secao: 'Franquia e valor', secaoIcone: '💳' },
  { key: 'valor', label: 'Valor (R$)', type: 'number', step: '0.01', secao: 'Franquia e valor' },
  { key: 'periodicidade', label: 'Periodicidade', type: 'select', secao: 'Franquia e valor', options: [
    { value: 'mensal', label: 'Mensal' },
    { value: 'trimestral', label: 'Trimestral' },
    { value: 'semestral', label: 'Semestral' },
    { value: 'anual', label: 'Anual' },
  ]},
  { key: 'observacao', label: 'Observação', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function PacotesMb() {
  return <CrudPage title="Pacotes de Dados (MB)" pageIcon="PM" pageColor="green" endpoint="/pacotes-mb" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
