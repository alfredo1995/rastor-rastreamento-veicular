import CrudPage from '../components/CrudPage'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'tipo', label: 'Tipo' },
  { key: 'raio', label: 'Raio (m)' },
  { key: 'cor', label: 'Cor' },
  { key: 'alerta_entrada', label: 'Alerta Entrada' },
  { key: 'alerta_saida', label: 'Alerta Saída' },
  { key: 'status', label: 'Status' },
]

export default function Geofences() {
  return <CrudPage title="Geocercas" endpoint="/geofences" columns={columns} readOnly />
}
