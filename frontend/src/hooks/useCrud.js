import { useState, useEffect, useCallback, useRef } from 'react'
import api from '../services/api'
import { lerPorPaginaSalvo, salvarPorPagina } from '../components/PageSizeSelect'

export default function useCrud(endpoint) {
  const [items, setItems] = useState([])
  const [meta, setMeta] = useState(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPageState] = useState(lerPorPaginaSalvo)
  const [filters, setFilters] = useState({})
  const filtersKey = JSON.stringify(filters)

  /**
   * Trocar o tamanho da pagina VOLTA para a primeira.
   *
   * Sem isso, quem esta na pagina 8 de 27 e passa de 15 para 50 por pagina cai
   * numa pagina 8 que agora nao existe — a lista aparece vazia e da a impressao
   * de que o filtro quebrou.
   */
  const setPerPage = useCallback((n) => {
    setPerPageState(n)
    salvarPorPagina(n)
    setPage(1)
  }, [])

  const fetchItems = useCallback(async () => {
    setLoading(true)
    try {
      const params = { page, per_page: perPage }
      if (search) params.search = search
      // Adiciona filtros extras (status, tipo_cadastro, etc)
      const parsedFilters = JSON.parse(filtersKey)
      Object.entries(parsedFilters).forEach(([k, v]) => {
        if (v) params[k] = v
      })
      const { data } = await api.get(endpoint, { params })
      setItems(data.data || [])
      setMeta(data.meta || null)
    } catch {
      setItems([])
    } finally {
      setLoading(false)
    }
  }, [endpoint, page, perPage, search, filtersKey])

  useEffect(() => {
    fetchItems()
  }, [fetchItems])

  async function create(payload) {
    const { data } = await api.post(endpoint, payload)
    if (data.success) {
      await fetchItems()
      return { success: true, data: data.data }
    }
    return { success: false, message: data.message, errors: data.errors }
  }

  async function update(id, payload) {
    const { data } = await api.put(`${endpoint}/${id}`, payload)
    if (data.success) {
      await fetchItems()
      return { success: true, data: data.data }
    }
    return { success: false, message: data.message, errors: data.errors }
  }

  async function remove(id) {
    const { data } = await api.delete(`${endpoint}/${id}`)
    if (data.success) {
      await fetchItems()
      return { success: true }
    }
    return { success: false, message: data.message }
  }

  async function getOne(id) {
    const { data } = await api.get(`${endpoint}/${id}`)
    return data.data
  }

  return {
    items, meta, loading,
    search, setSearch,
    page, setPage,
    perPage, setPerPage,
    filters, setFilters,
    fetchItems, create, update, remove, getOne,
  }
}
