import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_OS } from '../utils/statusFilters'

const columns = [
  { key: 'numero_os', label: 'OS' },
  { key: 'tipo_servico', label: 'Tipo' },
  { key: 'client_nome', label: 'Cliente' },
  { key: 'installer_nome', label: 'Instalador' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'tipo_servico', label: 'Tipo', type: 'select', required: true, options: [
    { value: 'instalacao', label: 'Instalação' },
    { value: 'manutencao', label: 'Manutenção' },
    { value: 'retirada', label: 'Retirada' },
    { value: 'troca_equipamento', label: 'Troca Equipamento' },
    { value: 'vistoria', label: 'Vistoria' },
    { value: 'suporte_tecnico', label: 'Suporte Técnico' },
  ]},
  { key: 'client_id', label: 'ID Cliente', type: 'number', required: true },
  { key: 'vehicle_id', label: 'ID Veículo', type: 'number' },
  { key: 'installer_id', label: 'ID Instalador', type: 'number' },
  { key: 'endereco', label: 'Endereço' },
  { key: 'valor', label: 'Valor', type: 'number' },
  { key: 'data_agendada', label: 'Data Agendada', type: 'date' },
  { key: 'observacoes', label: 'Observações' },
]

export default function ServiceOrders() {
  return <CrudPage title="Ordens de Serviço" pageIcon="OS" pageColor="indigo" endpoint="/service-orders" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_OS} />
}
