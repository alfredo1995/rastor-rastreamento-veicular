import { useState, useEffect } from 'react'
import api from '../services/api'

/**
 * O que cada rotina automática traz, em português de quem opera.
 * A chave é o nome técnico do job no agendador do backend.
 */
const ROTINAS = {
  'sync-posicoes': {
    label: 'Posições dos veículos',
    desc: 'Onde cada veículo está agora. É a única que precisa de ritmo curto.',
  },
  'sync-cadastros': {
    label: 'Clientes, geocercas, modelos e aparelhos',
    desc: 'Traz o cadastro da plataforma. Desligada, isso só acontece no botão "Sincronizar Agora".',
    aviso: 'Quando ligada, o que a plataforma informa substitui o que foi digitado aqui.',
  },
}

function quandoFoi(iso) {
  if (!iso) return 'ainda não rodou'
  const minutos = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutos < 1) return 'agora há pouco'
  if (minutos < 60) return `há ${minutos} min`
  if (minutos < 1440) return `há ${Math.floor(minutos / 60)} h`
  return new Date(iso).toLocaleString('pt-BR')
}

export default function Sync() {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [testing, setTesting] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [testResult, setTestResult] = useState(null)
  const [syncResult, setSyncResult] = useState(null)
  const [rotinas, setRotinas] = useState([])

  /**
   * Puxar UM rastreador da plataforma, por nome, placa ou IMEI.
   *
   * `POST /sync/device` existia e nenhuma tela o chamava — achado em
   * 25/08/2026 pela guarda de contrato de rotas. Ele resolve o caso do dia a
   * dia que a sincronizacao inteira nao resolve bem: o aparelho que acabou de
   * ser cadastrado na plataforma e que se quer aqui AGORA, sem varrer as 403
   * placas e sem esperar a rotina diaria.
   *
   * Quando o termo casa com mais de um, a rota devolve os candidatos em vez de
   * escolher por conta propria — importar o rastreador errado e pior que nao
   * importar nenhum.
   */
  const [termoDoDevice, setTermoDoDevice] = useState('')
  const [buscandoDevice, setBuscandoDevice] = useState(false)
  const [resultadoDevice, setResultadoDevice] = useState(null)

  useEffect(() => { fetchStatus(); fetchRotinas() }, [])

  // O estado das rotinas vem de /automations/workers, que já existe. Perfil
  // sem acesso a Automações recebe 403 — nesse caso a seção some, em vez de
  // a tela quebrar.
  async function fetchRotinas() {
    try {
      const { data } = await api.get('/automations/workers')
      setRotinas((data?.data ?? []).filter(w => w.nome in ROTINAS))
    } catch {
      setRotinas([])
    }
  }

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

  async function puxarDevice(e) {
    e?.preventDefault()
    const termo = termoDoDevice.trim()
    if (!termo) return
    setBuscandoDevice(true)
    setResultadoDevice(null)
    try {
      const { data } = await api.post('/sync/device', { termo })
      setResultadoDevice(data.data)
      fetchStatus()
    } catch (err) {
      setResultadoDevice({ message: err.response?.data?.message || 'Nao foi possivel puxar o rastreador.' })
    } finally {
      setBuscandoDevice(false)
    }
  }

  async function handleSync() {
    if (!confirm('Iniciar sincronizacao? Dados existentes serao atualizados.')) return
    setSyncing(true)
    setSyncResult(null)
    try {
      const { data } = await api.post('/sync/execute')
      fetchRotinas()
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

      {/* Puxar um rastreador especifico */}
      <div className="ios-card" style={{ padding: 16, marginBottom: 20 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 }}>
          Puxar um rastreador
        </div>
        <form onSubmit={puxarDevice} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input
            value={termoDoDevice}
            onChange={(e) => setTermoDoDevice(e.target.value)}
            placeholder="Nome, placa ou IMEI na plataforma"
            style={{
              flex: '1 1 260px', padding: '10px 12px', borderRadius: 10,
              border: '1px solid var(--color-separator)', fontSize: 14,
            }}
          />
          <button className="ios-btn ios-btn-secondary" type="submit" disabled={buscandoDevice || !termoDoDevice.trim()}>
            {buscandoDevice ? 'Puxando...' : 'Puxar'}
          </button>
        </form>

        {resultadoDevice && (
          <div style={{ marginTop: 12, fontSize: 13 }}>
            <div style={{ fontWeight: 600 }}>{resultadoDevice.message}</div>
            {/* Mais de um casou: a rota devolve os candidatos para quem opera
                escolher. Escolher sozinho importaria o rastreador errado. */}
            {resultadoDevice.candidatos?.length > 0 && (
              <div style={{ marginTop: 8 }}>
                {resultadoDevice.candidatos.map((c, i) => (
                  <div key={c.unique_id || i} style={{ color: 'var(--color-text-secondary)', fontSize: 12 }}>
                    {c.nome} · {c.unique_id}{c.imei ? ` · IMEI ${c.imei}` : ''}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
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
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Último cadastro sincronizado</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginTop: 4 }}>
            {status.ultima_sync
              ? new Date(status.ultima_sync).toLocaleString('pt-BR')
              : 'Nunca'}
          </div>
        </div>
      </div>

      {/* O que roda sozinho.
          Sem isto a tela dizia só "Última Sync" — e quem lia concluía que nada
          sincroniza entre um clique e outro, enquanto as posições chegam a
          cada 2 minutos. */}
      {rotinas.length > 0 && (
        <div className="ios-card" style={{ padding: 16, marginBottom: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>O que sincroniza sozinho</div>
          <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 14 }}>
            O botão "Sincronizar Agora" traz tudo na hora. Abaixo, o que acontece sem ninguém clicar.
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            {rotinas.map(r => {
              const info = ROTINAS[r.nome]
              const cor = r.ligado ? 'var(--color-green)' : 'var(--color-text-secondary)'
              return (
                <div key={r.nome} style={{
                  display: 'flex', alignItems: 'flex-start', gap: 10,
                  padding: '10px 12px', borderRadius: 8,
                  background: r.ligado ? 'rgba(52,199,89,0.06)' : 'rgba(120,120,128,0.06)',
                }}>
                  <span style={{ width: 9, height: 9, borderRadius: 5, background: cor, marginTop: 5, flexShrink: 0 }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 600, fontSize: 14 }}>{info.label}</span>
                      <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', color: cor }}>
                        {r.ligado ? r.agendamento : 'desligada'}
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>{info.desc}</div>
                    {info.aviso && (
                      <div style={{ fontSize: 12, color: 'var(--color-orange)', marginTop: 4 }}>{info.aviso}</div>
                    )}
                    <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                      {r.ligado ? `Última execução ${quandoFoi(r.ultima_execucao)}` : 'Só roda no botão acima'}
                      {r.ultimo_erro && <span style={{ color: 'var(--color-red)' }}> · falhou: {r.ultimo_erro}</span>}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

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
