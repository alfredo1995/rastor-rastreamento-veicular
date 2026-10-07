import { useState, useEffect } from 'react'
import api, { carregarTodos } from '../services/api'
import { caixaDoPainel } from '../utils/formatting'
import PageHeader from '../components/PageHeader'

const ENTITY_TYPES = [
  { value: 'vehicles', label: 'Veículos', fields: [
    { key: 'placa', label: 'Placa', required: true },
    { key: 'marca', label: 'Marca' },
    { key: 'modelo', label: 'Modelo' },
    { key: 'ano_fabricacao', label: 'Ano Fab.' },
    { key: 'ano_modelo', label: 'Ano Modelo' },
    { key: 'cor', label: 'Cor' },
    { key: 'chassi', label: 'Chassi' },
    { key: 'tipo_veiculo', label: 'Tipo Veículo' },
    { key: 'combustivel', label: 'Combustível' },
    { key: 'municipio', label: 'Município' },
    { key: 'uf', label: 'UF' },
    { key: 'renavam', label: 'Renavam' },
    { key: 'status', label: 'Status' },
  ]},
  { value: 'clients', label: 'Clientes', fields: [
    { key: 'nome', label: 'Nome', required: true },
    { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
    { key: 'email', label: 'E-mail' },
    { key: 'telefone', label: 'Telefone' },
    { key: 'endereco', label: 'Endereço' },
    { key: 'cidade', label: 'Cidade' },
    { key: 'estado', label: 'UF' },
    { key: 'cep', label: 'CEP' },
  ]},
  { value: 'devices', label: 'Dispositivos', fields: [
    { key: 'imei', label: 'IMEI', required: true },
    { key: 'modelo', label: 'Modelo' },
    // Gravado em `devices.identificador` — a coluna `numero_serie` nunca
    // existiu, e ate 17/09/2026 toda linha preenchida aqui virava erro.
    { key: 'numero_serie', label: 'Nº Série' },
    { key: 'status', label: 'Status' },
  ]},
  { value: 'chips', label: 'Chips', fields: [
    { key: 'iccid', label: 'ICCID', required: true },
    { key: 'numero', label: 'Número' },
    { key: 'linha', label: 'Linha' },
    { key: 'telefone', label: 'Telefone' },
    { key: 'operadora', label: 'Operadora' },
    { key: 'apn', label: 'APN' },
    { key: 'pacote_dados', label: 'Pacote de Dados' },
    { key: 'fornecedor', label: 'Fornecedor' },
    { key: 'valor', label: 'Valor' },
    { key: 'status', label: 'Status' },
  ]},
  // A planilha de contatos que a empresa nova ja tem antes de existir sistema
  // (export do WhatsApp Business, do CRM antigo, a planilha do vendedor). Até
  // 07/10/2026 o funil só aceitava lead digitado um por um.
  //
  // `estagio` e `origem` são códigos que o código compara, não texto livre: o
  // servidor aceita "Em negociação" e "Facebook" e converte, mas recusa a
  // linha com um valor que não existe — estágio inventado não dá erro em
  // lugar nenhum e faz o lead desaparecer do quadro do funil.
  { value: 'leads', label: 'Leads (Funil)', fields: [
    { key: 'nome', label: 'Nome', required: true },
    { key: 'telefone', label: 'Telefone' },
    { key: 'whatsapp', label: 'WhatsApp' },
    { key: 'email', label: 'E-mail' },
    { key: 'cidade', label: 'Cidade' },
    { key: 'estagio', label: 'Estágio' },
    { key: 'origem', label: 'Origem' },
    { key: 'cpf_cnpj', label: 'CPF/CNPJ' },
    { key: 'email_secundario', label: 'E-mail secundário' },
    { key: 'endereco', label: 'Endereço' },
    { key: 'estado', label: 'UF' },
    { key: 'cep', label: 'CEP' },
    { key: 'veiculo_marca', label: 'Marca do Veículo' },
    { key: 'veiculo_modelo', label: 'Modelo do Veículo' },
    { key: 'veiculo_ano', label: 'Ano do Veículo' },
    { key: 'veiculo_placa', label: 'Placa' },
    // Tipo e cor existem no cadastro do lead desde 07/10/2026 e sao o que
    // DESENHA o icone no funil. Ficaram de fora desta lista por um dia, e o
    // efeito foi exatamente o que a importacao de planilha faz de pior: a
    // coluna "Tipo" da planilha caia no "— Ignorar —" sem ninguem notar, e as
    // oito linhas entravam com o desenho generico.
    { key: 'veiculo_tipo', label: 'Tipo do Veículo' },
    { key: 'veiculo_cor', label: 'Cor do Veículo' },
    { key: 'veiculo_quantidade', label: 'Qtd. Veículos' },
    { key: 'plano', label: 'Plano' },
    { key: 'valor_estimado', label: 'Valor Estimado' },
    { key: 'observacao', label: 'Observação' },
    { key: 'vendedor_email', label: 'E-mail do Vendedor' },
  ]},
]

/**
 * Campos que o painel grava em MINUSCULAS, nas entidades importaveis.
 *
 * A lista nao e uma opiniao desta tela: e a mesma excecao ja declarada nos
 * formularios (`lowercase: true` em APNs, `caixa: 'baixa'` no protocolo do
 * modelo). Importar `trackmax.br` como `TRACKMAX.BR` poria o mesmo APN
 * escrito de dois jeitos lado a lado na tela de APNs — e o chip importado
 * apontaria para um APN que a lista nao reconhece.
 */
const CAMPOS_EM_MINUSCULAS = new Set(['email', 'apn', 'usuario', 'senha', 'site', 'protocolo'])

/**
 * Campos que ficam EXATAMENTE como a planilha trouxe.
 *
 * `estagio` e `origem` são códigos de opção, a mesma exceção que o servidor já
 * declara em `CAIXA_DO_LEAD`. Mostrar "NEGOCIAÇÃO" na revisão faria a tela
 * discordar do que vai ser gravado — quem confere cem linhas compara com a
 * planilha aberta ao lado.
 */
const CAMPOS_INTOCADOS = new Set(['estagio', 'origem'])

function ficaEmMinusculas(chave) {
  return CAMPOS_EM_MINUSCULAS.has(String(chave)) || String(chave).includes('email')
}

/**
 * O nome da coluna sem acento, sem caixa e sem separador.
 *
 * O acento TEM de sair antes do descarte de símbolos, e não é detalhe: com
 * `replace(/[^a-z0-9]/g, '')` sozinho, "Endereço" virava `endereo` e deixava
 * de casar com o campo `endereco` — a coluna aparecia como "ignorada" num
 * arquivo em português, que é o único idioma em que estas planilhas chegam.
 * Valia para Observação, Município, Combustível e Veículo também.
 */
const semSeparador = (t) =>
  String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * O cabeçalho que as planilhas REAIS trazem -> o campo desta tela.
 *
 * Ninguém exporta contato com o nome das colunas deste banco: vem "Celular",
 * "Obs", "Etapa", "Qtd Veículos", "Responsável". Sem os apelidos a coluna
 * nasce como "— Ignorar —", e quem está importando 300 linhas tem de mapear à
 * mão o que a ferramenta já sabia adivinhar.
 *
 * Só vale se o campo existir na entidade escolhida, e o nome EXATO sempre
 * vence o apelido: `marca` é campo de Veículos e apelido de `veiculo_marca`
 * em Leads, e cada um fica no seu.
 *
 * O servidor tem a lista equivalente (`APELIDOS` em `bulk-import.routes.ts`),
 * que vale para quem chama a API direto — esta tela manda as colunas já
 * mapeadas. As duas podem divergir sem quebrar nada: o passo "Mapear Colunas"
 * é a rede embaixo das duas, e mostra o nome e um exemplo de cada coluna.
 */
const APELIDOS_DE_COLUNA = {
  celular: 'whatsapp', whats: 'whatsapp', zap: 'whatsapp', whatsapp2: 'whatsapp',
  fone: 'telefone', telefone1: 'telefone', fixo: 'telefone',
  cpf: 'cpf_cnpj', cnpj: 'cpf_cnpj', documento: 'cpf_cnpj', doc: 'cpf_cnpj',
  uf: 'estado',
  marca: 'veiculo_marca', modelo: 'veiculo_modelo', ano: 'veiculo_ano', placa: 'veiculo_placa',
  qtd: 'veiculo_quantidade', quantidade: 'veiculo_quantidade',
  qtdveiculos: 'veiculo_quantidade', veiculos: 'veiculo_quantidade',
  etapa: 'estagio', fase: 'estagio', funil: 'estagio',
  valor: 'valor_estimado', ticket: 'valor_estimado',
  obs: 'observacao', observacoes: 'observacao', anotacoes: 'observacao',
  vendedor: 'vendedor_email', responsavel: 'vendedor_email', consultor: 'vendedor_email',
  serie: 'numero_serie', numeroserie: 'numero_serie',
}

function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim())
  if (lines.length < 2) return { headers: [], rows: [] }
  const firstLine = lines[0]
  const sep = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ','
  const headers = lines[0].split(sep).map(h => h.trim().replace(/^["']|["']$/g, ''))
  const rows = []
  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(sep).map(v => v.trim().replace(/^["']|["']$/g, ''))
    if (vals.some(v => v)) {
      const row = {}
      headers.forEach((h, idx) => { row[h] = vals[idx] || '' })
      rows.push(row)
    }
  }
  return { headers, rows }
}

function isValidPlaca(placa) {
  if (!placa || placa.length < 7) return false
  const clean = placa.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  return /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(clean)
}

export default function BulkImport() {
  const [tenants, setTenants] = useState([])
  const [selectedTenant, setSelectedTenant] = useState('')
  const [entityType, setEntityType] = useState('vehicles')
  // Só vale para chips: é a única entidade em que a planilha chega depois
  // do cadastro, para completar o que a plataforma não informa.
  const [modo, setModo] = useState('completar')
  const [file, setFile] = useState(null)
  const [parsed, setParsed] = useState(null)
  const [mapping, setMapping] = useState({})
  const [step, setStep] = useState(1) // 1=upload, 2=mapear, 3=editar, 4=migrar
  const [editRows, setEditRows] = useState([])
  const [editingRow, setEditingRow] = useState(null) // index
  const [editForm, setEditForm] = useState({})
  const [lookingUp, setLookingUp] = useState({}) // { rowIndex: true }
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    // Mesma armadilha da tela de veiculos: per_page=500 e recusado com 422
    // (teto de 100) e o catch vazio deixava o seletor de empresas em branco.
    carregarTodos('/admin/tenants').then(setTenants).catch(() => {})
  }, [])

  const entityConfig = ENTITY_TYPES.find(e => e.value === entityType)
  const fieldKeys = entityConfig.fields.map(f => f.key)

  function resetAll() {
    setFile(null)
    setParsed(null)
    setMapping({})
    setEditRows([])
    setEditingRow(null)
    setResult(null)
    setError('')
    setStep(1)
  }

  function handleFileChange(e) {
    const f = e.target.files[0]
    if (!f) return
    setFile(f)
    setParsed(null)
    setMapping({})
    setEditRows([])
    setResult(null)
    setError('')

    const reader = new FileReader()
    reader.onload = (ev) => {
      const text = ev.target.result
      const data = parseCSV(text)
      if (data.rows.length === 0) {
        setError('Nenhum dado encontrado na planilha.')
        return
      }
      setParsed(data)
      // Auto-map
      const autoMap = {}
      data.headers.forEach(h => {
        const normalized = semSeparador(h)
        // Exato, depois o apelido, e só então o parcial MAIS LONGO.
        //
        // Sem o desempate por tamanho, a coluna "E-mail secundário" cai em
        // `email` — o primeiro da lista cujo nome está contido nela — e os
        // dois e-mails do contato entram como um só, sem erro nenhum. A ordem
        // dos campos na tela deixava de ser cosmética e passava a decidir o
        // que se perde.
        const exato = fieldKeys.find(f => semSeparador(f) === normalized)
        const apelido = APELIDOS_DE_COLUNA[normalized]
        const parcial = fieldKeys
          .filter(f => normalized.includes(semSeparador(f)) || semSeparador(f).includes(normalized))
          .sort((a, b) => semSeparador(b).length - semSeparador(a).length)[0]
        const match = exato
          || (fieldKeys.includes(apelido) ? apelido : null)
          || parcial
        if (match) autoMap[h] = match
      })
      setMapping(autoMap)
      setStep(2)
    }
    reader.readAsText(f, 'UTF-8')
  }

  function buildEditRows() {
    if (!parsed) return
    const mappedHeaders = Object.entries(mapping).filter(([, v]) => v)
    if (mappedHeaders.length === 0) {
      setError('Mapeie pelo menos um campo.')
      return
    }
    const rows = parsed.rows.map((row, idx) => {
      const mapped = { _index: idx, _status: 'pendente', _errors: [] }
      mappedHeaders.forEach(([header, field]) => {
        let val = row[header] || ''
        // A MESMA caixa das telas de cadastro, e nao so para veiculos.
        //
        // Ate 28/09/2026 so `vehicles` subia em maiusculas. Cliente importado
        // de planilha entrava como estava no arquivo — "Rua das Flores",
        // "sao paulo" — enquanto o mesmo cliente digitado na tela entrava
        // "RUA DAS FLORES". Quem importa nao ve a diferenca no dia; ela
        // aparece depois, na busca que nao acha e no relatorio que conta a
        // mesma cidade duas vezes.
        //
        // E-mail fica de fora, em minusculas: e endereco de envio, e a caixa
        // nao o identifica — mas duas grafias do mesmo endereco contam como
        // dois contatos.
        if (typeof val === 'string' && !CAMPOS_INTOCADOS.has(field)) {
          val = ficaEmMinusculas(field) ? val.toLowerCase() : caixaDoPainel(val)
        }
        mapped[field] = val
      })
      // Validar placa para veículos
      if (entityType === 'vehicles') {
        if (!mapped.placa) {
          mapped._errors.push('Placa obrigatória')
          mapped._status = 'erro'
        } else if (!isValidPlaca(mapped.placa)) {
          mapped._errors.push('Placa inválida')
          mapped._status = 'erro'
        } else {
          mapped.placa = mapped.placa.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
          mapped._status = 'ok'
        }
      } else {
        const requiredFields = entityConfig.fields.filter(f => f.required)
        requiredFields.forEach(f => {
          if (!mapped[f.key]) {
            mapped._errors.push(`${f.label} obrigatório`)
            mapped._status = 'erro'
          }
        })
        if (mapped._errors.length === 0) mapped._status = 'ok'
      }
      return mapped
    }).filter(r => Object.keys(r).length > 3) // tem pelo menos 1 campo além de _index, _status, _errors
    setEditRows(rows)
    setStep(3)
    setError('')
  }

  function openEditRow(idx) {
    const row = editRows[idx]
    const form = {}
    fieldKeys.forEach(k => { form[k] = row[k] || '' })
    setEditForm(form)
    setEditingRow(idx)
  }

  function saveEditRow() {
    if (editingRow === null) return
    const updated = [...editRows]
    const row = { ...updated[editingRow] }
    fieldKeys.forEach(k => { row[k] = editForm[k] || '' })
    // Revalidar
    row._errors = []
    if (entityType === 'vehicles') {
      if (!row.placa) { row._errors.push('Placa obrigatória') }
      else if (!isValidPlaca(row.placa)) { row._errors.push('Placa inválida') }
      else { row.placa = row.placa.replace(/[^A-Za-z0-9]/g, '').toUpperCase() }
    } else {
      entityConfig.fields.filter(f => f.required).forEach(f => {
        if (!row[f.key]) row._errors.push(`${f.label} obrigatório`)
      })
    }
    row._status = row._errors.length === 0 ? 'ok' : 'erro'
    updated[editingRow] = row
    setEditRows(updated)
    setEditingRow(null)
  }

  function removeRow(idx) {
    setEditRows(prev => prev.filter((_, i) => i !== idx))
  }

  async function lookupPlaca(idx) {
    const row = editRows[idx]
    const placa = (row.placa || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
    if (!placa || placa.length < 7) return
    setLookingUp(prev => ({ ...prev, [idx]: true }))
    try {
      const { data } = await api.get('/plates/lookup', { params: { placa } })
      const fields = data.data?.fields || {}
      const updated = [...editRows]
      const r = { ...updated[idx] }
      if (fields.marca) r.marca = (fields.marca || '').toUpperCase()
      if (fields.modelo) r.modelo = (fields.modelo || '').toUpperCase()
      if (fields.ano_fabricacao) r.ano_fabricacao = fields.ano_fabricacao
      if (fields.ano_modelo) r.ano_modelo = fields.ano_modelo
      if (fields.cor) r.cor = (fields.cor || '').toUpperCase()
      if (fields.chassi) r.chassi = (fields.chassi || '').toUpperCase()
      if (fields.tipo_veiculo) r.tipo_veiculo = (fields.tipo_veiculo || '').toUpperCase()
      if (fields.combustivel) r.combustivel = (fields.combustivel || '').toUpperCase()
      if (fields.municipio) r.municipio = (fields.municipio || '').toUpperCase()
      if (fields.uf) r.uf = (fields.uf || '').toUpperCase()
      r._status = 'ok'
      r._errors = []
      updated[idx] = r
      setEditRows(updated)
    } catch {
      // silenciar erro de consulta
    } finally {
      setLookingUp(prev => ({ ...prev, [idx]: false }))
    }
  }

  async function lookupAllPlacas() {
    const validRows = editRows
      .map((r, i) => ({ idx: i, placa: r.placa }))
      .filter(r => r.placa && isValidPlaca(r.placa))

    for (const { idx } of validRows) {
      const row = editRows[idx]
      // Só consulta se faltam dados
      if (!row.marca && !row.modelo) {
        await lookupPlaca(idx)
        // Pequeno delay entre consultas
        await new Promise(resolve => setTimeout(resolve, 300))
      }
    }
  }

  async function handleMigrate() {
    if (!selectedTenant) { setError('Selecione uma empresa.'); return }
    const validRows = editRows.filter(r => r._status === 'ok')
    if (validRows.length === 0) { setError('Nenhum registro válido para migrar.'); return }

    if (!confirm(`Migrar ${validRows.length} registro(s) de ${entityConfig.label}?`)) return

    setImporting(true)
    setError('')
    setResult(null)

    const rows = validRows.map(r => {
      const clean = {}
      fieldKeys.forEach(k => { if (r[k]) clean[k] = r[k] })
      return clean
    })

    try {
      const { data } = await api.post('/admin/bulk-import', {
        tenant_id: parseInt(selectedTenant),
        entity: entityType,
        rows,
        modo,
      })
      setResult(data.data || data)
      setStep(4)
    } catch (err) {
      setError(err.response?.data?.message || 'Erro ao migrar.')
    } finally {
      setImporting(false)
    }
  }

  // O motivo de cada linha recusada, pelo nome que a API usa (`errorDetails`)
  // e pelo antigo, que esta tela lia sozinho — e por isso nunca mostrava nada.
  const motivosDasLinhas = result?.errorDetails || result?.error_details || []

  const okCount = editRows.filter(r => r._status === 'ok').length
  const errCount = editRows.filter(r => r._status === 'erro').length

  return (
    <div>
      <PageHeader
        title="Migrações / Sincronismo"
        icon="📥"
        color="orange"
        subtitle="Trazer uma base inteira de fora, conferindo antes de gravar."
        right={step > 1 ? (
          <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={resetAll}>Nova Importação</button>
        ) : null}
      />

      {/* Stepper */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 20 }}>
        {[
          { n: 1, label: 'Carregar Planilha' },
          { n: 2, label: 'Mapear Colunas' },
          { n: 3, label: 'Revisar e Editar' },
          { n: 4, label: 'Resultado' },
        ].map(s => (
          <div key={s.n} style={{
            flex: 1, padding: '10px 0', textAlign: 'center', borderRadius: 8,
            background: step === s.n ? 'var(--color-blue)' : step > s.n ? 'rgba(52,199,89,0.15)' : 'var(--color-bg-secondary)',
            color: step === s.n ? 'white' : step > s.n ? 'var(--color-green)' : 'var(--color-text-secondary)',
            fontWeight: step === s.n ? 700 : 400, fontSize: 13,
          }}>
            {s.n}. {s.label}
          </div>
        ))}
      </div>

      {error && (
        <div style={{ padding: '12px 16px', marginBottom: 16, background: 'rgba(255,59,48,0.08)', borderRadius: 10, fontSize: 14, color: 'var(--color-red)' }}>
          {error}
        </div>
      )}

      {/* ======== STEP 1: Upload ======== */}
      {step === 1 && (
        <div className="ios-card" style={{ padding: 24 }}>
          <div style={{ padding: '12px 16px', marginBottom: 20, background: 'rgba(0,122,255,0.06)', borderRadius: 10, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
            Importe dados a partir de planilhas CSV, TSV ou TXT.<br />
            <strong>Primeira linha = cabeçalho.</strong> A ferramenta lê, permite mapear, editar cada registro e consultar dados via API antes de migrar.
          </div>

          <div className="ios-list-header">🗂️ Empresa e Tipo de Dado</div>
          <div className="ios-list" style={{ marginBottom: 20, background: 'var(--color-surface-secondary)' }}>
            <div className="ios-form-row">
              <label>Empresa</label>
              <select value={selectedTenant} onChange={e => setSelectedTenant(e.target.value)}>
                <option value="">-- Selecione --</option>
                {tenants.map(t => (
                  <option key={t.id} value={t.id}>{t.empresa_nome} {t.cnpj ? `(${t.cnpj})` : ''}</option>
                ))}
              </select>
            </div>
            <div className="ios-form-row">
              <label>Tipo</label>
              <select value={entityType} onChange={e => { setEntityType(e.target.value); resetAll() }}>
                {ENTITY_TYPES.map(t => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            {entityType === 'leads' && (
              <div className="ios-form-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  O lead é localizado por <b>documento, telefone/WhatsApp ou e-mail</b>: quem
                  já está no funil é pulado, nunca reescrito — a planilha é a foto de um dia,
                  e o lead no banco está sendo trabalhado.<br />
                  <b>Estágio</b> e <b>Origem</b> aceitam o que a planilha escreve ("Em
                  negociação", "Facebook", "Indicado") e são convertidos; valor que não existe
                  no funil recusa a linha, com o número dela.<br />
                  <b>E-mail do Vendedor</b> define o responsável — ele precisa ter login nesta
                  empresa, senão o lead ficaria invisível para quem deve trabalhá-lo.
                </div>
              </div>
            )}
            {entityType === 'chips' && (
              <div className="ios-form-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                <label>Chip que já existe</label>
                <select value={modo} onChange={e => setModo(e.target.value)}>
                  <option value="completar">Completar o que está vazio (recomendado)</option>
                  <option value="substituir">Substituir pelo valor da planilha</option>
                  <option value="ignorar">Ignorar a linha</option>
                </select>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                  O chip é localizado pelo ICCID. <b>Completar</b> não apaga nada: preenche
                  só os campos em branco — é o modo para a planilha de pacote de dados, que
                  a plataforma de rastreamento não sabe informar.
                </div>
              </div>
            )}
          </div>

          <div className="ios-list-header">📄 Carregar Planilha</div>
          <div className="ios-list">
            <div className="ios-form-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <input type="file" accept=".csv,.tsv,.txt" onChange={handleFileChange} style={{ fontSize: 14 }} />
              {file && (
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                  {file.name} ({(file.size / 1024).toFixed(1)} KB)
                </div>
              )}
            </div>
          </div>

          {entityType === 'vehicles' && (
            <div style={{ padding: '10px 14px', marginTop: 12, background: 'rgba(255,149,0,0.08)', borderRadius: 8, fontSize: 13, color: 'var(--color-orange)' }}>
              Para veículos, a placa é obrigatória e deve seguir o padrão (ABC1D23 ou ABC1234). Placas válidas podem ser consultadas na API para preencher dados automaticamente.
            </div>
          )}
        </div>
      )}

      {/* ======== STEP 2: Mapear ======== */}
      {step === 2 && parsed && (
        <div className="ios-card" style={{ padding: 24 }}>
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 17, fontWeight: 700 }}>Mapear Colunas</div>
            <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {parsed.headers.length} colunas encontradas, {parsed.rows.length} linhas de dados
            </div>
          </div>

          <div style={{ marginBottom: 20 }}>
            {/* Uma coluna da planilha por CARTÃO. Era tabela de três colunas, e
                a terceira — o SELETOR do campo RASTOR, que é o trabalho desta
                etapa — ficava à direita, atrás do rolamento lateral. Borda
                verde quando já mapeada, cinza quando vai ser ignorada: num
                arquivo de 30 colunas é como se vê o que falta. */}
            {parsed.headers.map((h, i) => (
              <div key={i} className="ios-card" style={{
                padding: 12, paddingLeft: 14, marginBottom: 8,
                borderLeft: `4px solid ${mapping[h] ? 'var(--color-green)' : 'var(--color-text-tertiary)'}`,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <strong style={{ fontSize: 14 }}>{h}</strong>
                  {parsed.rows[0]?.[h] ? (
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                      color: 'var(--color-text-secondary)', background: 'var(--color-surface-tertiary)',
                      maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }} title={String(parsed.rows[0][h])}>
                      ex.: {parsed.rows[0][h]}
                    </span>
                  ) : null}
                </div>
                <select
                  className="ios-input"
                  value={mapping[h] || ''}
                  onChange={e => setMapping(prev => ({ ...prev, [h]: e.target.value }))}
                  style={{ width: '100%' }}
                >
                  <option value="">— Ignorar esta coluna —</option>
                  {entityConfig.fields.map(f => (
                    <option key={f.key} value={f.key}>{f.label} ({f.key})</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(1)}>Voltar</button>
            <button className="ios-btn ios-btn-primary" onClick={buildEditRows}>
              Próximo: Revisar Dados
            </button>
          </div>
        </div>
      )}

      {/* ======== STEP 3: Editar ======== */}
      {step === 3 && (
        <div>
          <div className="ios-card" style={{ padding: 16, marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <span style={{ fontSize: 17, fontWeight: 700 }}>Revisar e Editar</span>
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 2 }}>
                  {editRows.length} registros | <span style={{ color: 'var(--color-green)' }}>{okCount} válidos</span>
                  {errCount > 0 && <> | <span style={{ color: 'var(--color-red)' }}>{errCount} com erro</span></>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {entityType === 'vehicles' && (
                  <button className="ios-btn ios-btn-secondary" onClick={lookupAllPlacas} >
                    Consultar Placas na API
                  </button>
                )}
                <button className="ios-btn ios-btn-primary" onClick={handleMigrate} disabled={importing || okCount === 0}>
                  {importing ? 'Migrando...' : `Migrar ${okCount} Registro(s)`}
                </button>
              </div>
            </div>
          </div>

          {/* Uma linha da planilha por CARTÃO, com a borda na cor do veredito.
              Era tabela de nove colunas com `nowrap` e `ellipsis` em cada
              célula: no celular, os campos saíam cortados E a coluna de Ações
              ficava fora da tela — justamente onde se conserta a linha com
              erro, que é o trabalho desta etapa.

              O MOTIVO do erro também estava só no `title` do badge, que no
              toque não existe. Agora sai escrito. */}
          {/* Dava para remover UMA A UMA todas as linhas da planilha, e a
              tela ficava com o cabecalho "0 registros" e nada embaixo —
              nenhuma palavra dizendo o que fazer. */}
          {editRows.length === 0 && (
            <div className="ios-empty">
              <div style={{ fontSize: 46, marginBottom: 10, lineHeight: 1 }}>🧾</div>
              <div className="ios-empty-title">Nenhuma linha sobrou</div>
              <div className="ios-empty-text">
                Todas as linhas da planilha foram removidas. Volte ao
                {' '}<strong>mapeamento</strong> para recomeçar, ou troque o arquivo.
              </div>
            </div>
          )}

          <div>
            {editRows.map((row, idx) => {
              const cor = row._status === 'erro' ? '#FF3B30'
                : row._status === 'ok' ? 'var(--color-green)'
                  : 'var(--color-orange)'
              return (
                <div key={idx} className="ios-card" style={{
                  padding: 12, paddingLeft: 14, marginBottom: 8, borderLeft: `4px solid ${cor}`,
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--color-text-tertiary)' }}>#{idx + 1}</span>
                    {row._status === 'ok' && <span className="ios-badge ios-badge-green">OK</span>}
                    {row._status === 'erro' && <span className="ios-badge ios-badge-red">Erro</span>}
                    {row._status === 'pendente' && <span className="ios-badge ios-badge-orange">Pendente</span>}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {entityConfig.fields.slice(0, 6).map(f => (
                      row[f.key] ? (
                        <span key={f.key} style={{
                          display: 'inline-flex', alignItems: 'center', gap: 5,
                          padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600,
                          color: 'var(--color-text-secondary)', background: 'var(--color-surface-tertiary)',
                          textTransform: entityType === 'vehicles' ? 'uppercase' : undefined,
                        }}>
                          <span style={{ color: 'var(--color-text-tertiary)', textTransform: 'none' }}>{f.label}:</span> {row[f.key]}
                        </span>
                      ) : null
                    ))}
                  </div>

                  {row._status === 'erro' && row._errors?.length > 0 && (
                    <div style={{
                      fontSize: 12, color: '#FF3B30', background: 'rgba(255,59,48,0.10)',
                      borderRadius: 8, padding: '6px 10px', marginBottom: 8,
                    }}>⚠️ {row._errors.join(' · ')}</div>
                  )}

                  <div className="acoes-cartao" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="ios-btn ios-btn-secondary ios-btn-sm" onClick={() => openEditRow(idx)}>✏️ Editar</button>
                    {entityType === 'vehicles' && row.placa && isValidPlaca(row.placa) && (
                      <button
                        className="ios-btn ios-btn-sm"
                        style={{ background: 'rgba(0,122,255,0.1)', color: 'var(--color-blue)', border: 'none' }}
                        onClick={() => lookupPlaca(idx)}
                        disabled={lookingUp[idx]}
                      >
                        {lookingUp[idx] ? '...' : '🔎 Buscar pela placa'}
                      </button>
                    )}
                    <button className="ios-btn ios-btn-destructive ios-btn-sm" onClick={() => removeRow(idx)} title="Remover esta linha">🗑️</button>
                  </div>
                </div>
              )
            })}
          </div>
          {/* O botao de migrar existia SO no topo. Com cinquenta linhas na
              lista, quem acabou de conferir a ultima tinha de rolar a pagina
              inteira de volta para achar o botao — e o `space-between` daqui
              nao fazia efeito nenhum, porque havia um botao so. */}
          <div style={{
            marginTop: 16, display: 'flex', justifyContent: 'space-between',
            gap: 10, flexWrap: 'wrap',
          }}>
            <button className="ios-btn ios-btn-plain" onClick={() => setStep(2)}>← Voltar ao mapeamento</button>
            {editRows.length > 0 && (
              <button className="ios-btn ios-btn-primary" onClick={handleMigrate} disabled={importing || okCount === 0}>
                {importing ? '⏳ Migrando...' : `🚚 Migrar ${okCount} registro(s)`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ======== MODAL EDITAR LINHA ======== */}
      {editingRow !== null && (
        <div className="ios-modal-overlay" onClick={() => setEditingRow(null)}>
          <div className="ios-modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div className="ios-modal-header">
              <button className="ios-btn ios-btn-plain" onClick={() => setEditingRow(null)}>Cancelar</button>
              <h2>Editar Registro #{editingRow + 1}</h2>
              <button className="ios-btn ios-btn-plain" style={{ fontWeight: 600 }} onClick={saveEditRow}>Salvar</button>
            </div>
            <div className="ios-modal-body">
              {editRows[editingRow]?._errors?.length > 0 && (
                <div style={{ padding: '10px 14px', marginBottom: 16, background: 'rgba(255,59,48,0.08)', borderRadius: 8, fontSize: 13, color: 'var(--color-red)' }}>
                  {editRows[editingRow]._errors.join(' | ')}
                </div>
              )}
              <div className="ios-list">
                {entityConfig.fields.map(f => (
                  <div key={f.key} className="ios-form-row">
                    <label>
                      {f.label}
                      {f.required && <span style={{ color: 'var(--color-red)', marginLeft: 4 }}>*</span>}
                    </label>
                    <input
                      type="text"
                      placeholder={f.label}
                      value={editForm[f.key] || ''}
                      onChange={e => setEditForm(prev => ({
                        ...prev,
                        [f.key]: ficaEmMinusculas(f.key) ? e.target.value.toLowerCase() : caixaDoPainel(e.target.value)
                      }))}
                      style={{ textTransform: ficaEmMinusculas(f.key) ? 'lowercase' : 'uppercase' }}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======== STEP 4: Resultado ======== */}
      {step === 4 && result && (
        <div className="ios-card" style={{ padding: 24 }}>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--color-green)', marginBottom: 16 }}>
            Migração Concluída
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12, marginBottom: 20 }}>
            <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--color-green)' }}>{result.imported || 0}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Importados</div>
            </div>
            <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--color-blue)' }}>{result.updated || 0}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Completados</div>
            </div>
            <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--color-orange)' }}>{result.skipped || 0}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Ignorados</div>
            </div>
            <div className="ios-card" style={{ padding: 16, textAlign: 'center' }}>
              <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--color-red)' }}>{result.errors || 0}</div>
              <div style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Erros</div>
            </div>
          </div>

          {/* A API responde `errorDetails`, em camelCase — esta tela lia
              `error_details` e NUNCA mostrava nada. O efeito era o pior
              possivel numa importacao: o contador dizia "4 erros" e a pessoa
              nao tinha como saber QUAIS linhas, com a planilha aberta ao lado.
              Os dois nomes ficam aceitos para o caso de a resposta mudar. */}
          {motivosDasLinhas.length > 0 && (
            <div style={{ marginBottom: 16, maxHeight: 200, overflow: 'auto', background: 'rgba(255,59,48,0.04)', borderRadius: 8, padding: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8 }}>Detalhes dos erros:</div>
              {motivosDasLinhas.map((e, i) => (
                <div key={i} style={{ fontSize: 12, color: 'var(--color-red)', padding: '2px 0' }}>
                  Linha {e.line}: {e.message}
                </div>
              ))}
            </div>
          )}

          <button className="ios-btn ios-btn-primary" onClick={resetAll} style={{ width: '100%' }}>
            Nova Migração
          </button>
        </div>
      )}
    </div>
  )
}
