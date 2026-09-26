import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'valor_instalacao', label: 'Valor', money: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'valor_instalacao', label: 'Valor Instalação', type: 'number' },
  { key: 'codigo', label: 'Código' },
  // Sem o campo "Usuario do app" desde 26/09/2026: a conta com perfil
  // instalador, criada em Usuarios, ja nasce ligada a este cadastro (ou adota o
  // de mesmo nome). Ver `backend-node/src/modules/users/cadastro-de-campo.ts`.
]

export default function Installers() {
  return <CrudPage title="Instaladores" pageIcon="IN" pageColor="orange" endpoint="/installers" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
