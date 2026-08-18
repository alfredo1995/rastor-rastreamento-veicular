// Utilidades compartilhadas de formatação e UI
// Consumido por CrudPage, Clients, Vehicles, VehicleAssembly, Tenants, PlatformPlans...

export function removeAccents(str) {
  if (str == null) return ''
  return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export function formatCpfCnpj(val) {
  const digits = String(val || '').replace(/\D/g, '').slice(0, 14)
  if (digits.length <= 11) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{0,2})/, (_, a, b, c, d) =>
      d ? `${a}.${b}.${c}-${d}` : c ? `${a}.${b}.${c}` : b ? `${a}.${b}` : a
    )
  }
  return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})/, (_, a, b, c, d, e) =>
    e ? `${a}.${b}.${c}/${d}-${e}` : d ? `${a}.${b}.${c}/${d}` : c ? `${a}.${b}.${c}` : b ? `${a}.${b}` : a
  )
}

export function formatPhone(val, maxDigits = 11) {
  const digits = String(val || '').replace(/\D/g, '').slice(0, maxDigits)
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, (_, a, b, c) =>
      c ? `(${a}) ${b}-${c}` : b ? `(${a}) ${b}` : a ? `(${a}` : ''
    )
  }
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, (_, a, b, c) =>
    c ? `(${a}) ${b}-${c}` : b ? `(${a}) ${b}` : a ? `(${a}` : ''
  )
}

// Toast singleton timer compartilhado
let _toastTimer = null
export function copyToClipboard(text, setToast) {
  if (!text || text === '-') return
  navigator.clipboard.writeText(String(text)).then(() => {
    clearTimeout(_toastTimer)
    setToast('Copiado!')
    _toastTimer = setTimeout(() => setToast(''), 1800)
  }).catch(() => {})
}

// Opções de motivo usadas nos modais de inativar/excluir (Clients, Vehicles, VehicleAssembly, Tenants...)
export const MOTIVO_OPTIONS = [
  { value: 'inadimplente', label: 'Inadimplente' },
  { value: 'servicos_cancelados', label: 'Servicos Cancelados' },
  { value: 'outros', label: 'Outros' },
]

// Estilo do botão de ação 30x30 (E=laranja, X=vermelho, V=azul, VV=verde...)
export function actionBtnStyle(color, fontSize = 12) {
  return {
    width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    fontSize, fontWeight: 700, color: '#fff', background: color,
  }
}

// Mapa de cores de badge de status (usado por getStatusBadge em ui.jsx)
export const STATUS_BADGE_MAP = {
  ativo: 'ios-badge-green',
  inativo: 'ios-badge-gray',
  pendente: 'ios-badge-orange',
  pago: 'ios-badge-green',
  cancelado: 'ios-badge-red',
  inadimplente: 'ios-badge-red',
  suspenso: 'ios-badge-orange',
  aberta: 'ios-badge-blue',
  concluida: 'ios-badge-green',
  cancelada: 'ios-badge-red',
  livre: 'ios-badge-green',
  vinculado: 'ios-badge-blue',
  estoque: 'ios-badge-gray',
  bancada: 'ios-badge-orange',
  com_tecnico: 'ios-badge-purple',
  enviado_instalacao: 'ios-badge-cyan',
  instalado: 'ios-badge-blue',
  disponivel: 'ios-badge-green',
}
