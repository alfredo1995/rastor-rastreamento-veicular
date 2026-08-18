import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'email', label: 'Email' },
  { key: 'perfil', label: 'Perfil' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true },
  { key: 'email', label: 'Email', type: 'email', required: true },
  { key: 'senha', label: 'Senha', type: 'password' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'perfil', label: 'Perfil', type: 'select', required: true, options: [
    { value: 'admin', label: 'Administrador' },
    { value: 'financeiro', label: 'Financeiro' },
    { value: 'supervisor', label: 'Supervisor' },
    { value: 'vendedor', label: 'Vendedor' },
    { value: 'instalador', label: 'Instalador' },
    { value: 'suporte', label: 'Suporte' },
  ]},
]

export default function Users() {
  return <CrudPage title="Usuários" pageIcon="US" pageColor="blue" endpoint="/users" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
