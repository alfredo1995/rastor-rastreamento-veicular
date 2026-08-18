import { useMemo, useState } from 'react'
import PageHeader from '../components/PageHeader'
import { useAuth } from '../contexts/AuthContext'
import { FEATURES, CATEGORIES, STATUS, STATUS_ORDER, CHANGELOG } from '../data/infoUpdates'

// Área "Info / Updates": catálogo vivo de recursos (interno) + vitrine
// comercial (demonstração). Dados vêm de src/data/infoUpdates.js (fonte
// única). Esta tela é só layout — não contém dados de recurso.

const catById = Object.fromEntries(CATEGORIES.map(c => [c.id, c]))

function StatusBadge({ status }) {
  const s = STATUS[status]
  if (!s) return null
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 700,
      padding: '3px 9px', borderRadius: 20, color: s.fg, background: s.bg, whiteSpace: 'nowrap',
    }}>
      <span style={{ fontSize: 10 }}>{s.ic}</span>{s.label}
    </span>
  )
}

export default function InfoUpdates() {
  const { user } = useAuth()
  const isAdmin = ['admin', 'super_admin'].includes(user?.perfil)

  const [mode, setMode] = useState(isAdmin ? 'interno' : 'comercial')
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState(null)      // id de categoria ou null
  const [stat, setStat] = useState(null)    // chave de status ou null
  const [showChangelog, setShowChangelog] = useState(false)

  const interno = mode === 'interno' && isAdmin

  const counts = useMemo(() => {
    const c = { total: FEATURES.length }
    STATUS_ORDER.forEach(k => { c[k] = FEATURES.filter(f => f.status === k).length })
    return c
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return FEATURES.filter(f => {
      if (cat && f.cat !== cat) return false
      if (stat && f.status !== stat) return false
      if (q) {
        const hay = `${f.nome} ${f.tec} ${catById[f.cat]?.nome || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [search, cat, stat])

  // Agrupa por categoria mantendo a ordem de CATEGORIES
  const grouped = useMemo(() => {
    return CATEGORIES.map(c => ({ cat: c, items: filtered.filter(f => f.cat === c.id) }))
      .filter(g => g.items.length > 0)
  }, [filtered])

  const segBtn = (active) => ({
    padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontSize: 13, fontWeight: 600,
    background: active ? 'var(--color-blue)' : 'transparent',
    color: active ? '#fff' : 'var(--color-text-secondary)',
  })

  return (
    <div className="info-updates">
      <style>{`
        @media print {
          .app-sidebar, .app-topbar, .hamburger-btn, .iu-noprint { display: none !important; }
          .app-main, .app-content { margin: 0 !important; padding: 0 !important; }
          .iu-card { break-inside: avoid; }
        }
        .iu-cat-title { display:flex; align-items:center; gap:10px; margin:26px 0 12px; }
        .iu-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(300px,1fr)); gap:14px; }
        .iu-card { background:var(--color-surface-primary,#fff); border-radius:14px; padding:16px 18px;
                   box-shadow:0 1px 3px rgba(0,0,0,.06),0 2px 8px rgba(0,0,0,.04); border-left:4px solid transparent; }
        .iu-chip { padding:6px 12px; border-radius:20px; border:1px solid var(--color-separator); cursor:pointer;
                   font-size:12.5px; font-weight:600; background:transparent; color:var(--color-text-secondary); white-space:nowrap; }
        .iu-chip.active { color:#fff; border-color:transparent; }
        @media (max-width:640px){ .iu-grid{ grid-template-columns:1fr; } }
      `}</style>

      <PageHeader
        title="Info / Updates"
        subtitle="Catálogo de recursos da plataforma RASTOR — TrackMax Hub"
        icon="IU"
        color="cyan"
        right={
          <div className="iu-noprint" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {isAdmin && (
              <div style={{ display: 'flex', gap: 2, background: 'var(--color-bg-secondary,#f2f2f7)', borderRadius: 10, padding: 3 }}>
                <button style={segBtn(mode === 'interno')} onClick={() => setMode('interno')}>Interno</button>
                <button style={segBtn(mode === 'comercial')} onClick={() => setMode('comercial')}>Comercial</button>
              </div>
            )}
            <button className="ios-btn ios-btn-sm" onClick={() => window.print()}>Imprimir / PDF</button>
          </div>
        }
      />

      {/* Contadores por status (clicáveis para filtrar) */}
      <div className="iu-noprint" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <button className={`iu-chip ${!stat ? 'active' : ''}`} onClick={() => setStat(null)}
          style={!stat ? { background: 'var(--color-blue)' } : undefined}>
          Todos · {counts.total}
        </button>
        {STATUS_ORDER.map(k => (
          <button key={k} className={`iu-chip ${stat === k ? 'active' : ''}`}
            onClick={() => setStat(stat === k ? null : k)}
            style={stat === k ? { background: STATUS[k].fg } : { color: STATUS[k].fg }}>
            {STATUS[k].label} · {counts[k]}
          </button>
        ))}
      </div>

      {/* Busca + filtro por categoria */}
      <div className="iu-noprint" style={{ marginBottom: 6 }}>
        <input
          className="ios-input"
          placeholder="Buscar recurso..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ width: '100%', maxWidth: 420, marginBottom: 12 }}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className={`iu-chip ${!cat ? 'active' : ''}`} onClick={() => setCat(null)}
            style={!cat ? { background: 'var(--color-blue)' } : undefined}>Todas categorias</button>
          {CATEGORIES.map(c => (
            <button key={c.id} className={`iu-chip ${cat === c.id ? 'active' : ''}`}
              onClick={() => setCat(cat === c.id ? null : c.id)}
              style={cat === c.id ? { background: c.color } : { color: c.color }}>
              {c.nome}
            </button>
          ))}
        </div>
      </div>

      {/* Cards agrupados por categoria */}
      {grouped.length === 0 && (
        <div className="ios-card" style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-secondary)' }}>
          Nenhum recurso para os filtros selecionados.
        </div>
      )}

      {grouped.map(({ cat: c, items }) => (
        <div key={c.id}>
          <div className="iu-cat-title">
            <span style={{
              width: 30, height: 30, borderRadius: 15, background: c.color, color: '#fff',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700,
            }}>{c.icon}</span>
            <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0 }}>{c.nome}</h2>
            <span style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>({items.length})</span>
          </div>
          <div className="iu-grid">
            {items.map(f => (
              <div key={f.id} className="iu-card" style={{ borderLeftColor: STATUS[f.status]?.fg }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
                  <div style={{ fontSize: 15.5, fontWeight: 700, lineHeight: 1.25 }}>{f.nome}</div>
                  <StatusBadge status={f.status} />
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>{f.tec}</div>

                {/* Pendência: só no modo interno */}
                {interno && f.falta && (
                  <div style={{
                    marginTop: 10, fontSize: 12.5, lineHeight: 1.45, color: '#B25000',
                    background: 'rgba(255,149,0,0.10)', border: '1px solid rgba(255,149,0,0.25)',
                    borderRadius: 8, padding: '8px 10px',
                  }}>
                    <b>Falta p/ 100%:</b> {f.falta}
                  </div>
                )}

                {/* Compatibilidade */}
                {f.compat && (
                  <div style={{ marginTop: 10, fontSize: 12, color: 'var(--color-text-secondary)' }}>
                    <div><b>Plataformas:</b> {f.compat.plataformas}</div>
                    {f.compat.rastreadores && f.compat.rastreadores !== 'N/A' && f.compat.rastreadores !== 'N/A (gestão)' && (
                      <div><b>Rastreadores:</b> {f.compat.rastreadores}</div>
                    )}
                  </div>
                )}

                {/* Referência técnica: só no modo interno */}
                {interno && (
                  <div style={{ marginTop: 10, fontSize: 11, color: 'var(--color-text-tertiary,#8e8e93)', fontFamily: 'monospace', wordBreak: 'break-word' }}>
                    {f.ref} · atualizado {f.atualizado}
                  </div>
                )}
                {!interno && (
                  <div style={{ marginTop: 10, fontSize: 11, color: 'var(--color-text-tertiary,#8e8e93)' }}>
                    Atualizado em {f.atualizado}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Changelog */}
      <div style={{ marginTop: 34 }}>
        <button className="ios-btn ios-btn-sm iu-noprint" onClick={() => setShowChangelog(v => !v)}>
          {showChangelog ? 'Ocultar' : 'Ver'} histórico de versões (changelog)
        </button>
        {showChangelog && (
          <div className="ios-card" style={{ marginTop: 14, padding: 20 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 0, marginBottom: 14 }}>Changelog</h2>
            {CHANGELOG.map((v, i) => (
              <div key={i} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: i < CHANGELOG.length - 1 ? '1px solid var(--color-separator)' : 'none' }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, color: 'var(--color-blue)' }}>{v.versao}</span>
                  <span style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{v.data}</span>
                </div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>
                  {v.itens.map((it, j) => <li key={j}>{it}</li>)}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
