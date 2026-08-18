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

  function logout() {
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
