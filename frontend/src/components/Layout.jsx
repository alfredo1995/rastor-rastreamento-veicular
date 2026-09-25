import { useState, useCallback } from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Topbar from './Topbar'
import ScrollEdgeButtons from './ScrollEdgeButtons'
import AvisoDeLimiteDoPlano from './AvisoDeLimiteDoPlano'

const COMPACT_KEY = 'rastor.sidebar.compact'

function loadCompact() {
  try { return localStorage.getItem(COMPACT_KEY) === 'true' } catch { return false }
}

export default function Layout() {
  // sidebarOpen: drawer mobile (<=768px). sidebarCompact: modo recolhido (desktop).
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCompact, setSidebarCompact] = useState(loadCompact)

  const toggleCompact = useCallback(() => {
    setSidebarCompact(v => {
      const next = !v
      // localStorage bloqueado (navegacao privada, politica do navegador):
      // a preferencia nao persiste, mas a tela nao pode quebrar por isso.
      try { localStorage.setItem(COMPACT_KEY, String(next)) } catch { /* preferencia nao persiste */ }
      return next
    })
  }, [])

  return (
    <div className="app-layout">
      <Sidebar
        open={sidebarOpen}
        compact={sidebarCompact}
        onClose={() => setSidebarOpen(false)}
      />
      <main className={`app-main ${sidebarCompact ? 'sidebar-compact' : ''}`}>
        <Topbar
          onMenuClick={() => setSidebarOpen(!sidebarOpen)}
          onToggleCompact={toggleCompact}
          sidebarCompact={sidebarCompact}
        />
        <div className="app-content">
          <Outlet />
        </div>
      </main>
      {/* Fica no Layout, e nao em cada tela: o problema e da rolagem da pagina,
          nao de uma listagem — vale igual em Veiculos, Clientes, Faturas e em
          qualquer relatorio comprido. Fora do <main> para o `position: fixed`
          nao depender de nenhum ancestral com transform ou overflow. */}
      <ScrollEdgeButtons />
      {/* Também fora do <main>, e pelo mesmo motivo do de cima: estourar o
          plano não é assunto de uma tela. A pessoa cadastra a placa 102 em
          Veículos, e é ali que ela precisa saber — não só no Dashboard, que
          ela pode passar a semana sem abrir. O componente decide sozinho se
          aparece (perfil, estouro, e se já foi dispensado hoje). */}
      <AvisoDeLimiteDoPlano />
    </div>
  )
}
