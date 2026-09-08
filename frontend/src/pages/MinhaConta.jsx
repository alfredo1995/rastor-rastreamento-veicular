/**
 * Minha Conta — hoje, o segundo fator.
 *
 * ─── Por que uma tela PRÓPRIA, e não dentro de Usuários ───────────────
 *
 * Porque ninguém liga o segundo fator de outra pessoa. Em Usuários, um admin
 * edita as contas da empresa; aqui, cada um mexe só na sua — e a API recusa
 * qualquer outra coisa: nenhuma rota de `/auth/2fa` aceita um id de usuário.
 *
 * Ligar por outro exigiria entregar o segredo a ele; desligar por outro seria
 * remover a proteção de terceiro, que é exatamente o caminho que um invasor
 * com conta de admin usaria para chegar nas demais.
 */
import { useEffect, useState } from 'react'
import api from '../services/api'
import { useAuth } from '../contexts/AuthContext'

export default function MinhaConta() {
  const { user } = useAuth()
  const [estado, setEstado] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')

  // O passo a passo da ativação.
  const [setup, setSetup] = useState(null)
  const [codigo, setCodigo] = useState('')
  const [resgates, setResgates] = useState(null)

  // O desligamento pede a senha.
  const [desligando, setDesligando] = useState(false)
  const [senha, setSenha] = useState('')

  async function carregar() {
    setCarregando(true)
    setErro('')
    try {
      const r = await api.get('/auth/2fa')
      setEstado(r.data?.data ?? null)
    } catch (e) {
      setErro(e.response?.data?.message || 'Não foi possível ler o estado da sua conta.')
    } finally {
      setCarregando(false)
    }
  }

  useEffect(() => {
    carregar()
  }, [])

  async function iniciar() {
    setErro('')
    try {
      const r = await api.post('/auth/2fa/iniciar')
      setSetup(r.data?.data ?? null)
      setCodigo('')
    } catch (e) {
      setErro(e.response?.data?.message || 'Não foi possível iniciar a configuração.')
    }
  }

  async function confirmar(e) {
    e.preventDefault()
    setErro('')
    try {
      const r = await api.post('/auth/2fa/confirmar', { codigo })
      // Os códigos vêm UMA vez: são gravados como hash, e nem o suporte
      // consegue mostrá-los de novo. Por isso eles substituem a tela inteira
      // em vez de aparecerem num canto.
      setResgates(r.data?.data?.codigos_de_resgate ?? [])
      setSetup(null)
      await carregar()
    } catch (e) {
      setErro(e.response?.data?.message || 'Código incorreto.')
      setCodigo('')
    }
  }

  async function desligar(e) {
    e.preventDefault()
    setErro('')
    try {
      await api.post('/auth/2fa/desligar', { senha })
      setSenha('')
      setDesligando(false)
      setAviso('Segundo fator desligado. Sua conta passa a depender só da senha.')
      await carregar()
    } catch (e) {
      setErro(e.response?.data?.message || 'Não foi possível desligar.')
    }
  }

  return (
    <div style={{ padding: 20, maxWidth: 640, margin: '0 auto' }}>
      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 650 }}>Minha conta</h1>
      <p style={{ color: 'var(--color-text-secondary)', marginTop: 4, fontSize: 14 }}>
        {user?.nome} · {user?.email}
      </p>

      {erro && <div className="ios-alert ios-alert-error" style={{ margin: '16px 0' }}>{erro}</div>}
      {aviso && <div className="ios-alert" style={{ margin: '16px 0' }}>{aviso}</div>}

      {carregando && <p style={{ color: 'var(--color-text-secondary)' }}>Carregando…</p>}

      {/* Os códigos de resgate, logo depois de ligar. */}
      {resgates && (
        <div className="ios-card" style={{ padding: 20, marginTop: 16, borderColor: 'var(--color-orange, #f59e0b)' }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>Guarde estes códigos agora</h2>
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
            Eles <strong>não serão mostrados outra vez</strong> — o sistema guarda só o resumo
            criptográfico deles, e nem o suporte consegue recuperá-los. Cada um serve{' '}
            <strong>uma vez</strong>, e é o que te faz entrar se você perder o celular.
          </p>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
              gap: 8,
              fontFamily: 'var(--font-mono, monospace)',
              fontSize: 15,
              margin: '14px 0',
            }}
          >
            {resgates.map((c) => (
              <div key={c} style={{ padding: '6px 8px', background: 'var(--color-bg-secondary, #f2f2f7)', borderRadius: 6 }}>
                {c}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="ios-btn"
              onClick={() => navigator.clipboard?.writeText(resgates.join('\n'))}
            >
              Copiar
            </button>
            <button className="ios-btn" onClick={() => window.print()}>
              Imprimir
            </button>
            <button className="ios-btn ios-btn-primary" onClick={() => setResgates(null)}>
              Já guardei
            </button>
          </div>
        </div>
      )}

      {/* O passo a passo da ativação. */}
      {setup && (
        <div className="ios-card" style={{ padding: 20, marginTop: 16 }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>1. Leia o código no seu aplicativo</h2>
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
            Google Authenticator, Authy, 1Password ou Microsoft Authenticator — qualquer um serve.
          </p>

          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start', margin: '12px 0' }}>
            {/* Fundo branco sempre: leitor de QR espera módulo escuro sobre
                claro, e no tema escuro o cartão em volta é escuro. */}
            <img
              src={setup.qrcode}
              alt="QR Code para o aplicativo autenticador"
              width={190}
              height={190}
              style={{ background: '#fff', padding: 8, borderRadius: 8 }}
            />
            <div style={{ flex: 1, minWidth: 220 }}>
              <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', margin: '0 0 6px' }}>
                Se a câmera não ler, digite este código no aplicativo:
              </p>
              <code
                style={{
                  display: 'block',
                  wordBreak: 'break-all',
                  padding: '8px 10px',
                  background: 'var(--color-bg-secondary, #f2f2f7)',
                  borderRadius: 6,
                  fontSize: 14,
                }}
              >
                {setup.segredo}
              </code>
            </div>
          </div>

          <h2 style={{ margin: '18px 0 0', fontSize: 17 }}>2. Digite o código que ele mostra</h2>
          <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
            Isso prova que o aplicativo guardou o segredo. <strong>O segundo fator só passa a valer
            depois deste passo</strong> — se você fechar esta tela agora, nada muda na sua conta.
          </p>
          <form onSubmit={confirmar} style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <input
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              placeholder="000000"
              required
              autoFocus
              autoComplete="one-time-code"
              inputMode="numeric"
              style={{ fontSize: 18, letterSpacing: 2, textAlign: 'center', width: 140 }}
            />
            <button type="submit" className="ios-btn ios-btn-primary">Confirmar e ligar</button>
            <button type="button" className="ios-btn" onClick={() => setSetup(null)}>Cancelar</button>
          </form>
        </div>
      )}

      {/* O estado atual. */}
      {!carregando && !setup && estado && (
        <div className="ios-card" style={{ padding: 20, marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>Segundo fator</h2>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: '2px 8px',
                borderRadius: 99,
                color: estado.ativo ? 'var(--color-green, #16a34a)' : 'var(--color-text-secondary)',
                background: estado.ativo ? 'var(--color-green-bg, #e7f6ec)' : 'var(--color-bg-secondary, #f2f2f7)',
              }}
            >
              {estado.ativo ? 'LIGADO' : 'DESLIGADO'}
            </span>
          </div>

          {estado.ativo ? (
            <>
              <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
                Ligado em {new Date(estado.ativado_em).toLocaleString('pt-BR')}. Todo login nesta
                conta passa a pedir o código do aplicativo.
              </p>
              <p style={{ fontSize: 14 }}>
                Códigos de resgate disponíveis: <strong>{estado.resgates_disponiveis}</strong>
                {estado.resgates_disponiveis <= 2 && (
                  <span style={{ color: 'var(--color-red)' }}>
                    {' '}— estão acabando. Desligue e ligue de novo para gerar dez novos.
                  </span>
                )}
              </p>

              {desligando ? (
                <form onSubmit={desligar} style={{ marginTop: 12 }}>
                  <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
                    Digite sua senha para confirmar. Sem ela, um token roubado bastaria para
                    remover a proteção que existe justamente para o caso de ele vazar.
                  </p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      type="password"
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                      placeholder="Sua senha"
                      required
                      autoFocus
                    />
                    <button type="submit" className="ios-btn" style={{ color: 'var(--color-red)' }}>
                      Desligar
                    </button>
                    <button type="button" className="ios-btn" onClick={() => { setDesligando(false); setSenha('') }}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <button className="ios-btn" style={{ marginTop: 10 }} onClick={() => setDesligando(true)}>
                  Desligar segundo fator
                </button>
              )}
            </>
          ) : (
            <>
              <p style={{ fontSize: 14, color: 'var(--color-text-secondary)' }}>
                Com ele ligado, saber sua senha não basta para entrar na sua conta. Senha vaza por
                reuso, por phishing e por vazamento de outro serviço — o segundo fator é o que faz
                a senha sozinha não bastar.
              </p>
              {estado.configuracao_pendente && (
                <p style={{ fontSize: 14, color: 'var(--color-orange, #b45309)' }}>
                  Você começou a configurar e não confirmou o código. Comece de novo — o segredo
                  anterior é substituído.
                </p>
              )}
              <button className="ios-btn ios-btn-primary" style={{ marginTop: 10 }} onClick={iniciar}>
                Ligar segundo fator
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
