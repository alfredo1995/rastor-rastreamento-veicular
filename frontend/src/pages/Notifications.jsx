import { useState, useEffect } from 'react'
import api from '../services/api'

export default function Notifications() {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    Promise.all([
      api.get('/notifications').then(r => r.data.data || []).catch(() => []),
      api.get('/notifications/unread-count').then(r => r.data.data?.count || 0).catch(() => 0),
    ]).then(([notifs, count]) => {
      setNotifications(notifs)
      setUnread(count)
    }).finally(() => setLoading(false))
  }, [])

  async function markAsRead(id) {
    await api.put(`/notifications/${id}`, { lida: true })
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, lida: 1 } : n))
    setUnread(prev => Math.max(0, prev - 1))
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <h1 className="app-page-title" style={{ marginBottom: 0 }}>Notificacoes</h1>
        {unread > 0 && <span className="ios-badge ios-badge-red">{unread} nao lida(s)</span>}
      </div>

      {loading ? (
        <div className="ios-loading"><div className="ios-spinner" /></div>
      ) : notifications.length === 0 ? (
        <div className="ios-card">
          <div className="ios-empty">
            <div className="ios-empty-icon">0</div>
            <div className="ios-empty-title">Nenhuma notificacao</div>
          </div>
        </div>
      ) : (
        <div className="ios-card">
          <div className="ios-list">
            {notifications.map(n => (
              <div key={n.id} className="ios-list-item" style={{
                padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                background: n.lida ? 'transparent' : 'rgba(0,122,255,0.04)',
              }}>
                <div>
                  <div style={{ fontWeight: n.lida ? 400 : 600, fontSize: 15 }}>{n.titulo}</div>
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{n.mensagem}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 4 }}>
                    {n.tipo && <span className="ios-badge ios-badge-gray" style={{ marginRight: 8 }}>{n.tipo}</span>}
                    {n.created_at ? new Date(n.created_at).toLocaleString('pt-BR') : ''}
                  </div>
                </div>
                {!n.lida && (
                  <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => markAsRead(n.id)}>
                    Marcar lida
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
