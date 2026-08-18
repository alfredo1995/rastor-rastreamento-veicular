import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

// Interceptor: injeta token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('rastor_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Interceptor: trata 401 (token expirado)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('rastor_token')
      localStorage.removeItem('rastor_user')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

export default api

/**
 * Carrega uma listagem inteira, respeitando o teto de paginacao da API.
 *
 * A API limita `per_page` a 100 e RECUSA valores acima com 422. Telas que
 * precisavam da lista completa para montar um seletor pediam `per_page=500`,
 * levavam 422 e engoliam o erro num `.catch(() => {})` — o seletor ficava
 * vazio, sem mensagem nenhuma, e parecia que nao havia cadastro. Foi o que
 * impedia vincular veiculo a cliente.
 *
 * Aqui a busca e paginada de verdade: pede de 100 em 100 ate acabar. O teto de
 * paginas existe para que uma base grande nao trave a tela puxando tudo — e,
 * se for atingido, o seletor mostra o que deu, em vez de nao mostrar nada.
 */
export async function carregarTodos(caminho, { porPagina = 100, maxPaginas = 20, params = {} } = {}) {
  const itens = []
  for (let pagina = 1; pagina <= maxPaginas; pagina++) {
    const { data } = await api.get(caminho, { params: { ...params, page: pagina, per_page: porPagina } })
    const lote = data?.data ?? []
    itens.push(...lote)

    const total = data?.meta?.total
    if (lote.length < porPagina) break
    if (total != null && itens.length >= total) break
  }
  return itens
}
