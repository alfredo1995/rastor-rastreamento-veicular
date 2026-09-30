import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'apn', label: 'APN' },
  { key: 'usuario', label: 'Usuário' },
  { key: 'operadora_nome', label: 'Operadora', chip: 'purple', chipIcone: '📡' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'APN', secaoIcone: '📡' },
  { key: 'apn', label: 'APN', required: true, lowercase: true, secao: 'APN' },
  { key: 'usuario', label: 'Usuário', lowercase: true, secao: 'Acesso', secaoIcone: '🔑' },
  { key: 'senha', label: 'Senha', lowercase: true, secao: 'Acesso' },
  { key: 'operadora_id', label: 'Operadora', type: 'select', endpoint: '/operadoras', optionLabel: 'nome', optionValue: 'id', secao: 'Vínculo', secaoIcone: '🔗' },
  { key: 'observacao', label: 'Observação', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function Apns() {
  return <CrudPage title="APNs" pageIcon="AN" pageColor="cyan" endpoint="/apns" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} emptyIcon="📡" />
}
