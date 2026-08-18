import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO, STATUS_FILTERS_MODEL_TECH } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Modelo' },
  { key: 'fabricante', label: 'Fabricante' },
  { key: 'protocolo', label: 'Protocolo' },
  { key: 'tipo', label: 'Tipo' },
  { key: 'alimentacao', label: 'Alimentação' },
  { key: 'vida_util_anos', label: 'Vida (anos)' },
  { key: 'caracteristicas', label: 'Características', pills: true },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Modelo', required: true, placeholder: 'Ex: TAGMAX V1' },
  { key: 'fabricante', label: 'Fabricante', placeholder: 'Ex: TrackMax' },
  { key: 'modelo', label: 'Variante / Modelo', placeholder: 'Ex: V1 BLE' },
  { key: 'protocolo', label: 'Protocolo', placeholder: 'Ex: TMAX' },
  { key: 'tipo', label: 'Tipo', type: 'select', options: [
    { value: 'veiculo', label: 'Veiculo' },
    { value: 'pessoal', label: 'Pessoal / TAG' },
    { value: 'carga', label: 'Carga' },
  ]},
  { key: 'com_bateria', label: 'Com Bateria', type: 'select', options: [
    { value: '1', label: 'Sim' },
    { value: '0', label: 'Não (cabeada)' },
  ]},
  { key: 'vida_util_anos', label: 'Vida útil (anos)', type: 'number', step: '1', placeholder: 'Ex: 3' },
  { key: 'alimentacao', label: 'Alimentação', placeholder: 'Ex: Pilha CR2477 (900-1000 mAh)' },
  { key: 'caracteristicas', label: 'Características (CSV)', placeholder: 'Ex: BLE,IP67,Magnético' },
  { key: 'portas', label: 'Portas / Variante', placeholder: 'Ex: V1, 2410' },
  { key: 'observacao', label: 'Descrição', type: 'textarea' },
]

export default function DeviceModels() {
  return (
    <CrudPage
      title="Modelos de Rastreador"
      pageIcon="MO"
      pageColor="indigo"
      endpoint="/device-models"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
      extraFilters={{ key: 'tech', filters: STATUS_FILTERS_MODEL_TECH, countsKey: 'techCounts' }}
    />
  )
}
