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

  // Campos agrupados em seções (padrão de todo formulário): Dados do plano,
  // Cobrança e Contrato. A ordem mantém cada seção consecutiva — carência e
  // promocional sobem para perto de valor/periodicidade (Cobrança).
  const formFields = [
    { key: 'nome', label: 'Nome', required: true, secao: 'Dados do plano', secaoIcone: '📋' },
    { key: 'descricao', label: 'Descrição', type: 'textarea', secao: 'Dados do plano' },
    { key: 'valor', label: 'Valor', type: 'number', required: true, secao: 'Cobrança', secaoIcone: '💳' },
    { key: 'periodicidade', label: 'Periodicidade', type: 'select', secao: 'Cobrança', options: [
      { value: 'mensal', label: 'Mensal' },
      { value: 'bimestral', label: 'Bimestral' },
      { value: 'trimestral', label: 'Trimestral' },
      { value: 'semestral', label: 'Semestral' },
      { value: 'anual', label: 'Anual' },
    ]},
    { key: 'carencia_dias', label: 'Carência para Cobrança (dias)', type: 'number', placeholder: 'Ex: 30', secao: 'Cobrança' },
    { key: 'promocional', label: 'Promocional', type: 'select', secao: 'Cobrança', options: [
      { value: '0', label: 'Não' },
      { value: '1', label: 'Sim' },
    ]},
    { key: 'tempo_contrato', label: 'Tempo de Contrato (meses)', type: 'number', placeholder: 'Ex: 12', secao: 'Contrato', secaoIcone: '📄' },
    { key: 'modelo_contrato_id', label: 'Modelo de Contrato', type: 'select', options: contractOptions, secao: 'Contrato' },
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
