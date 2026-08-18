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
  return <CrudPage title="Chips" pageIcon="CH" pageColor="pink" endpoint="/chips" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_CHIPS} />
}
