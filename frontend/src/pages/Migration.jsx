import { useState, useEffect } from 'react'
import api from '../services/api'
import PageHeader from '../components/PageHeader'

/**
 * Cabecalho de secao, no padrao do resto do painel: icone + titulo acima da
 * caixa. A tela usava `<h2>` solto DENTRO do cartao — cinco passos, cinco
 * titulos, nenhum com a cara dos cabecalhos das outras telas.
 */
function SecaoM({ icone, titulo, descricao, acao }) {
  return (
    <div className="ios-list-header" style={{
      padding: '4px 2px 8px', display: 'flex', alignItems: 'flex-start',
      gap: 8, flexWrap: 'wrap', justifyContent: 'space-between',
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flex: '1 1 240px', minWidth: 0 }}>
        <span style={{ fontSize: 16, lineHeight: 1.2 }} aria-hidden="true">{icone}</span>
        <span style={{ minWidth: 0 }}>
          {titulo}
          {descricao && (
            <span style={{
              display: 'block', marginTop: 3, fontSize: 12, fontWeight: 400,
              textTransform: 'none', letterSpacing: 0, lineHeight: 1.45,
              color: 'var(--color-text-secondary)',
            }}>{descricao}</span>
          )}
        </span>
      </div>
      {acao}
    </div>
  )
}

const CHIP_M = {
  blue:   { cor: '#007AFF', fundo: 'rgba(0,122,255,0.10)' },
  green:  { cor: '#34C759', fundo: 'rgba(52,199,89,0.14)' },
  orange: { cor: '#FF9500', fundo: 'rgba(255,149,0,0.14)' },
  red:    { cor: '#FF3B30', fundo: 'rgba(255,59,48,0.12)' },
  gray:   { cor: 'var(--color-text-secondary)', fundo: 'var(--color-surface-tertiary)' },
}

function ChipM({ cor = 'gray', icone, children }) {
  const c = CHIP_M[cor] ?? CHIP_M.gray
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 5,
      padding: '3px 10px', borderRadius: 999,
      fontSize: 12, fontWeight: 600, lineHeight: 1.4, whiteSpace: 'nowrap',
      color: c.cor, background: c.fundo,
    }}>
      {icone && <span aria-hidden="true">{icone}</span>}
      {children}
    </span>
  )
}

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

      {/* Os cinco passos. Eram cinco blocos em `flex: 1` sem quebra: num
          celular de 360px cada um ficava com 64px e "Plataforma" virava uma
          coluna de letras. Agora quebram em duas linhas, e o passo JA FEITO
          leva um ✓ — a cor sozinha (verde claro) nao dizia se o passo estava
          concluido ou apenas disponivel. */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {[
          { n: 0, label: 'Empresa',    icone: '🏢' },
          { n: 1, label: 'Plataforma', icone: '🔌' },
          { n: 2, label: 'Conexão',    icone: '🔑' },
          { n: 3, label: 'Leitura',    icone: '📥' },
          { n: 4, label: 'Migrar',     icone: '🚚' },
        ].map(s => {
          const feito = step > s.n
          const agora = step === s.n
          return (
            <div key={s.n} style={{
              flex: '1 1 110px', padding: '9px 10px', textAlign: 'center', borderRadius: 10,
              background: agora ? 'var(--color-blue)' : feito ? 'rgba(52,199,89,0.14)' : 'var(--color-surface-tertiary)',
              color: agora ? 'white' : feito ? 'var(--color-green)' : 'var(--color-text-secondary)',
              fontWeight: agora || feito ? 700 : 500, fontSize: 13,
              border: agora ? '1px solid var(--color-blue)' : '1px solid transparent',
            }}>
              <span aria-hidden="true" style={{ marginRight: 5 }}>{feito ? '✓' : s.icone}</span>
              {s.label}
            </div>
          )
        })}
      </div>

      {/* STEP 0: Selecionar empresa */}
      {step === 0 && (
        <>
        <SecaoM
          icone="🏢"
          titulo="Para qual empresa"
          descricao="A base lida entra NESTA empresa. Migração é escrita em cima de dado real — escolha com cuidado."
        />
        <div className="ios-card" style={{ padding: 20 }}>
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
                  <div className="ios-empty" style={{ padding: '26px 10px' }}>
                    <div style={{ fontSize: 40, marginBottom: 8, lineHeight: 1 }}>🔍</div>
                    <div className="ios-empty-title">Nenhuma empresa encontrada</div>
                    <div className="ios-empty-text">
                      {tenantSearch
                        ? <>Nada bate com <strong>{tenantSearch}</strong>. A busca olha nome e CNPJ.</>
                        : 'Não há empresa cadastrada na plataforma.'}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          <div style={{ marginTop: 20, textAlign: 'right' }}>
            <button className="ios-btn ios-btn-primary" disabled={!selectedTenantId} onClick={() => setStep(1)}>
              Próximo →
            </button>
          </div>
        </div>
        </>
      )}

      {/* STEP 1: Escolher plataforma */}
      {step === 1 && (
        <>
        <SecaoM
          icone="🔌"
          titulo="De onde vem o dado"
          descricao="A plataforma que a empresa usa hoje. Cada uma autentica de um jeito, e os campos do próximo passo mudam conforme a escolha."
        />
        <div className="ios-card" style={{ padding: 20 }}>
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
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {p.tables.map(t => <ChipM key={t} icone="🗂">{t}</ChipM>)}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(0)}>← Voltar</button>
            <button className="ios-btn ios-btn-primary" disabled={!platformKey} onClick={() => setStep(2)}>
              Próximo →
            </button>
          </div>
        </div>
        </>
      )}

      {/* STEP 2: Dados de conexao (campos dinamicos) */}
      {step === 2 && selectedPlatform && (
        <>
        <SecaoM
          icone="🔑"
          titulo={`Acesso à ${selectedPlatform.nome}`}
          descricao={authDescription(selectedPlatform.auth_type)}
        />
        <div className="ios-card" style={{ padding: 20 }}>
          <div className="ios-list" style={{ background: 'var(--color-surface-secondary)' }}>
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
              marginTop: 12, padding: '10px 14px', borderRadius: 10,
              background: 'rgba(0,122,255,0.08)', borderLeft: '3px solid var(--color-blue)',
              fontSize: 13, color: 'var(--color-text-secondary)',
            }}>
              <strong>💡 Dica:</strong> preencha e-mail + senha <em>ou</em> informe o Token API.
              {' '}Com os dois preenchidos, vale o token.
            </div>
          )}

          <div style={{ marginTop: 16, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="ios-btn ios-btn-secondary" onClick={testConnection}
              disabled={connStatus === 'testing' || !connFields.url}>
              {connStatus === 'testing' ? '⏳ Testando...' : '🔌 Testar conexão'}
            </button>
            {connStatus === 'ok'    && <ChipM cor="green" icone="✅">Conectado</ChipM>}
            {connStatus === 'error' && <ChipM cor="red"   icone="⚠️">{connMessage}</ChipM>}
          </div>

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(1)}>← Voltar</button>
            <button className="ios-btn ios-btn-primary" disabled={connStatus !== 'ok'} onClick={() => setStep(3)}>
              Próximo →
            </button>
          </div>
        </div>
        </>
      )}

      {/* STEP 3: Leitura das tabelas */}
      {step === 3 && (
        <>
        <SecaoM
          icone="📥"
          titulo={`O que existe na ${selectedPlatform?.nome ?? 'plataforma'}`}
          descricao="A leitura só OLHA: nada entra no RASTOR neste passo. Confira a amostra antes de migrar."
          acao={
            <button className="ios-btn ios-btn-primary ios-btn-sm" onClick={readTables} disabled={reading}>
              {reading ? '⏳ Lendo...' : sourceTables.length ? '🔄 Reler' : '📥 Fazer leitura'}
            </button>
          }
        />
        <div className="ios-card" style={{ padding: 20 }}>
          {reading && <div className="ios-loading"><div className="ios-spinner" /></div>}

          {!reading && sourceTables.length === 0 && (
            <div className="ios-empty" style={{ padding: '26px 10px' }}>
              <div style={{ fontSize: 40, marginBottom: 8, lineHeight: 1 }}>📥</div>
              <div className="ios-empty-title">Nada lido ainda</div>
              <div className="ios-empty-text">
                Toque em <strong>Fazer leitura</strong> para ver quantos registros existem em cada
                {' '}tabela da plataforma, com uma amostra de cinco linhas. A leitura não escreve nada.
              </div>
            </div>
          )}

          {!reading && sourceTables.length > 0 && (
            <div style={{ display: 'grid', gap: 12 }}>
              {sourceTables.map(t => (
                /* Borda VERDE na tabela que tem dado, cinza na vazia: as
                   duas vinham com a mesma moldura, e a contagem era um selo
                   pequeno no canto direito. Tabela vazia nao migra nada. */
                <div key={t.key} style={{
                  border: '1px solid var(--color-border)',
                  borderLeft: `4px solid ${t.count > 0 ? 'var(--color-green)' : 'var(--color-text-tertiary)'}`,
                  borderRadius: 10, overflow: 'hidden',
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
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <ChipM cor={t.count > 0 ? 'green' : 'gray'} icone={t.count > 0 ? '📊' : '∅'}>
                        {t.count} {t.count === 1 ? 'registro' : 'registros'}
                      </ChipM>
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

          <div style={{ marginTop: 20, display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(2)}>← Voltar</button>
            <button className="ios-btn ios-btn-primary" disabled={sourceTables.length === 0} onClick={loadStep4}>
              Próximo: migrar →
            </button>
          </div>
        </div>
        </>
      )}

      {/* STEP 4: Selecionar tabelas e migrar */}
      {step === 4 && (
        <div>
          <SecaoM
            icone="☑️"
            titulo="O que migrar"
            descricao="Só tabela com mapeamento pode ser escolhida — sem mapeamento o RASTOR não sabe em qual coluna guardar o quê."
          />
          <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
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
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600 }}>
                        {selectedTables.includes(t.key) ? '☑ ' : '☐ '}
                        {t.label}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        <ChipM cor="green" icone="📊">{t.count} {t.count === 1 ? 'registro' : 'registros'}</ChipM>
                        {map
                          ? <ChipM cor="blue" icone="➡️">RASTOR: {map.rastor_table}</ChipM>
                          : <ChipM cor="orange" icone="⚠️">Sem mapeamento</ChipM>}
                      </div>
                      {map && (
                        <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 6, lineHeight: 1.45 }}>
                          {Object.entries(map.fields).map(([a, b]) => `${a} → ${b}`).join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <SecaoM
            icone="🎯"
            titulo="Para onde vai"
            descricao="Quanto cada tabela do RASTOR já tem HOJE. Tabela com conteúdo vai receber dado por cima — confira antes."
          />
          <div className="ios-card" style={{ padding: 20, marginBottom: 16 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
              {Object.entries(rastorTables).map(([key, t]) => (
                /* Borda LARANJA quando o destino ja tem dado: migrar para
                   tabela cheia nao e o mesmo que migrar para tabela vazia, e
                   a contagem vinha em cinza do mesmo tamanho das colunas. */
                <div key={key} style={{
                  padding: 14, borderRadius: 10, border: '1px solid var(--color-border)',
                  borderLeft: `4px solid ${t.count > 0 ? 'var(--color-orange)' : 'var(--color-green)'}`,
                }}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{t.label}</div>
                  <div style={{ marginTop: 7 }}>
                    <ChipM cor={t.count > 0 ? 'orange' : 'green'} icone={t.count > 0 ? '📦' : '🆕'}>
                      {t.count > 0 ? `${t.count} já no RASTOR` : 'vazia'}
                    </ChipM>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', marginTop: 7, lineHeight: 1.45 }}>
                    {t.columns.join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <SecaoM
            icone="🚚"
            titulo="Executar"
            descricao="A partir daqui o dado é ESCRITO no RASTOR, e não há desfazer nesta tela."
          />
          <div className="ios-card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
              <button className="ios-btn ios-btn-plain" onClick={() => setStep(3)}>← Voltar</button>
              <button className="ios-btn ios-btn-primary" onClick={executeMigration}
                disabled={migrating || selectedTables.length === 0}>
                {migrating ? '⏳ Migrando...' : `🚚 Migrar ${selectedTables.length} tabela(s)`}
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
                <div className="ios-list-header" style={{ padding: '4px 2px 8px' }}>
                  📋 Resultado
                </div>
                {Object.entries(migrationResults.results || {}).map(([key, r]) => {
                  const ok = r.status === 'done'
                  const ruim = r.status === 'error'
                  /* `imported de total` com erro no meio era texto corrido: uma
                     migracao que trouxe 3 de 900 tinha a mesma cara de uma que
                     trouxe 900 de 900. */
                  return (
                    <div key={key} style={{
                      padding: '12px 16px', marginBottom: 8, borderRadius: 10,
                      borderLeft: `4px solid ${ok ? 'var(--color-green)' : ruim ? 'var(--color-red)' : 'var(--color-text-tertiary)'}`,
                      background: ok ? 'rgba(52,199,89,0.08)' : ruim ? 'rgba(255,59,48,0.08)' : 'var(--color-surface-tertiary)',
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{key}</strong>
                        <ChipM cor={ok ? 'green' : ruim ? 'red' : 'gray'} icone={ok ? '✅' : ruim ? '⚠️' : '⏸'}>
                          {ok ? 'Concluída' : ruim ? 'Falhou' : r.status}
                        </ChipM>
                      </div>
                      {ok && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          <ChipM cor="blue"  icone="🗂">{r.table}</ChipM>
                          <ChipM cor="green" icone="✅">{r.imported} de {r.total} importados</ChipM>
                          {r.errors > 0 && <ChipM cor="red" icone="⚠️">{r.errors} com erro</ChipM>}
                        </div>
                      )}
                      {r.message && <div style={{ fontSize: 13, marginTop: 6, lineHeight: 1.45 }}>{r.message}</div>}
                    </div>
                  )
                })}
              </div>
            )}

            {migrationResults?.error && (
              <div style={{
                marginTop: 16, padding: '12px 16px', borderRadius: 10,
                borderLeft: '4px solid var(--color-red)',
                background: 'rgba(255,59,48,0.08)', color: 'var(--color-red)',
              }}>
                ⚠️ {migrationResults.error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
