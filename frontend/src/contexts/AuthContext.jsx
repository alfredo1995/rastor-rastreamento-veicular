import { createContext, useContext, useState, useEffect } from 'react'
import api from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('rastor_token')
    const savedUser = localStorage.getItem('rastor_user')

    if (token && savedUser) {
      try {
        setUser(JSON.parse(savedUser))
      } catch {
        logout()
      }
    }
    setLoading(false)
  }, [])

  async function login(email, senha) {
    const { data } = await api.post('/auth/login', { email, senha })
    if (data.success) {
      const { access_token, user: userData } = data.data
      localStorage.setItem('rastor_token', access_token)
      localStorage.setItem('rastor_user', JSON.stringify(userData))
      // Garante que toda categoria do menu lateral comeca recolhida apos
      // login. A propria categoria da rota ativa e auto-expandida pelo
      // useEffect do Sidebar.
      localStorage.removeItem('rastor.sidebar.expanded')
      setUser(userData)
      return { success: true }
    }
    return { success: false, message: data.message }
  }

  /**
   * Sair.
   *
   * ─── Por que avisa o servidor, se o JWT e stateless ───────────────
   * `POST /auth/logout` nao invalida token nenhum — o proprio controlador diz
   * isso, e devolve 200 e mais nada. O motivo de chama-lo e outro: desde
   * 25/08/2026 existe trilha de auditoria, e ela grava todo metodo que muda
   * estado. Sem esta chamada, a trilha responde "quem entrou" e nao responde
   * "quem saiu, e quando" — que e metade da pergunta em qualquer apuracao de
   * acesso indevido.
   *
   * A limpeza local acontece de qualquer jeito: se a rede cair ou o token ja
   * estiver vencido, quem clicou em Sair TEM de sair. Prender a pessoa dentro
   * do sistema porque o registro falhou seria trocar o essencial pelo
   * acessorio.
   */
  function logout() {
    api.post('/auth/logout').catch(() => {})
    localStorage.removeItem('rastor_token')
    localStorage.removeItem('rastor_user')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
