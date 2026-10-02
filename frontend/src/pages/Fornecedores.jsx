import CrudPage from '../components/CrudPage'

const columns = [
  { key: 'nome', label: 'Nome' },
  { key: 'cnpj', label: 'CNPJ' },
  { key: 'contato', label: 'Contato' },
  { key: 'telefone', label: 'Telefone' },
  { key: 'email', label: 'E-mail' },
  { key: 'status', label: 'Status' },
]

const formFields = [
  { key: 'nome', label: 'Nome', required: true, secao: 'Dados', secaoIcone: '🏢' },
  { key: 'cnpj', label: 'CNPJ', mask: 'cnpj', placeholder: '00.000.000/0001-00', secao: 'Dados' },
  { key: 'contato', label: 'Contato', secao: 'Contato', secaoIcone: '📞' },
  { key: 'telefone', label: 'Telefone', mask: 'phone', maxDigits: 11, placeholder: '(00) 00000-0000', secao: 'Contato' },
  { key: 'email', label: 'E-mail', lowercase: true, secao: 'Contato' },
  { key: 'site', label: 'Site', lowercase: true, secao: 'Contato' },
  { key: 'observacao', label: 'Observacao', type: 'textarea', secao: 'Observação', secaoIcone: '📝' },
]

export default function Fornecedores() {
  return (
    <CrudPage
      title="Fornecedores"
      endpoint="/fornecedores"
      // GRADE de cartoes, e nao uma faixa de largura cheia por fornecedor:
      // CNPJ, contato, telefone e e-mail ocupavam o terco da esquerda de uma
      // faixa de 1.200px e o resto ficava branco ate os botoes.
      //
      // 330px e o TETO, embora aqui haja o E-MAIL — que e o campo mais largo e
      // o que mais gostaria de um cartao maior: `minmax(330px, 1fr)` NAO
      // encolhe abaixo do minimo, e num celular de 360 CSS px sobram 336
      // dentro do `.app-content`, entao 360 poria rolagem lateral na pagina
      // inteira. O e-mail longo quebra para a linha de baixo, que custa altura
      // e nao custa leitura.
      grade
      larguraDoCartao={330}
      columns={columns}
      formFields={formFields}
      emptyIcon="🏢"
    />
  )
}
