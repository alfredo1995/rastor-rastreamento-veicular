import { useState, useEffect, useCallback } from 'react'
import api from '../services/api'

// Nome tecnico do job -> o que ele faz, em portugues de quem opera.
const JOBS = {
  'fila-whatsapp': {
    label: 'Fila de WhatsApp',
    desc: 'Entrega as mensagens que a régua, o NPS e a agenda deixaram na fila.',
  },
  'sync-posicoes': {
    label: 'Posições do Mapa',
    desc: 'Busca na plataforma de rastreamento onde cada veículo está agora.',
  },
  'regua-cobranca': {
    label: 'Régua de Cobrança',
    desc: 'Percorre as faturas e dispara os passos da régua no horário marcado.',
  },
  'faturas-recorrentes': {
    label: 'Faturas Recorrentes',
    desc: 'Cria a fatura do mês para quem tem mensalidade e ainda não recebeu.',
  },
}

function quandoFoi(iso) {
  if (!iso) return 'ainda não rodou'
  const d = new Date(iso)
  const minutos = Math.floor((Date.now() - d.getTime()) / 60000)
  if (minutos < 1) return 'agora há pouco'
  if (minutos < 60) return `há ${minutos} min`
  if (minutos < 1440) return `há ${Math.floor(minutos / 60)} h`
  return d.toLocaleString('pt-BR')
}

// Como cada contador do resultado se lê: [singular, plural]. O nome técnico
// da chave sozinho produz "1 empresas", e a tela mostra isso o dia inteiro.
const CONTADORES = {
  empresas: ['empresa', 'empresas'],
  enviadas: ['mensagem enviada', 'mensagens enviadas'],
  adiadas: ['adiada para depois', 'adiadas para depois'],
  desistidas: ['desistida', 'desistidas'],
  destravadas: ['destravada', 'destravadas'],
  gravadas: ['posição gravada', 'posições gravadas'],
  sem_veiculo: ['posição sem veículo cadastrado', 'posições sem veículo cadastrado'],
  geradas: ['fatura gerada', 'faturas geradas'],
  avaliadas: ['fatura avaliada', 'faturas avaliadas'],
  passos: ['passo disparado', 'passos disparados'],
}

// Chave desconhecida: tira o "s" final no singular. Cobre os contadores que
// vierem a existir sem que a tela precise ser editada junto.
function rotuloDoContador(chave, valor) {
  const par = CONTADORES[chave]
  if (par) return par[valor === 1 ? 0 : 1]
  const nome = chave.replace(/_/g, ' ')
  return valor === 1 ? nome.replace(/s$/, '') : nome
}

// O resultado de cada job tem forma própria; percorrer os contadores evita
// ter que ensinar a tela sobre cada um deles.
function resumoDoResultado(r) {
  if (!r || typeof r !== 'object') return null
  const partes = Object.entries(r)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .map(([k, v]) => `${v} ${rotuloDoContador(k, v)}`)
  return partes.length ? partes.join(' · ') : 'nada a fazer'
}

/*
 * O primeiro item desta lista dizia "Bloquear Inadimplentes / Bloqueia
 * clientes com faturas vencidas", em vermelho e com ícone de alerta. Ele muda
 * um rótulo no CRM: nenhum veículo para, e nenhum deixa de ser rastreado.
 *
 * Quem clicasse teria toda razão em acreditar que os carros pararam — e essa
 * crença dura até o cliente inadimplente aparecer rodando. Três coisas
 * diferentes se chamavam "bloqueio" no sistema; ver o cabeçalho de
 * `automations.routes.ts` para as três.
 */
const automations = [
  { key: 'marcar-inadimplentes', label: 'Marcar Inadimplentes', desc: 'Muda o status no CRM de quem tem fatura vencida. O veículo continua sendo rastreado e continua circulando.', color: 'var(--color-orange)', icon: '!' },
  { key: 'generate-invoices', label: 'Gerar Faturas Recorrentes', desc: 'Cria faturas para o próximo ciclo', color: 'var(--color-blue)', icon: '$' },
  { key: 'notify-overdue', label: 'Notificar Atraso (WhatsApp)', desc: 'Envia lembrete de faturas vencidas via WhatsApp', color: 'var(--color-orange)', icon: 'W' },
  { key: 'notify-due-soon', label: 'Lembrete Vencimento (WhatsApp)', desc: 'Avisa faturas próximas do vencimento via WhatsApp', color: 'var(--color-teal)', icon: 'W' },
  { key: 'notify-payment', label: 'Confirmar Pagamento (WhatsApp)', desc: 'Notifica pagamentos confirmados via WhatsApp', color: 'var(--color-green)', icon: 'W' },
  { key: 'process-whatsapp-queue', label: 'Processar Fila WhatsApp', desc: 'Processa mensagens pendentes na fila', color: 'var(--color-purple)', icon: 'W' },
  { key: 'notify-overdue-sms', label: 'Notificar Atraso (SMS)', desc: 'Envia SMS de cobrança para faturas vencidas', color: '#FF6B35', icon: 'S' },
  { key: 'notify-due-soon-sms', label: 'Lembrete Vencimento (SMS)', desc: 'Envia SMS avisando vencimento próximo', color: '#E8871E', icon: 'S' },
  { key: 'notify-payment-sms', label: 'Confirmar Pagamento (SMS)', desc: 'Envia SMS confirmando pagamento recebido', color: '#2ECC71', icon: 'S' },
  { key: 'notify-overdue-email', label: 'Notificar Atraso (E-mail)', desc: 'Envia e-mail de cobrança para faturas vencidas', color: '#3498DB', icon: '@' },
  { key: 'notify-due-soon-email', label: 'Lembrete Vencimento (E-mail)', desc: 'Envia e-mail avisando vencimento próximo', color: '#2980B9', icon: '@' },
  { key: 'notify-payment-email', label: 'Confirmar Pagamento (E-mail)', desc: 'Envia e-mail confirmando pagamento recebido', color: '#27AE60', icon: '@' },
]

/**
 * O QUE PEDE CONFIRMACAO, E POR QUE.
 *
 * Achado em 08/09/2026: um clique em "Gerar Faturas Recorrentes" criou duas
 * faturas na hora, sem uma pergunta e sem um total. Ali eram duas; numa frota
 * de quatrocentas placas sao quatrocentas, do mesmo clique.
 *
 * O sistema ja sabe fazer melhor — a atribuicao de plano em lote da v6.8.29
 * mostra quantas placas e quanto por mes ANTES de aplicar, com o argumento de
 * que decidir sem ver o total e decidir no escuro. A acao que literalmente
 * cobra o cliente nao tinha o mesmo cuidado.
 *
 * O criterio e ALCANCE, e nao gravidade sentida: entra tudo que sai do painel
 * — cria documento financeiro ou chega ao cliente. `marcar-inadimplentes` fica
 * de fora porque so muda um rotulo no CRM (o proprio texto dele diz que o
 * veiculo continua rodando), e confirmar o que nao sai daqui ensina a clicar
 * "sim" sem ler, que e o que estraga a confirmacao das outras.
 *
 * NAO ha previa com numeros porque nenhuma destas rotas tem simulacao — invocar
 * uma so para contar exigiria backend novo. Entao a confirmacao diz o que vai
 * acontecer, que e o minimo honesto: prometer um total que nao se sabe seria
 * pior que nao mostrar total nenhum.
 */
const CONSEQUENCIA = {
  'generate-invoices':
    'Cria faturas de verdade para todos os clientes com mensalidade que ainda nao receberam a deste ciclo. Nao ha desfazer em lote.',
  'process-whatsapp-queue':
    'ENVIA agora as mensagens que estao na fila. Elas chegam ao WhatsApp do cliente.',
  'notify-overdue': 'Manda WhatsApp para TODOS os clientes com fatura vencida.',
  'notify-due-soon': 'Manda WhatsApp para todos os clientes com fatura perto do vencimento.',
  'notify-payment': 'Manda WhatsApp para todos os clientes com pagamento confirmado.',
  'notify-overdue-sms': 'Manda SMS para TODOS os clientes com fatura vencida — e SMS tem custo por mensagem.',
  'notify-due-soon-sms': 'Manda SMS para todos os clientes com fatura perto do vencimento — SMS tem custo por mensagem.',
  'notify-payment-sms': 'Manda SMS para todos os clientes com pagamento confirmado — SMS tem custo por mensagem.',
  'notify-overdue-email': 'Manda e-mail de cobranca para TODOS os clientes com fatura vencida.',
  'notify-due-soon-email': 'Manda e-mail para todos os clientes com fatura perto do vencimento.',
  'notify-payment-email': 'Manda e-mail para todos os clientes com pagamento confirmado.',
}

export default function Automations() {
  const [results, setResults] = useState({})
  const [running, setRunning] = useState({})
  // Qual acao esta esperando confirmacao. Uma de cada vez: abrir a segunda
  // fecha a primeira, e ninguem confirma no cartao errado.
  const [confirmando, setConfirmando] = useState(null)
  const [workers, setWorkers] = useState(null)

  const carregarWorkers = useCallback(async () => {
    try {
      const res = await api.get('/automations/workers')
      setWorkers(res.data?.data ?? [])
    } catch {
      // Servidor antigo não tem a rota. Sem painel é melhor do que erro na tela.
      setWorkers([])
    }
  }, [])

  useEffect(() => { carregarWorkers() }, [carregarWorkers])

  async function run(auto) {
    setConfirmando(null)
    setRunning(prev => ({ ...prev, [auto.key]: true }))
    try {
      const res = await api.post(`/automations/${auto.key}`)
      setResults(prev => ({ ...prev, [auto.key]: { success: true, message: res.data.message || 'Executado com sucesso!' } }))
    } catch (err) {
      setResults(prev => ({ ...prev, [auto.key]: { success: false, message: err.response?.data?.message || 'Erro ao executar' } }))
    } finally {
      setRunning(prev => ({ ...prev, [auto.key]: false }))
      carregarWorkers()
    }
  }

  // Agrupar por canal
  const whatsapp = automations.filter(a => a.icon === 'W')
  const sms = automations.filter(a => a.icon === 'S')
  const email = automations.filter(a => a.icon === '@')
  const system = automations.filter(a => !['W', 'S', '@'].includes(a.icon))

  function renderCard(auto) {
    return (
      <div key={auto.key} className="ios-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <div style={{
            width: 28, height: 28, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: auto.color, color: 'white', fontSize: 12, fontWeight: 700,
          }}>
            {auto.icon}
          </div>
          <div style={{ fontWeight: 600, fontSize: 15 }}>{auto.label}</div>
        </div>
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 16 }}>{auto.desc}</div>
        {confirmando === auto.key ? (
          <div style={{
            padding: '12px 14px', borderRadius: 8, marginBottom: 10,
            background: 'rgba(255,149,0,0.10)', border: '1px solid rgba(255,149,0,0.35)',
          }}>
            <div style={{ fontSize: 13, marginBottom: 12, color: 'var(--color-text)' }}>
              {CONSEQUENCIA[auto.key]}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className="ios-btn ios-btn-danger ios-btn-sm"
                onClick={() => run(auto)}
                disabled={running[auto.key]}
              >
                {running[auto.key] ? 'Executando...' : 'Confirmar'}
              </button>
              <button className="ios-btn ios-btn-sm" onClick={() => setConfirmando(null)}>
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button
            className="ios-btn ios-btn-primary ios-btn-sm"
            // Acao que sai do painel pergunta antes; a que so mexe no CRM, nao.
            onClick={() => (CONSEQUENCIA[auto.key] ? setConfirmando(auto.key) : run(auto))}
            disabled={running[auto.key]}
          >
            {running[auto.key] ? 'Executando...' : 'Executar'}
          </button>
        )}
        {results[auto.key] && (
          <div style={{
            marginTop: 10, padding: '8px 12px', borderRadius: 8, fontSize: 13,
            background: results[auto.key].success ? 'rgba(52,199,89,0.08)' : 'rgba(255,59,48,0.08)',
            color: results[auto.key].success ? 'var(--color-green)' : 'var(--color-red)',
          }}>
            {results[auto.key].message}
          </div>
        )}
      </div>
    )
  }

  function renderWorker(w) {
    const info = JOBS[w.nome] ?? { label: w.nome, desc: '' }
    const cor = w.ligado ? 'var(--color-green)' : 'var(--color-text-secondary)'
    return (
      <div key={w.nome} className="ios-card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: cor, flexShrink: 0 }} />
          <div style={{ fontWeight: 600, fontSize: 15 }}>{info.label}</div>
          <div style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', color: cor }}>
            {w.rodando ? 'rodando' : w.ligado ? 'ligado' : 'desligado'}
          </div>
        </div>
        <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 10 }}>{info.desc}</div>
        <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', display: 'grid', gap: 3 }}>
          <div>Agenda: {w.agendamento}</div>
          <div>Última: {quandoFoi(w.ultima_execucao)}{w.execucoes > 0 ? ` · ${w.execucoes} execuç${w.execucoes === 1 ? 'ão' : 'ões'}` : ''}</div>
          {w.ultimo_erro
            ? <div style={{ color: 'var(--color-red)' }}>Erro: {w.ultimo_erro}</div>
            : resumoDoResultado(w.ultimo_resultado) && <div>Resultado: {resumoDoResultado(w.ultimo_resultado)}</div>}
        </div>
      </div>
    )
  }

  return (
    <div>
      <h1 className="app-page-title">Automações</h1>

      {/* Rotinas automáticas — o que roda sozinho, sem ninguém clicar */}
      {workers && workers.length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              Rotinas automáticas
            </div>
            <button className="ios-btn ios-btn-sm" onClick={carregarWorkers}>Atualizar</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
            {workers.map(renderWorker)}
          </div>
        </>
      )}

      {/* Sistema */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        Sistema
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {system.map(renderCard)}
      </div>

      {/* WhatsApp */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        WhatsApp
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {whatsapp.map(renderCard)}
      </div>

      {/* SMS */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        SMS
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {sms.map(renderCard)}
      </div>

      {/* E-mail */}
      <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-secondary)', marginBottom: 10, textTransform: 'uppercase', letterSpacing: 0.5 }}>
        E-mail
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 16, marginBottom: 24 }}>
        {email.map(renderCard)}
      </div>
    </div>
  )
}
