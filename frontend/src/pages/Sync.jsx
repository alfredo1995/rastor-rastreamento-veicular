import { useState, useEffect } from 'react'
import api from '../services/api'

export default function Sync() {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [testing, setTesting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const [syncResult, setSyncResult] = useState(null)

  useEffect(() => { fetchStatus() }, [])

  async function fetchStatus() {
    setLoading(true)
    try {
      const { data } = await api.get('/sync/status')
      setStatus(data.data)
    } catch {
      setStatus(null)
    } finally {
      setLoading(false)
    }
  }

  async function handleTest() {
    setTesting(true)
    setTestResult(null)
    try {
      const { data } = await api.post('/sync/test')
      setTestResult(data.data)
    } catch (err) {
      setTestResult({ connected: false, message: err.response?.data?.message || 'Erro ao testar.' })
    } finally {
      setTesting(false)
    }
  }

  async function handleSync() {
    if (!confirm('Iniciar sincronizacao? Dados existentes serao atualizados.')) return
    setSyncing(true)
    setSyncResult(null)
    try {
      const { data } = await api.post('/sync/execute')
      setSyncResult(data.data)
      fetchStatus()
    } catch (err) {
      setSyncResult({ message: err.response?.data?.message || 'Erro ao sincronizar.' })
    } finally {
      setSyncing(false)
    }
  }

  if (loading) {
    return <div className="ios-loading"><div className="ios-spinner" /></div>
  }

  // Modo manual
  if (!status || status.modo === 'manual') {
    return (
      <div>
        <h1 className="app-page-title">Sincronizacao</h1>
        <div className="ios-card" style={{ padding: 24, textAlign: 'center' }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>M</div>
          <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 8 }}>Modo Manual</div>
          <div style={{ color: 'var(--color-text-secondary)', fontSize: 14 }}>
            Esta empresa esta configurada em modo manual.
            Todos os dados devem ser cadastrados diretamente no sistema.
          </div>
          <div style={{ color: 'var(--color-text-secondary)', fontSize: 13, marginTop: 12 }}>
            Para ativar sincronizacao com plataforma de rastreamento,
            solicite ao administrador da plataforma alterar o modo para "API".
          </div>
        </div>
      </div>
    )
  }

  // Modo API
  const platformNames = {
    trackmax: 'TrackMax',
    traccar_v5: 'Traccar v5',
    traccar_v6: 'Traccar v6',
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
        <h1 className="app-page-title" style={{ marginBottom: 0 }}>Sincronizacao</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className="ios-btn ios-btn-secondary"
            onClick={handleTest}
            disabled={testing}
          >
            {testing ? 'Testando...' : 'Testar Conexao'}
          </button>
          <button
            className="ios-btn ios-btn-primary"
            onClick={handleSync}
            disabled={syncing}
          >
            {syncing ? 'Sincronizando...' : 'Sincronizar Agora'}
          </button>
        </div>
      </div>

      {/* Status cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 20 }}>
        <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Plataforma</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-blue)', marginTop: 4 }}>
            {platformNames[status.plataforma] || status.plataforma || '-'}
          </div>
        </div>
        <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Modo</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-blue)', marginTop: 4 }}>
            API
          </div>
        </div>
        <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Veiculos</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
            {status.counts?.vehicles || 0}
          </div>
        </div>
        <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Clientes</div>
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>
            {status.counts?.clients || 0}
          </div>
        </div>
        <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Ultima Sync</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>
            {status.ultima_sync
              ? new Date(status.ultima_sync).toLocaleString('pt-BR')
              : 'Nunca'}
          </div>
        </div>
      </div>

      {/* Conexao info */}
      <div className="ios-card" style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 12 }}>Configuracao da Conexao</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 14 }}>
          <div>
            <span style={{ color: 'var(--color-text-secondary)' }}>URL: </span>
            <span style={{ fontWeight: 500 }}>{status.url || '-'}</span>
          </div>
          <div>
            <span style={{ color: 'var(--color-text-secondary)' }}>Porta: </span>
            <span style={{ fontWeight: 500 }}>{status.porta || 'Padrao'}</span>
          </div>
        </div>
      </div>

      {/* Test result */}
      {testResult && (
        <div className="ios-card" style={{
          padding: 16, marginBottom: 16,
          borderLeft: `4px solid ${testResult.connected ? 'var(--color-green)' : 'var(--color-red)'}`,
        }}>
          <div style={{ fontWeight: 600, marginBottom: 4 }}>
            {testResult.connected ? 'Conexao OK' : 'Falha na Conexao'}
          </div>
          <div style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
            {testResult.message}
          </div>
        </div>
      )}

      {/* Sync result */}
      {syncResult && (
        <div className="ios-card" style={{ padding: 16, borderLeft: '4px solid var(--color-blue)' }}>
          <div style={{ fontWeight: 600, marginBottom: 12 }}>
            {syncResult.message || 'Resultado da Sincronizacao'}
          </div>
          {syncResult.synced_at && (
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
              Sincronizado em: {new Date(syncResult.synced_at).toLocaleString('pt-BR')}
            </div>
          )}
          {syncResult.results && Object.entries(syncResult.results).map(([key, r]) => (
            <div key={key} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '10px 0', borderBottom: '1px solid var(--color-separator)',
            }}>
              <div>
                <div style={{ fontWeight: 500, fontSize: 14 }}>{r.label || key}</div>
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                  Total: {r.total || 0}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                {r.created !== undefined && (
                  <span className="ios-badge ios-badge-green" style={{ marginRight: 4 }}>
                    +{r.created} novos
                  </span>
                )}
                {r.updated !== undefined && r.updated > 0 && (
                  <span className="ios-badge ios-badge-blue" style={{ marginRight: 4 }}>
                    {r.updated} atualizados
                  </span>
                )}
                {r.synced !== undefined && (
                  <span className="ios-badge ios-badge-blue">
                    {r.synced} sincronizados
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
