/**
 * VENDEDORES.
 *
 * `POST /sellers/:id/commissions/pay` existia sem tela: marcar as comissoes de
 * um vendedor como pagas so dava por `curl`. Achado em 25/08/2026.
 */

import CrudPage from '../components/CrudPage'
import api from '../services/api'
import { STATUS_FILTERS_ATIVO_INATIVO } from '../utils/statusFilters'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'comissao', label: 'Comissão (%)' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'comissao', label: 'Comissão (%)', type: 'number' },
  { key: 'meta_mensal', label: 'Meta Mensal', type: 'number' },
]

const acoes = [
  {
    chave: 'pagar-comissoes',
    rotulo: '$',
    titulo: 'Marcar comissoes pendentes como pagas',
    cor: 'var(--color-green)',
    aoClicar: async (item) => {
      const r = await api.post(`/sellers/${item.id}/commissions/pay`)
      // A resposta traz QUANTAS foram pagas. Sem mostrar o numero, pagar zero
      // comissoes fica indistinguivel de pagar dez — e o clique parece nao ter
      // funcionado quando na verdade nao havia nada pendente.
      const n = r.data.data?.comissoes_pagas ?? 0
      return n > 0
        ? `${n} comissao(oes) de ${item.nome} marcada(s) como paga(s).`
        : `${item.nome} nao tinha comissao pendente.`
    },
  },
]

export default function Sellers() {
  return (
    <CrudPage
      title="Vendedores"
      pageIcon="VE"
      pageColor="pink"
      endpoint="/sellers"
      columns={columns}
      formFields={formFields}
      statusFilters={STATUS_FILTERS_ATIVO_INATIVO}
      rowActions={acoes}
    />
  )
}
