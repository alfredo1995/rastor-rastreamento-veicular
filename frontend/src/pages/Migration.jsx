import { useState, useEffect } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'

export default function Migration() {
  const [step, setStep] = useState(0)

  // Step 0: Selecionar empresa
  const [tenants, setTenants] = useState([])
  const [loadingTenants, setLoadingTenants] = useState(true)
  const [selectedTenantId, setSelectedTenantId] = useState('')
  const [tenantSearch, setTenantSearch] = useState('')

  // Step 1: Plataformas (carregadas da API)
  const [platforms, setPlatforms] = useState([])
  const [platformKey, setPlatformKey] = useState('')
  const [loadingPlatforms, setLoadingPlatforms] = useState(true)

  // Step 2: Conexão (campos dinamicos)
  const [connFields, setConnFields] = useState({})
  const [connStatus, setConnStatus] = useState(null) // null, 'testing', 'ok', 'error'
  const [connMessage, setConnMessage] = useState('')

  // Step 3: Leitura
  const [sourceTables, setSourceTables] = useState([])
  const [reading, setReading] = useState(false)
  const [expandedTable, setExpandedTable] = useState(null)

  // Step 4: Mapping + Migração
  const [rastorTables, setRastorTables] = useState({})
  const [selectedTables, setSelectedTables] = useState([])
  const [mappings, setMappings] = useState([])
  const [migrating, setMigrating] = useState(false)
  const [migrationResults, setMigrationResults] = useState(null)

  const selectedPlatform = platforms.find(p => p.key === platformKey)
  const selectedTenant = tenants.find(t => String(t.id) === String(selectedTenantId))

  // Carregar empresas
  useEffect(() => {
    api.get('/admin/tenants?per_page=100')
      .then(res => setTenants(res.data.data || []))
      .catch(() => {})
      .finally(() => setLoadingTenants(false))
  }, [])

  // Carregar plataformas da API
  useEffect(() => {
    api.get('/migration/platforms')
      .then(res => setPlatforms(res.data.data || []))
      .catch(() => {})
      .finally(() => setLoadingPlatforms(false))
  }, [])

  function getConnPayload() {
    return { platform: platformKey, tenant_id: selectedTenantId, ...connFields }
  }

  const filteredTenants = tenants.filter(t => {
    if (!tenantSearch) return true
    const s = tenantSearch.toLowerCase()
    return (t.empresa_nome || '').toLowerCase().includes(s) || (t.cnpj || '').includes(s)
  })

  // Step 2: Testar conexao
  async function testConnection() {
    setConnStatus('testing')
    setConnMessage('')
    try {
      const res = await api.post('/migration/test-connection', getConnPayload())
      const d = res.data.data
      setConnStatus(d.connected ? 'ok' : 'error')
      setConnMessage(d.message)
    } catch (err) {
      setConnStatus('error')
      setConnMessage(err.response?.data?.message || 'Erro ao conectar')
    }
  }

  // Step 3: Ler tabelas da plataforma
  async function readTables() {
    setReading(true)
    setSourceTables([])
    try {
      const res = await api.post('/migration/read-tables', getConnPayload())
      setSourceTables(res.data.data.tables || [])
    } catch (err) {
      setConnMessage(err.response?.data?.message || 'Erro ao ler tabelas')
    } finally {
      setReading(false)
    }
  }

  // Step 4: Carregar tabelas RASTOR + mappings
  async function loadStep4() {
    setStep(4)
    try {
      const [tablesRes, mapRes] = await Promise.all([
        api.get('/migration/rastor-tables'),
        api.get('/migration/mapping', { params: { platform: platformKey } }),
      ])
      setRastorTables(tablesRes.data.data || {})
      setMappings(mapRes.data.data || [])
    } catch (err) {
      // Falha ao carregar tabelas e mapeamento: a tela fica sem opcoes e o
      // usuario nao entenderia o motivo sem isto no console.
      console.warn('nao foi possivel carregar tabelas/mapeamento da migracao', err)
    }
  }

  function toggleTable(key) {
    setSelectedTables(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    )
  }

  // Executar migração
  async function executeMigration() {
    if (!confirm(`Deseja migrar ${selectedTables.length} tabela(s)? Os dados serão inseridos no RASTOR.`)) return
    setMigrating(true)
    setMigrationResults(null)
    try {
      const res = await api.post('/migration/execute', {
        ...getConnPayload(),
        tables: selectedTables,
      })
      setMigrationResults(res.data.data)
    } catch (err) {
      setMigrationResults({ error: err.response?.data?.message || 'Erro na migração' })
    } finally {
      setMigrating(false)
    }
  }

  // Descricao amigavel do tipo de auth
  function authDescription(type) {
    switch (type) {
      case 'session': return 'Autenticação por sessão (email + senha)'
      case 'session_or_token': return 'Sessao (email + senha) ou Token API'
      case 'basic': return 'Autenticação básica (email + senha)'
      default: return ''
    }
  }

  return (
    <div>
      <PageHeader
        title="Migrar API"
        icon="MA"
        color="purple"
        subtitle={selectedTenant
          ? selectedTenant.empresa_nome
          : 'Ler a base de outra plataforma e trazer para o RASTOR.'}
      />

      {/* Stepper */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        {[
          { n: 0, label: 'Empresa' },
          { n: 1, label: 'Plataforma' },
          { n: 2, label: 'Conexão' },
          { n: 3, label: 'Leitura' },
          { n: 4, label: 'Migrar' },
        ].map(s => (
          <div key={s.n} style={{
            flex: 1, padding: '10px 0', textAlign: 'center', borderRadius: 8,
            background: step === s.n ? 'var(--color-blue)' : step > s.n ? 'rgba(52,199,89,0.15)' : 'var(--color-bg-secondary)',
            color: step === s.n ? 'white' : step > s.n ? 'var(--color-green)' : 'var(--color-text-secondary)',
            fontWeight: step === s.n ? 700 : 400, fontSize: 14,
          }}>
            {s.n + 1}. {s.label}
          </div>
        ))}
      </div>

      {/* STEP 0: Selecionar empresa */}
      {step === 0 && (
        <div className="ios-card" style={{ padding: 24 }}>
          <h2 style={{ marginBottom: 16, fontSize: 18 }}>Selecione a Empresa</h2>

          {loadingTenants ? (
            <div className="ios-loading"><div className="ios-spinner" /></div>
          ) : (
            <>
              <input
                type="text"
                placeholder="Buscar por nome ou CNPJ..."
                value={tenantSearch}
                onChange={e => setTenantSearch(e.target.value)}
                style={{
                  width: '100%', padding: '10px 14px', borderRadius: 10, marginBottom: 16,
                  border: '1px solid var(--color-border)', fontSize: 14,
                  background: 'var(--color-bg-secondary)',
                }}
              />

              <div style={{ display: 'grid', gap: 10, maxHeight: 400, overflowY: 'auto' }}>
                {filteredTenants.map(t => (
                  <div key={t.id} onClick={() => setSelectedTenantId(String(t.id))} style={{
                    padding: '14px 16px', borderRadius: 12, cursor: 'pointer',
                    border: String(selectedTenantId) === String(t.id) ? '2px solid var(--color-blue)' : '2px solid var(--color-border)',
                    background: String(selectedTenantId) === String(t.id) ? 'rgba(0,122,255,0.05)' : 'transparent',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 15 }}>{t.empresa_nome}</div>
                      <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                        CNPJ: {t.cnpj || '—'} &middot; {t.modo_operacao === 'api' ? 'API' : 'Manual'}
                      </div>
                    </div>
                    <span className={`ios-badge ${t.status === 'ativo' ? 'ios-badge-green' : 'ios-badge-red'}`}>
                      {t.status}
                    </span>
                  </div>
                ))}
                {filteredTenants.length === 0 && (
                  <p style={{ textAlign: 'center', color: 'var(--color-text-secondary)', padding: 20 }}>
                    Nenhuma empresa encontrada.
                  </p>
                )}
              </div>
            </>
          )}

          <div style={{ marginTop: 20, textAlign: 'right' }}>
            <button className="ios-btn ios-btn-primary" disabled={!selectedTenantId} onClick={() => setStep(1)}>
              Próximo
            </button>
          </div>
        </div>
      )}

      {/* STEP 1: Escolher plataforma */}
      {step === 1 && (
        <div className="ios-card" style={{ padding: 24 }}>
          <h2 style={{ marginBottom: 16, fontSize: 18 }}>Selecione a Plataforma de Origem</h2>

          {loadingPlatforms ? (
            <div className="ios-loading"><div className="ios-spinner" /></div>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {platforms.map(p => (
                <div key={p.key} onClick={() => { setPlatformKey(p.key); setConnFields({}); setConnStatus(null) }} style={{
                  padding: 16, borderRadius: 12, cursor: 'pointer',
                  border: platformKey === p.key ? '2px solid var(--color-blue)' : '2px solid var(--color-border)',
                  background: platformKey === p.key ? 'rgba(0,122,255,0.05)' : 'transparent',
                }}>
                  <div style={{ fontWeight: 600, fontSize: 16 }}>{p.nome}</div>
                  <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 4 }}>
                    {authDescription(p.auth_type)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-tertiary)', marginTop: 4 }}>
                    Tabelas: {p.tables.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(0)}>Voltar</button>
            <button className="ios-btn ios-btn-primary" disabled={!platformKey} onClick={() => setStep(2)}>
              Próximo
            </button>
          </div>
        </div>
      )}

      {/* STEP 2: Dados de conexao (campos dinamicos) */}
      {step === 2 && selectedPlatform && (
        <div className="ios-card" style={{ padding: 24 }}>
          <h2 style={{ marginBottom: 4, fontSize: 18 }}>Conexão com {selectedPlatform.nome}</h2>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>
            {authDescription(selectedPlatform.auth_type)}
          </p>

          <div className="ios-list">
            {(selectedPlatform.auth_fields || []).map(field => (
              <div key={field.key} className="ios-form-row">
                <label>
                  {field.label}
                  {field.required && <span style={{ color: 'var(--color-red)', marginLeft: 4 }}>*</span>}
                </label>
                <input
                  type={field.type || 'text'}
                  placeholder={field.placeholder || field.label}
                  value={connFields[field.key] || ''}
                  onChange={e => setConnFields(prev => ({ ...prev, [field.key]: e.target.value }))}
                  required={field.required}
                />
                {field.hint && (
                  <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 2, paddingLeft: 2 }}>
                    {field.hint}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Dica para Traccar v6 */}
          {selectedPlatform.auth_type === 'session_or_token' && (
            <div style={{
              marginTop: 12, padding: '10px 14px', borderRadius: 8,
              background: 'rgba(0,122,255,0.06)', fontSize: 13, color: 'var(--color-text-secondary)',
            }}>
              Preencha email + senha OU informe o Token API. Se ambos estiverem preenchidos, o token será usado.
            </div>
          )}

          <div style={{ marginTop: 16, display: 'flex', gap: 12, alignItems: 'center' }}>
            <button className="ios-btn ios-btn-secondary" onClick={testConnection}
              disabled={connStatus === 'testing' || !connFields.url}>
              {connStatus === 'testing' ? 'Testando...' : 'Testar Conexão'}
            </button>
            {connStatus === 'ok' && (
              <span style={{ color: 'var(--color-green)', fontWeight: 600, fontSize: 14 }}>
                Conectado com sucesso!
              </span>
            )}
            {connStatus === 'error' && (
              <span style={{ color: 'var(--color-red)', fontSize: 13 }}>{connMessage}</span>
            )}
          </div>

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(1)}>Voltar</button>
            <button className="ios-btn ios-btn-primary" disabled={connStatus !== 'ok'} onClick={() => setStep(3)}>
              Próximo
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Leitura das tabelas */}
      {step === 3 && (
        <div className="ios-card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, margin: 0 }}>Dados de {selectedPlatform?.nome}</h2>
            <button className="ios-btn ios-btn-primary" onClick={readTables} disabled={reading}>
              {reading ? 'Lendo...' : sourceTables.length ? 'Reler Dados' : 'Fazer Leitura'}
            </button>
          </div>

          {reading && <div className="ios-loading"><div className="ios-spinner" /></div>}

          {!reading && sourceTables.length === 0 && (
            <p style={{ color: 'var(--color-text-secondary)', textAlign: 'center', padding: 20 }}>
              Clique em "Fazer Leitura" para carregar os dados da plataforma.
            </p>
          )}

          {!reading && sourceTables.length > 0 && (
            <div style={{ display: 'grid', gap: 12 }}>
              {sourceTables.map(t => (
                <div key={t.key} style={{
                  border: '1px solid var(--color-border)', borderRadius: 10, overflow: 'hidden',
                }}>
                  <div onClick={() => setExpandedTable(expandedTable === t.key ? null : t.key)}
                    style={{
                      padding: '12px 16px', cursor: 'pointer', display: 'flex',
                      justifyContent: 'space-between', alignItems: 'center',
                      background: 'var(--color-bg-secondary)',
                    }}>
                    <div>
                      <strong>{t.label}</strong>
                      <span style={{ marginLeft: 10, color: 'var(--color-text-secondary)', fontSize: 13 }}>
                        ({t.key})
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                      <span className={`ios-badge ${t.count > 0 ? 'ios-badge-green' : 'ios-badge-gray'}`}>
                        {t.count} registros
                      </span>
                      <span style={{ fontSize: 12 }}>{expandedTable === t.key ? '▲' : '▼'}</span>
                    </div>
                  </div>

                  {expandedTable === t.key && t.count > 0 && (
                    <div style={{ overflow: 'auto', maxHeight: 400 }}>
                      <div style={{ padding: '8px 16px', fontSize: 12, color: 'var(--color-text-secondary)' }}>
                        Colunas: {t.columns.join(', ')}
                      </div>
                      <table className="ios-table" style={{ fontSize: 12 }}>
                        <thead>
                          <tr>
                            {t.columns.slice(0, 8).map(c => <th key={c}>{c}</th>)}
                            {t.columns.length > 8 && <th>...</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {(t.preview || []).map((row, i) => (
                            <tr key={i}>
                              {t.columns.slice(0, 8).map(c => (
                                <td key={c}>{typeof row[c] === 'object' ? JSON.stringify(row[c]) : String(row[c] ?? '')}</td>
                              ))}
                              {t.columns.length > 8 && <td>...</td>}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {t.count > 5 && (
                        <div style={{ padding: '8px 16px', fontSize: 12, color: 'var(--color-text-secondary)', textAlign: 'center' }}>
                          Mostrando 5 de {t.count} registros (preview)
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(2)}>Voltar</button>
            <button className="ios-btn ios-btn-primary" disabled={sourceTables.length === 0} onClick={loadStep4}>
              Próximo: Migrar
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Selecionar tabelas e migrar */}
      {step === 4 && (
        <div>
          <div className="ios-card" style={{ padding: 24, marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, marginBottom: 16 }}>Selecione as tabelas para migrar</h2>

            <div style={{ display: 'grid', gap: 10 }}>
              {sourceTables.filter(t => t.count > 0).map(t => {
                const map = mappings.find(m => m.source_table === t.key)
                return (
                  <div key={t.key} onClick={() => map && toggleTable(t.key)} style={{
                    padding: '12px 16px', borderRadius: 10, cursor: map ? 'pointer' : 'not-allowed',
                    border: selectedTables.includes(t.key) ? '2px solid var(--color-blue)' : '2px solid var(--color-border)',
                    background: selectedTables.includes(t.key) ? 'rgba(0,122,255,0.05)' : map ? 'transparent' : 'var(--color-bg-secondary)',
                    opacity: map ? 1 : 0.5,
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {selectedTables.includes(t.key) ? '☑ ' : '☐ '}
                        {t.label} ({t.count} registros)
                      </div>
                      {map && (
                        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                          → RASTOR: <strong>{map.rastor_table}</strong> ({Object.entries(map.fields).map(([s, r]) => `${s}→${r}`).join(', ')})
                        </div>
                      )}
                      {!map && <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>Sem mapeamento disponível</div>}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="ios-card" style={{ padding: 24, marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, marginBottom: 16 }}>Tabelas RASTOR (destino)</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {Object.entries(rastorTables).map(([key, t]) => (
                <div key={key} style={{
                  padding: 14, borderRadius: 10, border: '1px solid var(--color-border)',
                }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{t.label}</div>
                  <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                    {t.count} registros atuais
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 4 }}>
                    {t.columns.join(', ')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="ios-card" style={{ padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="ios-btn ios-btn-plain" onClick={() => setStep(3)}>Voltar</button>
              <button className="ios-btn ios-btn-primary" onClick={executeMigration}
                disabled={migrating || selectedTables.length === 0}>
                {migrating ? 'Migrando...' : `Migrar ${selectedTables.length} tabela(s)`}
              </button>
            </div>

            {migrating && (
              <div style={{ marginTop: 16, textAlign: 'center' }}>
                <div className="ios-spinner" />
                <p style={{ marginTop: 10, fontSize: 14 }}>Migrando dados, aguarde...</p>
              </div>
            )}

            {migrationResults && !migrationResults.error && (
              <div style={{ marginTop: 20 }}>
                <h3 style={{ marginBottom: 12 }}>Resultado da Migração</h3>
                {Object.entries(migrationResults.results || {}).map(([key, r]) => (
                  <div key={key} style={{
                    padding: '12px 16px', marginBottom: 8, borderRadius: 8,
                    background: r.status === 'done' ? 'rgba(52,199,89,0.08)' : r.status === 'error' ? 'rgba(255,59,48,0.08)' : 'var(--color-bg-secondary)',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong>{key}</strong>
                      <span className={`ios-badge ${r.status === 'done' ? 'ios-badge-green' : r.status === 'error' ? 'ios-badge-red' : 'ios-badge-gray'}`}>
                        {r.status === 'done' ? 'OK' : r.status}
                      </span>
                    </div>
                    {r.status === 'done' && (
                      <div style={{ fontSize: 13, marginTop: 4, color: 'var(--color-text-secondary)' }}>
                        → {r.table}: {r.imported} importados de {r.total}{r.errors > 0 ? `, ${r.errors} erros` : ''}
                      </div>
                    )}
                    {r.message && <div style={{ fontSize: 13, marginTop: 4 }}>{r.message}</div>}
                  </div>
                ))}
              </div>
            )}

            {migrationResults?.error && (
              <div style={{ marginTop: 16, padding: '12px 16px', borderRadius: 8, background: 'rgba(255,59,48,0.08)', color: 'var(--color-red)' }}>
                {migrationResults.error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
