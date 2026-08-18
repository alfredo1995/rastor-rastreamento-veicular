import { useState, useEffect } from 'react'
import api from '../services/api'

const MAX_MAP_DEVICES = 10

export default function Tracking() {
  const [positions, setPositions] = useState([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState(null)
  const [selected, setSelected] = useState([])
  const [showMap, setShowMap] = useState(false)
  const [search, setSearch] = useState('')

  useEffect(() => {
    Promise.all([
      api.get('/tracking/status').then(r => r.data.data).catch(() => null),
      api.get('/tracking/positions').then(r => r.data.data || []).catch(() => []),
    ]).then(([st, pos]) => {
      setStatus(st)
      setPositions(pos)
    }).finally(() => setLoading(false))
  }, [])

  function refresh() {
    setLoading(true)
    api.get('/tracking/positions')
      .then(r => setPositions(r.data.data || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }

  function toggleSelect(pos) {
    setSelected(prev => {
      const exists = prev.find(p => p.id === pos.id || (p.placa && p.placa === pos.placa))
      if (exists) return prev.filter(p => p !== exists)
      if (prev.length >= MAX_MAP_DEVICES) return prev
      return [...prev, pos]
    })
  }

  function isSelected(pos) {
    return selected.some(p => p.id === pos.id || (p.placa && p.placa === pos.placa))
  }

  function openMap() {
    if (selected.length === 0) return
    setShowMap(true)
  }

  const filtered = positions.filter(p => {
    if (!search) return true
    const s = search.toLowerCase()
    return (p.placa || '').toLowerCase().includes(s) ||
      (p.veiculo_modelo || '').toLowerCase().includes(s) ||
      (p.client_nome || '').toLowerCase().includes(s)
  })

  const selectedWithCoords = selected.filter(p => p.latitude && p.longitude)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
        <h1 className="app-page-title" style={{ marginBottom: 0 }}>Mapa / Posições</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          {selected.length > 0 && (
            <button className="ios-btn ios-btn-primary" onClick={openMap}>
              Ver no Mapa ({selected.length}/{MAX_MAP_DEVICES})
            </button>
          )}
          <button className="ios-btn ios-btn-secondary" onClick={refresh}>Atualizar</button>
        </div>
      </div>

      {status && (
        <div className="ios-card" style={{ padding: 16, marginBottom: 16 }}>
          <span className={`ios-badge ${status.connected ? 'ios-badge-green' : 'ios-badge-red'}`}>
            {status.connected ? 'Traccar Conectado' : 'Traccar Desconectado'}
          </span>
          <span style={{ marginLeft: 10, fontSize: 14, color: 'var(--color-text-secondary)' }}>{status.message}</span>
        </div>
      )}

      {selected.length > 0 && (
        <div style={{
          padding: '10px 14px', marginBottom: 12, borderRadius: 8,
          background: 'rgba(0,122,255,0.08)', fontSize: 14, color: 'var(--color-blue)',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        }}>
          <span>{selected.length} dispositivo{selected.length > 1 ? 's' : ''} selecionado{selected.length > 1 ? 's' : ''} (máximo {MAX_MAP_DEVICES})</span>
          <button
            className="ios-btn ios-btn-plain"
            style={{ fontSize: 13, color: 'var(--color-red)' }}
            onClick={() => setSelected([])}
          >
            Limpar seleção
          </button>
        </div>
      )}

      <div className="ios-search" style={{ marginBottom: 16 }}>
        <span className="ios-search-icon">Q</span>
        <input type="text" placeholder="Buscar por placa, modelo, cliente..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : filtered.length === 0 ? (
        <div className="ios-card">
          <div className="ios-empty">
            <div className="ios-empty-icon">0</div>
            <div className="ios-empty-title">Nenhuma posição</div>
            <div className="ios-empty-text">Nenhum veículo com posição registrada.</div>
          </div>
        </div>
      ) : (
        <div className="ios-card" style={{ overflow: 'auto' }}>
          <table className="ios-table">
            <thead>
              <tr>
                <th style={{ width: 40 }}></th>
                <th>Placa</th>
                <th>Veículo</th>
                <th>Cliente</th>
                <th>Latitude</th>
                <th>Longitude</th>
                <th>Velocidade</th>
                <th>Ignição</th>
                <th>Atualizado</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, i) => {
                const sel = isSelected(p)
                const canSelect = sel || selected.length < MAX_MAP_DEVICES
                return (
                  <tr
                    key={i}
                    style={{
                      background: sel ? 'rgba(0,122,255,0.06)' : undefined,
                      cursor: canSelect ? 'pointer' : 'not-allowed',
                      opacity: !canSelect ? 0.5 : 1,
                    }}
                    onClick={() => canSelect && toggleSelect(p)}
                  >
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={sel}
                        disabled={!canSelect}
                        onChange={() => {}}
                        style={{ width: 18, height: 18, cursor: 'pointer' }}
                      />
                    </td>
                    <td style={{ fontWeight: 600, textTransform: 'uppercase' }}>{p.placa || '-'}</td>
                    <td style={{ textTransform: 'uppercase' }}>{p.veiculo_modelo || '-'}</td>
                    <td>{p.client_nome || '-'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{p.latitude ?? '-'}</td>
                    <td style={{ fontFamily: 'monospace', fontSize: 13 }}>{p.longitude ?? '-'}</td>
                    <td>{p.velocidade ?? '-'} km/h</td>
                    <td>
                      <span className={`ios-badge ${p.ignicao ? 'ios-badge-green' : 'ios-badge-gray'}`}>
                        {p.ignicao ? 'ON' : 'OFF'}
                      </span>
                    </td>
                    <td style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                      {p.updated_at ? new Date(p.updated_at).toLocaleString('pt-BR') : '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ======== MODAL MAPA ======== */}
      {showMap && (
        <div className="ios-modal-overlay" onClick={() => setShowMap(false)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 900, width: '95vw' }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setShowMap(false)}>Fechar</button>
              <h2>Mapa - {selected.length} Dispositivo{selected.length > 1 ? 's' : ''}</h2>
              <span />
            </div>
            <div className="ios-modal-body" style={{ padding: 0 }}>
              {selectedWithCoords.length === 0 ? (
                <div style={{ padding: 40, textAlign: 'center', color: 'var(--color-text-secondary)' }}>
                  Nenhum dispositivo selecionado possui coordenadas válidas.
                </div>
              ) : (
                <>
                  <div style={{
                    width: '100%', height: 450, borderRadius: 0, overflow: 'hidden',
                  }}>
                    <iframe
                      title="Mapa"
                      width="100%"
                      height="100%"
                      frameBorder="0"
                      style={{ border: 0 }}
                      src={`https://www.google.com/maps/embed/v1/view?key=&center=${selectedWithCoords[0].latitude},${selectedWithCoords[0].longitude}&zoom=12`}
                      onError={() => {}}
                    />
                    <div style={{
                      width: '100%', height: '100%', position: 'absolute', top: 0, left: 0,
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      background: '#f0f0f0', color: '#666', fontSize: 14,
                    }}>
                    </div>
                  </div>

                  <div style={{ padding: 16 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, color: 'var(--color-text-secondary)' }}>
                      DISPOSITIVOS NO MAPA
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedWithCoords.map((p, i) => (
                        <div key={i} style={{
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                          padding: '10px 14px', background: 'var(--color-bg-secondary)', borderRadius: 8,
                        }}>
                          <div>
                            <div style={{ fontWeight: 600, textTransform: 'uppercase' }}>{p.placa || 'S/Placa'}</div>
                            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                              {p.veiculo_modelo || '-'} {p.client_nome ? `- ${p.client_nome}` : ''}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 12, fontFamily: 'monospace' }}>
                              {p.latitude}, {p.longitude}
                            </div>
                            <div style={{ fontSize: 12 }}>
                              {p.velocidade ?? 0} km/h
                              <span className={`ios-badge ${p.ignicao ? 'ios-badge-green' : 'ios-badge-gray'}`} style={{ marginLeft: 6 }}>
                                {p.ignicao ? 'ON' : 'OFF'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: 16, padding: 12, background: 'rgba(255,149,0,0.08)', borderRadius: 8, fontSize: 13, color: 'var(--color-orange)' }}>
                      Para visualizar no mapa externo, copie as coordenadas e cole no Google Maps ou utilize a integração com Traccar/TrackMax.
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
