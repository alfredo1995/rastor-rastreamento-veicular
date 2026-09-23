import { useState, useEffect } from 'react'
import CrudPage from '../components/CrudPage'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'
import api from '../services/api'
import { useAuth } from '../contexts/AuthContext'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'periodicidade', label: 'Periodicidade' },
  { key: 'tempo_contrato', label: 'Contrato (meses)' },
  { key: 'promocional_label', label: 'Promocional' },
  { key: 'status', label: 'Status' },
]

// Para quem VENDE, o que o plano inclui importa mais que se e promocional:
// e o que ele explica ao cliente. A descricao so aparecia dentro do formulario,
// que o vendedor nao abre.
const colunasDeVenda = [
  { key: 'nome', label: 'Plano' },
  { key: 'valor', label: 'Valor', money: true },
  { key: 'periodicidade', label: 'Periodicidade' },
  { key: 'tempo_contrato', label: 'Contrato (meses)' },
  { key: 'descricao', label: 'O que inclui' },
]

export default function Plans() {
  const { user } = useAuth()
  // Vendedor e supervisor LEEM a tabela para vender; so o admin muda preco
  // (a API recusa a escrita aos outros). Sem `readOnly` a tela oferecia
  // "Novo" e "Editar" que terminavam em "Perfil sem permissao".
  const soLeitura = user?.perfil !== 'admin'
  const [contractOptions, setContractOptions] = useState([])

  useEffect(() => {
    // `/contracts` e so do admin: para os demais, o seletor do formulario
    // (que eles nem abrem) daria um 403 a cada visita.
    if (soLeitura) return
    api.get('/contracts').then(r => {
      const templates = r.data.data || []
      setContractOptions(templates.map(t => ({ value: String(t.id), label: t.nome })))
    }).catch(() => {})
  }, [soLeitura])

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

  return (
    <CrudPage
      title={soLeitura ? 'Tabela de Preços' : 'Planos'}
      subtitle={soLeitura ? 'Planos vigentes e o valor de cada um. Preço quem define é o administrador.' : undefined}
      pageIcon="PL" pageColor="teal" endpoint="/plans" columns={soLeitura ? colunasDeVenda : columns} formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO} readOnly={soLeitura}
    />
  )
}
