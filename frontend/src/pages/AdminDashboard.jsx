import { useState, useEffect } from 'react'
import api from '../services/api'

export default function AdminDashboard() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  /**
   * Saldo de consultas de placa — crédito do FORNECEDOR (wdapi2), contratado
   * pelo dono da plataforma e gasto por todas as empresas juntas.
   *
   * Aparece aqui, e só aqui, por dois motivos que aprendemos em 25/08/2026:
   * a rota estava com `requireProfile('admin')` — mostrando o número para o
   * admin de cada empresa cliente e escondendo-o justamente de quem paga a
   * conta —, e devolvia o token do fornecedor junto. Os dois foram corrigidos.
   *
   * Sem esta tela, o crédito acabaria em silêncio e a consulta de placa
   * pararia de funcionar sem ninguém saber por quê.
   */
  const [saldo, setSaldo] = useState(null)
  const [saldoErro, setSaldoErro] = useState('')

  useEffect(() => {
    api.get('/admin/stats')
      .then(r => setData(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false))

    // Falha aqui não pode derrubar o painel: o fornecedor é serviço de
    // terceiro, e o resto dos números não depende dele.
    api.get('/plates/saldo')
      .then(r => setSaldo(r.data.data?.qtdConsultas ?? null))
      .catch(err => setSaldoErro(
        err.response?.data?.message || 'saldo indisponível'
      ))
  }, [])

  if (loading) {
    return <div className="ios-loading"><div className="ios-spinner" /></div>
  }

  const kpis = [
    { label: 'Empresas Ativas', value: data?.tenants_ativos ?? 0, color: 'var(--color-blue)' },
    { label: 'Empresas Inativas', value: data?.tenants_inativos ?? 0, color: 'var(--color-red)' },
    { label: 'Total Usuários', value: data?.total_usuarios ?? 0, color: 'var(--color-green)' },
    { label: 'Total Clientes', value: data?.total_clientes ?? 0, color: 'var(--color-purple)' },
    { label: 'Total Veículos', value: data?.total_veiculos ?? 0, color: 'var(--color-orange)' },
    { label: 'Planos Ativos', value: data?.total_planos ?? 0, color: 'var(--color-teal)' },
  ]

  return (
    <div>
      <h1 className="app-page-title">Painel Master</h1>

      <div className="grid grid-4" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
        {kpis.map(kpi => (
          <div key={kpi.label} className="ios-card">
            <div className="ios-kpi">
              <div style={{
                width: 8, height: 8, borderRadius: '50%',
                background: kpi.color, marginBottom: 10,
              }} />
              <div className="ios-kpi-value">{kpi.value.toLocaleString('pt-BR')}</div>
              <div className="ios-kpi-label">{kpi.label}</div>
            </div>
          </div>
        ))}

        <div className="ios-card">
          <div className="ios-kpi">
            <div style={{
              width: 8, height: 8, borderRadius: '50%',
              background: 'var(--color-pink)', marginBottom: 10,
            }} />
            <div className="ios-kpi-value" style={{ fontSize: saldo == null ? 18 : undefined }}>
              {saldo == null ? (saldoErro || '—') : saldo.toLocaleString('pt-BR')}
            </div>
            <div className="ios-kpi-label">Consultas de placa (fornecedor)</div>
          </div>
        </div>
      </div>
    </div>
  )
}
