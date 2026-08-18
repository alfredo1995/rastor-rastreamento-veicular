import { useState, useEffect } from 'react'
import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'
import api from '../services/api'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'periodicidade', label: 'Periodicidade' },
  { key: 'tempo_contrato', label: 'Contrato (meses)' },
  { key: 'promocional_label', label: 'Promocional' },
  { key: 'status', label: 'Status' },
]

export default function Plans() {
  const [contractOptions, setContractOptions] = useState([])

  useEffect(() => {
    api.get('/contracts').then(r => {
      const templates = r.data.data || []
      setContractOptions(templates.map(t => ({ value: String(t.id), label: t.nome })))
    }).catch(() => {})
  }, [])

  const formFields = [
    { key: 'nome', label: 'Nome', required: true },
    { key: 'descricao', label: 'Descrição' },
    { key: 'valor', label: 'Valor', type: 'number', required: true },
    { key: 'periodicidade', label: 'Periodicidade', type: 'select', options: [
      { value: 'mensal', label: 'Mensal' },
      { value: 'bimestral', label: 'Bimestral' },
      { value: 'trimestral', label: 'Trimestral' },
      { value: 'semestral', label: 'Semestral' },
      { value: 'anual', label: 'Anual' },
    ]},
    { key: 'tempo_contrato', label: 'Tempo de Contrato (meses)', type: 'number', placeholder: 'Ex: 12' },
    { key: 'modelo_contrato_id', label: 'Modelo de Contrato', type: 'select', options: contractOptions },
    { key: 'carencia_dias', label: 'Carência para Cobrança (dias)', type: 'number', placeholder: 'Ex: 30' },
    { key: 'promocional', label: 'Promocional', type: 'select', options: [
      { value: '0', label: 'Não' },
      { value: '1', label: 'Sim' },
    ]},
  ]

  return <CrudPage title="Planos" pageIcon="PL" pageColor="teal" endpoint="/plans" columns={columns} formFields={formFields} statusFilters={STATUS_FILTERS_ATIVO_INATIVO} />
}
