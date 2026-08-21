import { useState, useEffect } from 'react'
import api from '../services/api'

export default function Integrations() {
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)
  const [stats, setStats] = useState(null)

  useEffect(() => {
    Promise.all([
      api.get('/auth/me').then(r => r.data?.data).catch(() => null),
      api.get('/integrations/stats').then(r => r.data?.data).catch(() => null),
    ]).then(([me, st]) => {
      setSettings(me?.tenant || {})
      setStats(st)
    }).finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div>
        <h1 className="app-page-title">Integrações</h1>
        <div className="ios-loading"><div className="ios-spinner" /></div>
      </div>
    )
  }

  const integrations = [
    {
      titulo: 'WhatsApp',
      icon: 'W',
      color: '#25D366',
      status: settings?.integ_whatsapp_url ? 'configurado' : 'não configurado',
      fields: [
        { label: 'URL', value: settings?.integ_whatsapp_url },
        { label: 'Token', value: settings?.integ_whatsapp_token_configurado ? '••••••••' : null },
        { label: 'Session', value: settings?.integ_whatsapp_session },
      ],
    },
    {
      titulo: 'Pagamento',
      icon: '$',
      color: 'var(--color-green)',
      status: settings?.integ_billing_tipo ? `${settings.integ_billing_tipo}` : 'não configurado',
      fields: [
        { label: 'Gateway', value: settings?.integ_billing_tipo?.toUpperCase() },
        { label: 'URL', value: settings?.integ_billing_url },
        { label: 'Token', value: settings?.integ_billing_token_configurado ? '••••••••' : null },
      ],
    },
    {
      titulo: 'Servidor de E-mail (SMTP)',
      icon: '@',
      color: '#3498DB',
      status: settings?.integ_smtp_host ? 'configurado' : 'não configurado',
      usage: stats?.email_enviados,
      usageLabel: 'e-mails enviados',
      fields: [
        { label: 'Host', value: settings?.integ_smtp_host },
        { label: 'Porta', value: settings?.integ_smtp_porta },
        { label: 'Usuário', value: settings?.integ_smtp_usuario },
        { label: 'Criptografia', value: settings?.integ_smtp_criptografia?.toUpperCase() },
        { label: 'Remetente', value: settings?.integ_smtp_remetente },
      ],
    },
    {
      titulo: 'SMS',
      icon: 'S',
      color: '#FF6B35',
      status: settings?.integ_sms_provedor ? `${settings.integ_sms_provedor}` : 'não configurado',
      usage: stats?.sms_enviados,
      usageLabel: 'SMS enviados',
      fields: [
        { label: 'Provedor', value: settings?.integ_sms_provedor?.toUpperCase() },
        { label: 'URL', value: settings?.integ_sms_url },
        { label: 'Token', value: settings?.integ_sms_token_configurado ? '••••••••' : null },
        { label: 'Remetente', value: settings?.integ_sms_remetente },
      ],
    },
    {
      titulo: 'Plataforma de Rastreamento',
      icon: 'R',
      color: 'var(--color-blue)',
      status: settings?.api_plataforma ? `${settings.api_plataforma}` : settings?.modo_operacao === 'api' ? 'pendente' : 'manual',
      fields: [
        { label: 'Modo', value: settings?.modo_operacao?.toUpperCase() },
        { label: 'Plataforma', value: settings?.api_plataforma?.toUpperCase() },
        { label: 'URL', value: settings?.api_url },
      ],
    },
  ]

  return (
    <div>
      <h1 className="app-page-title">Integrações</h1>

      <div style={{ padding: '10px 14px', marginBottom: 20, background: 'rgba(0,122,255,0.06)', borderRadius: 10, fontSize: 13, color: 'var(--color-text-secondary)' }}>
        Visão geral das integrações configuradas para sua empresa. Para alterar as configurações, entre em contato com o administrador da plataforma.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 16 }}>
        {integrations.map(integ => {
          const configured = integ.status !== 'não configurado'
          return (
            <div key={integ.titulo} className="ios-card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{
                    width: 32, height: 32, borderRadius: 8, display: 'flex',
                    alignItems: 'center', justifyContent: 'center',
                    background: integ.color, color: 'white', fontSize: 14, fontWeight: 700,
                  }}>
                    {integ.icon}
                  </div>
                  <div style={{ fontWeight: 600, fontSize: 16 }}>{integ.titulo}</div>
                </div>
                <span className={`ios-badge ${configured ? 'ios-badge-green' : 'ios-badge-gray'}`}>
                  {integ.status}
                </span>
              </div>

              {/* Uso (SMS e Email) */}
              {integ.usage !== undefined && integ.usage !== null && (
                <div style={{
                  padding: '10px 14px', marginBottom: 12, borderRadius: 8,
                  background: 'rgba(0,122,255,0.06)',
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                }}>
                  <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{integ.usageLabel}</span>
                  <span style={{ fontSize: 20, fontWeight: 700, color: 'var(--color-blue)' }}>{integ.usage}</span>
                </div>
              )}

              {configured ? (
                <div style={{ display: 'grid', gap: 6 }}>
                  {integ.fields.filter(f => f.value).map(f => (
                    <div key={f.label} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span style={{ color: 'var(--color-text-secondary)' }}>{f.label}</span>
                      <span style={{ fontWeight: 500, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.value}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', textAlign: 'center', padding: '8px 0' }}>
                  Não configurado
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
