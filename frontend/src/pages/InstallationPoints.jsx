import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'responsavel', label: 'Responsavel' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'estado', label: 'UF' },
  { key: 'valor_por_instalacao', label: 'Valor/Instalacao', money: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome do Ponto', required: true, secao: 'Ponto', secaoIcone: '📍' },
  { key: 'responsavel', label: 'Responsavel', secao: 'Ponto' },
  { key: 'endereco', label: 'Endereco', secao: 'Endereço', secaoIcone: '🗺️' },
  { key: 'cidade', label: 'Cidade', secao: 'Endereço' },
  { key: 'estado', label: 'UF', secao: 'Endereço' },
  { key: 'telefone', label: 'Telefone', secao: 'Contato e valor', secaoIcone: '📞' },
  { key: 'valor_por_instalacao', label: 'Valor por Instalacao', type: 'number', secao: 'Contato e valor' },
]

export default function InstallationPoints() {
  return <CrudPage title="Pontos de Instalacao" pageIcon="PI" pageColor="teal" endpoint="/installation-points" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
