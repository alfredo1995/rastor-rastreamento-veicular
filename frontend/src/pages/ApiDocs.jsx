/* eslint-disable no-useless-escape --
 * Esta tela mostra EXEMPLOS DE CODIGO em Kotlin, Dart e JavaScript para quem
 * vai integrar. O `\$` dentro deles produz `$`, que nessas linguagens e
 * interpolacao — o exemplo esta certo como esta, e quem copia depende disso.
 *
 * A barra e redundante para o JavaScript DESTE arquivo, e so. Tentar
 * remove-la em 14/09/2026 apagou tambem os `\${...}`, que sao OBRIGATORIOS
 * (escapam a interpolacao do template literal) — o exemplo passou a interpolar
 * variaveis inexistentes. Nao vale o risco por uma barra invisivel.
 */
import { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import TableScroller from '../components/TableScroller'

const endpoints = [
  {
    method: 'POST',
    path: '/portal/auth',
    title: 'Autenticar Cliente',
    desc: 'Autentica o cliente e retorna dados basicos com resumo financeiro.',
    request: `POST /api/portal/auth
X-Tenant-Token: {token}
X-Client-Doc: {cpf_ou_cnpj}`,
    response: `{
  "success": true,
  "data": {
    "cliente": {
      "id": 15,
      "nome": "Joao da Silva",
      "documento": "123.456.789-00",
      "email": "joao@email.com",
      "telefone": "(11) 99999-9999"
    },
    "empresa": {
      "nome": "Rastreamento ABC",
      "telefone": "(11) 3333-4444",
      "email": "contato@empresa.com.br",
      "logo": "https://empresa.com.br/logo.png"
    },
    "resumo_financeiro": {
      "faturas_pendentes": 2,
      "faturas_atrasadas": 1,
      "faturas_pagas": 18,
      "total_pendente": 150.00,
      "total_atrasado": 89.90
    }
  }
}`,
  },
  {
    method: 'GET',
    path: '/portal/invoices',
    title: 'Listar Faturas',
    desc: 'Lista faturas do cliente com paginacao e filtro por status.',
    params: [
      { name: 'status', type: 'string', desc: 'pendente | pago | atrasado | cancelado' },
      { name: 'page', type: 'int', desc: 'Pagina (default: 1)' },
      { name: 'per_page', type: 'int', desc: 'Itens por pagina (default: 20, max: 1000)' },
    ],
    request: `GET /api/portal/invoices?status=pendente&page=1
X-Tenant-Token: {token}
X-Client-Doc: {cpf_ou_cnpj}`,
    response: `{
  "success": true,
  "data": [
    {
      "id": 101,
      "valor": 89.90,
      "vencimento": "2026-03-10",
      "status": "pendente",
      "status_real": "pendente",
      "link_boleto": "https://...",
      "qr_code": "00020126...",
      "provider": "asaas",
      "recorrente": 1,
      "created_at": "2026-03-01 10:00:00"
    }
  ],
  "meta": {
    "current_page": 1,
    "per_page": 20,
    "total": 20,
    "last_page": 2
  }
}`,
  },
  {
    method: 'GET',
    path: '/portal/invoices/{id}',
    title: 'Detalhe da Fatura',
    desc: 'Retorna detalhe completo: fatura, pagamentos vinculados, links de pagamento e calculo de multa/juros.',
    request: `GET /api/portal/invoices/101
X-Tenant-Token: {token}
X-Client-Doc: {cpf_ou_cnpj}`,
    response: `{
  "success": true,
  "data": {
    "fatura": {
      "id": 101,
      "valor": 89.90,
      "vencimento": "2026-03-10",
      "status": "pendente",
      "qr_code": "00020126...",
      "link_boleto": "https://...",
      "recorrente": 1,
      "cliente_nome": "Joao da Silva"
    },
    "pagamentos": [
      {
        "id": 45,
        "valor": 89.90,
        "metodo": "pix",
        "status": "aprovado",
        "data_pagamento": "2026-02-12 14:30:00"
      }
    ],
    "links": [
      {
        "url": "https://...",
        "status": "ativo",
        "expires_at": "2026-03-15 23:59:59"
      }
    ],
    "multa_juros": {
      "dias_atraso": 25,
      "multa_percent": 2.0,
      "juros_percent": 0.033,
      "valor_original": 89.90,
      "valor_multa": 1.80,
      "valor_juros": 0.74,
      "total_atualizado": 92.44
    }
  }
}`,
  },
  {
    method: 'GET',
    path: '/portal/invoices/{id}/segunda-via',
    title: 'Segunda Via',
    desc: 'Retorna boleto, PIX QR Code, PDF e link de pagamento para segunda via. Busca dados atualizados do gateway quando disponivel.',
    request: `GET /api/portal/invoices/101/segunda-via
X-Tenant-Token: {token}
X-Client-Doc: {cpf_ou_cnpj}`,
    response: `{
  "success": true,
  "data": {
    "fatura_id": 101,
    "valor": 89.90,
    "vencimento": "2026-03-10",
    "link_boleto": "https://...",
    "qr_code_pix": "00020126580014br.gov.bcb.pix...",
    "pdf": null,
    "link_pagamento": "https://...",
    "link_expira_em": "2026-03-15 23:59:59"
  }
}`,
  },
  {
    method: 'GET',
    path: '/portal/payments',
    title: 'Historico de Pagamentos',
    desc: 'Retorna historico completo de pagamentos do cliente com dados da fatura vinculada.',
    params: [
      { name: 'page', type: 'int', desc: 'Pagina (default: 1)' },
      { name: 'per_page', type: 'int', desc: 'Itens por pagina (default: 20, max: 1000)' },
    ],
    request: `GET /api/portal/payments?page=1
X-Tenant-Token: {token}
X-Client-Doc: {cpf_ou_cnpj}`,
    response: `{
  "success": true,
  "data": [
    {
      "id": 50,
      "valor": 89.90,
      "metodo": "pix",
      "status": "aprovado",
      "data_pagamento": "2026-03-05 09:15:00",
      "fatura_id": 101,
      "fatura_vencimento": "2026-03-10",
      "fatura_valor": 89.90
    }
  ],
  "meta": { "current_page": 1, "per_page": 20, "total": 18, "last_page": 2 }
}`,
  },
  {
    method: 'GET',
    path: '/portal/subscription',
    title: 'Assinatura Ativa',
    desc: 'Retorna dados da assinatura ativa do cliente (se houver).',
    request: `GET /api/portal/subscription
X-Tenant-Token: {token}
X-Client-Doc: {cpf_ou_cnpj}`,
    response: `{
  "success": true,
  "data": {
    "id": 5,
    "valor": 89.90,
    "periodo": "mensal",
    "status": "ativa",
    "proximo_vencimento": "2026-04-10",
    "created_at": "2025-01-10 10:00:00"
  }
}`,
  },
]

const codeExamples = {
  curl: {
    label: 'cURL',
    code: `# Autenticar cliente
curl -X POST {BASE}/api/portal/auth \\
  -H "X-Tenant-Token: {TOKEN}" \\
  -H "X-Client-Doc: 123.456.789-00"

# Listar faturas pendentes
curl -X GET "{BASE}/api/portal/invoices?status=pendente" \\
  -H "X-Tenant-Token: {TOKEN}" \\
  -H "X-Client-Doc: 123.456.789-00"

# Segunda via da fatura 101
curl -X GET {BASE}/api/portal/invoices/101/segunda-via \\
  -H "X-Tenant-Token: {TOKEN}" \\
  -H "X-Client-Doc: 123.456.789-00"

# Historico de pagamentos
curl -X GET {BASE}/api/portal/payments \\
  -H "X-Tenant-Token: {TOKEN}" \\
  -H "X-Client-Doc: 123.456.789-00"`,
  },
  javascript: {
    label: 'JavaScript / React Native',
    code: `const API = '{BASE}/api';
const TOKEN = '{TOKEN}';
const DOC = '123.456.789-00';

const headers = {
  'X-Tenant-Token': TOKEN,
  'X-Client-Doc': DOC,
  'Content-Type': 'application/json',
};

// Autenticar
const auth = await fetch(\`\${API}/portal/auth\`, { method: 'POST', headers });
const authData = await auth.json();

// Listar faturas
const inv = await fetch(\`\${API}/portal/invoices?status=pendente\`, { headers });
const invData = await inv.json();

// Segunda via
const sv = await fetch(\`\${API}/portal/invoices/\${faturaId}/segunda-via\`, { headers });
const svData = await sv.json();

// QR Code PIX
if (svData.data.qr_code_pix) {
  // Usar lib: react-native-qrcode-svg
  // <QRCode value={svData.data.qr_code_pix} size={250} />
}

// Abrir boleto
if (svData.data.link_boleto) {
  Linking.openURL(svData.data.link_boleto);
}`,
  },
  kotlin: {
    label: 'Kotlin / Android',
    code: `val client = OkHttpClient()

fun portalRequest(path: String): Request {
    return Request.Builder()
        .url("{BASE}/api\$path")
        .addHeader("X-Tenant-Token", TOKEN)
        .addHeader("X-Client-Doc", clientDoc)
        .build()
}

// Listar faturas
client.newCall(portalRequest("/portal/invoices?status=pendente"))
    .enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) {
            val json = JSONObject(response.body?.string())
            val invoices = json.getJSONArray("data")
            // Processar faturas...
        }
        override fun onFailure(call: Call, e: IOException) {}
    })

// Segunda via
client.newCall(portalRequest("/portal/invoices/\$id/segunda-via"))
    .enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) {
            val data = JSONObject(response.body?.string())
                .getJSONObject("data")
            val pixCode = data.optString("qr_code_pix")
            val boleto = data.optString("link_boleto")
            // Gerar QR ou abrir boleto...
        }
        override fun onFailure(call: Call, e: IOException) {}
    })`,
  },
  swift: {
    label: 'Swift / iOS',
    code: `func portalRequest(_ path: String) -> URLRequest {
    var req = URLRequest(url: URL(string: "{BASE}/api\\(path)")!)
    req.addValue(tenantToken, forHTTPHeaderField: "X-Tenant-Token")
    req.addValue(clientDoc, forHTTPHeaderField: "X-Client-Doc")
    return req
}

// Listar faturas
URLSession.shared.dataTask(with: portalRequest("/portal/invoices?status=pendente")) {
    data, _, _ in
    guard let data = data,
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let invoices = json["data"] as? [[String: Any]] else { return }
    // Processar faturas...
}.resume()

// Segunda via
URLSession.shared.dataTask(with: portalRequest("/portal/invoices/\\(id)/segunda-via")) {
    data, _, _ in
    guard let data = data,
          let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
          let result = json["data"] as? [String: Any] else { return }
    let pixCode = result["qr_code_pix"] as? String
    let boleto = result["link_boleto"] as? String
    // Gerar QR ou abrir boleto...
}.resume()`,
  },
  flutter: {
    label: 'Flutter / Dart',
    code: `import 'dart:convert';
import 'package:http/http.dart' as http;

final apiBase = '{BASE}/api';
final headers = {
  'X-Tenant-Token': token,
  'X-Client-Doc': clientDoc,
};

// Autenticar
final auth = await http.post(
  Uri.parse('\$apiBase/portal/auth'),
  headers: headers,
);
final authData = jsonDecode(auth.body);

// Listar faturas
final inv = await http.get(
  Uri.parse('\$apiBase/portal/invoices?status=pendente'),
  headers: headers,
);
final invData = jsonDecode(inv.body);

// Segunda via
final sv = await http.get(
  Uri.parse('\$apiBase/portal/invoices/\$faturaId/segunda-via'),
  headers: headers,
);
final svData = jsonDecode(sv.body);

// QR Code PIX (usar qr_flutter)
if (svData['data']['qr_code_pix'] != null) {
  // QrImageView(data: svData['data']['qr_code_pix'], size: 250)
}`,
  },
}

const methodColors = {
  GET: { bg: 'rgba(52,199,89,0.12)', color: '#34C759' },
  POST: { bg: 'rgba(0,122,255,0.12)', color: '#007AFF' },
}

export default function ApiDocs() {
  const { user } = useAuth()
  const [expandedEndpoint, setExpandedEndpoint] = useState(null)
  const [activeTab, setActiveTab] = useState('curl')
  const [copied, setCopied] = useState(null)

  // ─── Sem o caminho do cPanel ──────────────────────────────────────
  //
  // Ate 30/08/2026 esta linha era `window.location.origin +
  // '/sistemas/rastor/rastor_v1'`, o caminho de quando o sistema morava numa
  // subpasta do cPanel. Desde a v6.0.0 ele roda em dominio raiz e a API
  // atende em `/api`.
  //
  // Medido: um POST ao caminho documentado devolve **405** — ele nem chega na
  // API, cai no fallback do SPA e o servidor recusa POST num arquivo estatico.
  // O caminho certo devolve 401, que e a API respondendo. Quem integrasse
  // seguindo esta tela nao conectava, e o erro nao diria por que.
  //
  // `origin` sem sufixo nenhum: assim a tela vale em qualquer instalacao, e
  // nao so nesta. Escrever o dominio aqui seria o defeito que a guarda de
  // portabilidade (config/portabilidade.test.ts) existe para impedir.
  const baseUrl = window.location.origin
  const isSuperAdmin = user?.perfil === 'super_admin'

  function copyToClipboard(text, key) {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(key)
      setTimeout(() => setCopied(null), 2000)
    })
  }

  return (
    <div>
      <h1 className="app-page-title">API Portal do Cliente</h1>

      {/* Info card */}
      <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Documentacao de Integracao</h3>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
          API para aplicativos de rastreamento acessarem dados financeiros dos clientes:
          faturas, cobrancas, links de pagamento, segunda via e historico de pagamentos.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginTop: 16 }}>
          {[
            { label: 'Base URL', value: `${baseUrl}/api` },
            { label: 'Formato', value: 'REST JSON' },
            { label: 'Autenticacao', value: 'Headers (Token + CPF/CNPJ)' },
            { label: 'Endpoints', value: '6 rotas' },
          ].map(item => (
            <div key={item.label} style={{
              padding: '10px 14px', borderRadius: 10,
              background: 'var(--color-bg-secondary)',
            }}>
              <div style={{ fontSize: 11, color: 'var(--color-text-tertiary)', textTransform: 'uppercase', fontWeight: 600 }}>{item.label}</div>
              <div style={{ fontSize: 13, fontWeight: 500, marginTop: 2, wordBreak: 'break-all' }}>{item.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Autenticacao */}
      <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Autenticacao</h3>
        <p style={{ fontSize: 14, color: 'var(--color-text-secondary)', margin: '0 0 12px' }}>
          Todas as requisicoes exigem dois headers HTTP. Nao utiliza JWT ou login/senha.
        </p>
        <TableScroller>
          <table className="ios-table" style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>Header</th>
                <th>Tipo</th>
                <th>Descricao</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code style={{ background: 'var(--color-bg-secondary)', padding: '2px 6px', borderRadius: 4 }}>X-Tenant-Token</code></td>
                <td>string (64 chars)</td>
                <td>Token unico da empresa, gerado no painel {isSuperAdmin ? '(Empresas > Editar > Portal do Cliente)' : 'pelo administrador'}</td>
              </tr>
              <tr>
                <td><code style={{ background: 'var(--color-bg-secondary)', padding: '2px 6px', borderRadius: 4 }}>X-Client-Doc</code></td>
                <td>string</td>
                <td>CPF ou CNPJ do cliente (aceita com ou sem formatacao)</td>
              </tr>
            </tbody>
          </table>
        </TableScroller>
        <div style={{
          marginTop: 12, padding: '10px 14px', borderRadius: 8,
          background: 'rgba(0,122,255,0.06)', fontSize: 13, color: 'var(--color-text-secondary)',
        }}>
          {isSuperAdmin
            ? 'O token e gerado em: Empresas > Editar Empresa > Portal do Cliente (API App Rastreamento) > Gerar Token'
            : 'Solicite o token ao administrador da plataforma. Cada empresa possui um token unico.'}
        </div>
      </div>

      {/* Endpoints */}
      <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 16 }}>Endpoints</h3>

        <div style={{ display: 'grid', gap: 10 }}>
          {endpoints.map((ep, i) => (
            <div key={i} style={{
              border: '1px solid var(--color-border)', borderRadius: 10, overflow: 'hidden',
            }}>
              <div
                onClick={() => setExpandedEndpoint(expandedEndpoint === i ? null : i)}
                style={{
                  padding: '12px 16px', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 10,
                  background: expandedEndpoint === i ? 'var(--color-bg-secondary)' : 'transparent',
                }}
              >
                <span style={{
                  padding: '3px 8px', borderRadius: 6, fontSize: 11, fontWeight: 700,
                  background: methodColors[ep.method]?.bg,
                  color: methodColors[ep.method]?.color,
                  minWidth: 42, textAlign: 'center',
                }}>
                  {ep.method}
                </span>
                <code style={{ fontSize: 13, fontWeight: 500, flex: 1 }}>{ep.path}</code>
                <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{ep.title}</span>
                <span style={{ fontSize: 12 }}>{expandedEndpoint === i ? '\u25B2' : '\u25BC'}</span>
              </div>

              {expandedEndpoint === i && (
                <div style={{ padding: 16, borderTop: '1px solid var(--color-border)' }}>
                  <p style={{ margin: '0 0 12px', fontSize: 14, color: 'var(--color-text-secondary)' }}>
                    {ep.desc}
                  </p>

                  {ep.params && (
                    <>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, textTransform: 'uppercase', color: 'var(--color-text-tertiary)' }}>Parametros</div>
                      <div style={{ marginBottom: 12 }}>
                        <TableScroller>
                        <table className="ios-table" style={{ fontSize: 12 }}>
                          <thead><tr><th>Nome</th><th>Tipo</th><th>Descricao</th></tr></thead>
                          <tbody>
                            {ep.params.map(p => (
                              <tr key={p.name}><td><code>{p.name}</code></td><td>{p.type}</td><td>{p.desc}</td></tr>
                            ))}
                          </tbody>
                        </table>
                        </TableScroller>
                      </div>
                    </>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div>
                      <div style={{
                        display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', marginBottom: 6,
                      }}>
                        <span style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: 'var(--color-text-tertiary)' }}>Request</span>
                        <button
                          className="ios-btn ios-btn-plain"
                          style={{ fontSize: 11, padding: '2px 6px' }}
                          onClick={() => copyToClipboard(ep.request, `req-${i}`)}
                        >
                          {copied === `req-${i}` ? 'Copiado!' : 'Copiar'}
                        </button>
                      </div>
                      <pre style={{
                        padding: 12, borderRadius: 8, fontSize: 11, lineHeight: 1.5,
                        background: '#1a1a2e', color: '#e0e0e0', overflow: 'auto', margin: 0,
                        maxHeight: 300, whiteSpace: 'pre-wrap',
                      }}>{ep.request}</pre>
                    </div>
                    <div>
                      <div style={{
                        display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', alignItems: 'center', marginBottom: 6,
                      }}>
                        <span style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', color: 'var(--color-text-tertiary)' }}>Response</span>
                        <button
                          className="ios-btn ios-btn-plain"
                          style={{ fontSize: 11, padding: '2px 6px' }}
                          onClick={() => copyToClipboard(ep.response, `res-${i}`)}
                        >
                          {copied === `res-${i}` ? 'Copiado!' : 'Copiar'}
                        </button>
                      </div>
                      <pre style={{
                        padding: 12, borderRadius: 8, fontSize: 11, lineHeight: 1.5,
                        background: '#1a1a2e', color: '#e0e0e0', overflow: 'auto', margin: 0,
                        maxHeight: 300, whiteSpace: 'pre-wrap',
                      }}>{ep.response}</pre>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Status e Metodos */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        <div className="ios-card" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Status da Fatura</h3>
          <div style={{ display: 'grid', gap: 8 }}>
            {[
              { status: 'pendente', color: '#FF9500', desc: 'Aguardando pagamento, dentro do prazo' },
              { status: 'atrasado', color: '#FF3B30', desc: 'Vencida, pagamento em atraso' },
              { status: 'pago', color: '#34C759', desc: 'Pagamento confirmado' },
              { status: 'cancelado', color: '#8E8E93', desc: 'Fatura cancelada' },
            ].map(s => (
              <div key={s.status} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{
                  width: 10, height: 10, borderRadius: '50%', background: s.color, flexShrink: 0,
                }} />
                <span style={{ fontSize: 13 }}><strong>{s.status}</strong> - {s.desc}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="ios-card" style={{ padding: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Metodos de Pagamento</h3>
          <div style={{ display: 'grid', gap: 8 }}>
            {[
              { metodo: 'pix', desc: 'Pagamento via PIX' },
              { metodo: 'boleto', desc: 'Boleto bancario' },
              { metodo: 'cartao', desc: 'Cartao de credito/debito' },
              { metodo: 'dinheiro', desc: 'Dinheiro (presencial)' },
              { metodo: 'transferencia', desc: 'Transferencia bancaria' },
            ].map(m => (
              <div key={m.metodo} style={{ fontSize: 13 }}>
                <code style={{ background: 'var(--color-bg-secondary)', padding: '2px 6px', borderRadius: 4 }}>{m.metodo}</code>
                <span style={{ marginLeft: 8 }}>{m.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Codigos HTTP */}
      <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Codigos HTTP</h3>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {[
            { code: 200, label: 'Sucesso', color: '#34C759' },
            { code: 401, label: 'Nao autorizado', color: '#FF3B30' },
            { code: 404, label: 'Nao encontrado', color: '#FF9500' },
            { code: 422, label: 'Erro de validacao', color: '#FF9500' },
            { code: 500, label: 'Erro interno', color: '#FF3B30' },
          ].map(c => (
            <div key={c.code} style={{
              padding: '8px 14px', borderRadius: 8, background: 'var(--color-bg-secondary)',
              display: 'flex', alignItems: 'center', gap: 8,
            }}>
              <span style={{ fontWeight: 700, color: c.color, fontSize: 14 }}>{c.code}</span>
              <span style={{ fontSize: 13 }}>{c.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Exemplos de Codigo */}
      <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 16 }}>Exemplos de Integracao</h3>

        <div style={{ display: 'flex', gap: 6, marginBottom: 16, flexWrap: 'wrap' }}>
          {Object.entries(codeExamples).map(([key, ex]) => (
            <button
              key={key}
              className={`ios-btn ${activeTab === key ? 'ios-btn-primary' : 'ios-btn-secondary'} ios-btn-sm`}
              onClick={() => setActiveTab(key)}
            >
              {ex.label}
            </button>
          ))}
        </div>

        <div style={{ position: 'relative' }}>
          <button
            className="ios-btn ios-btn-plain"
            style={{ position: 'absolute', top: 8, right: 12, fontSize: 11, color: '#e0e0e0', zIndex: 1 }}
            onClick={() => copyToClipboard(
              codeExamples[activeTab].code.replace(/\{BASE\}/g, baseUrl).replace(/\{TOKEN\}/g, 'SEU_TOKEN_AQUI'),
              'code'
            )}
          >
            {copied === 'code' ? 'Copiado!' : 'Copiar'}
          </button>
          <pre style={{
            padding: 16, borderRadius: 10, fontSize: 12, lineHeight: 1.6,
            background: '#1a1a2e', color: '#e0e0e0', overflow: 'auto', margin: 0,
            maxHeight: 500, whiteSpace: 'pre-wrap',
          }}>
            {codeExamples[activeTab].code.replace(/\{BASE\}/g, baseUrl).replace(/\{TOKEN\}/g, 'SEU_TOKEN_AQUI')}
          </pre>
        </div>
      </div>

      {/* Fluxo recomendado */}
      <div className="ios-card" style={{ padding: 20, marginBottom: 20 }}>
        <h3 style={{ margin: '0 0 16px', fontSize: 16 }}>Fluxo Recomendado no App</h3>
        <div style={{ display: 'grid', gap: 8 }}>
          {[
            { step: 1, title: 'Tela de Login', desc: 'Cliente informa CPF/CNPJ (salvar no app)', endpoint: '' },
            { step: 2, title: 'Home / Resumo', desc: 'Exibir cards: Pendentes, Atrasadas, Pagas + totais R$', endpoint: 'POST /portal/auth' },
            { step: 3, title: 'Minhas Faturas', desc: 'Lista com tabs: Todas | Pendentes | Atrasadas | Pagas', endpoint: 'GET /portal/invoices' },
            { step: 4, title: 'Detalhe da Fatura', desc: 'Valor, vencimento, multa/juros, botoes Pagar e 2a Via', endpoint: 'GET /portal/invoices/{id}' },
            { step: 5, title: 'Segunda Via', desc: 'QR Code PIX, Boleto PDF, Link de Pagamento', endpoint: 'GET /portal/invoices/{id}/segunda-via' },
            { step: 6, title: 'Historico', desc: 'Lista: valor, metodo, data, status', endpoint: 'GET /portal/payments' },
            { step: 7, title: 'Minha Assinatura', desc: 'Plano, valor, periodo, proximo vencimento', endpoint: 'GET /portal/subscription' },
          ].map(s => (
            <div key={s.step} style={{
              padding: '10px 16px', borderRadius: 8, background: 'var(--color-bg-secondary)',
              display: 'flex', alignItems: 'center', gap: 14,
            }}>
              <span style={{
                width: 28, height: 28, borderRadius: '50%', flexShrink: 0,
                background: 'var(--color-blue)', color: 'white',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 13, fontWeight: 700,
              }}>{s.step}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>{s.title}</div>
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{s.desc}</div>
              </div>
              {s.endpoint && (
                <code style={{ fontSize: 11, color: 'var(--color-text-tertiary)', whiteSpace: 'nowrap' }}>{s.endpoint}</code>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Seguranca */}
      <div className="ios-card" style={{ padding: 20 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Seguranca e Boas Praticas</h3>
        <div style={{ display: 'grid', gap: 8, fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: 1.6 }}>
          <div>O <strong>X-Tenant-Token</strong> e unico por empresa. Mantenha em seguranca (nao expor no codigo publico).</div>
          <div>Solicite o CPF/CNPJ uma vez e salve localmente (SharedPreferences / AsyncStorage / Keychain).</div>
          <div>A API retorna apenas dados do cliente autenticado. Nao e possivel acessar dados de outros clientes.</div>
          <div>Campos sensiveis (provider_id, notification_id) sao removidos automaticamente das respostas.</div>
          <div>Use sempre HTTPS. O servidor ja possui certificado SSL configurado.</div>
          <div>Recomendamos cachear <code>/portal/auth</code> por 5 min e nao fazer polling menor que 30s.</div>
        </div>
      </div>
    </div>
  )
}
