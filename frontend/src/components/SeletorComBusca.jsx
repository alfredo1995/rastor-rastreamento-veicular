/**
 * Seletor com busca, para listas que não cabem num `<select>`.
 *
 * ─── Por que não `<select>` e por que não `<datalist>` ────────────────
 *
 * A empresa em produção tem 110 clientes e 403 veículos. Um `<select>` nativo
 * com 403 opções obriga a rolar procurando a placa, e no celular vira uma roda
 * gigante — foi o que a tela de Ordens de Serviço passou a ter quando trocou
 * os campos de ID numérico por seleção.
 *
 * `<datalist>` resolveria em duas linhas e não serve: o Safari não filtra
 * enquanto se digita, o Firefox exige clique para abrir, e nenhum dos dois
 * deixa estilizar. Um campo que funciona em um navegador e não em outro é pior
 * do que um campo feio que funciona nos dois.
 *
 * ─── O que ele garante ────────────────────────────────────────────────
 *
 * O valor só muda quando alguém ESCOLHE um item da lista. Digitar texto solto
 * não seleciona nada — sem isso, o operador digitaria meio nome, salvaria, e o
 * formulário mandaria vazio sem avisar.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { casaTermo } from '../utils/buscaLocal'

/** Quantos itens a lista mostra de uma vez.
 *
 *  Existe para a lista não travar a tela com 403 nós no DOM — mas o teto NÃO
 *  pode ser mudo: ver o rodapé lá embaixo. */
const TETO = 50

export default function SeletorComBusca({
  itens,                 // [{ valor, rotulo, detalhe? }]
  valor,                 // valor escolhido (ou '')
  aoEscolher,
  placeholder = 'Digite para buscar',
  vazio = 'Nenhum resultado',
  desabilitado = false,
  obrigatorio = false,
  id,
}) {
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState(false)
  const [destacado, setDestacado] = useState(0)
  const caixa = useRef(null)

  const escolhido = useMemo(
    () => itens.find((i) => String(i.valor) === String(valor)) ?? null,
    [itens, valor]
  )

  // Fecha ao clicar fora. Sem isso a lista fica aberta por cima do resto do
  // formulário e o operador não consegue chegar no campo de baixo.
  useEffect(() => {
    function fora(e) {
      if (caixa.current && !caixa.current.contains(e.target)) setAberto(false)
    }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [])

  /*
    `casaTermo` e não `includes`: a lista de clientes mistura documento com
    máscara e sem ela (`11.333.448/0001-43` ao lado de `52000277055`), e com
    `includes` metade dos clientes só é achada de um jeito. Ver
    `utils/buscaLocal.js` — as regras são as mesmas que a busca do servidor
    aprendeu em 08/10/2026.
  */
  const { filtrados, escondidos } = useMemo(() => {
    const casam = busca.trim()
      ? itens.filter((i) => casaTermo(busca, [i.rotulo, i.detalhe]))
      : itens
    // Conta o que ficou de fora em vez de cortar calado: lista cortada em
    // silêncio parece completa, e o item na posição 51 some sem sinal — que é
    // exatamente o "não existe" que a busca veio desfazer.
    return { filtrados: casam.slice(0, TETO), escondidos: Math.max(0, casam.length - TETO) }
  }, [itens, busca])

  function escolher(item) {
    aoEscolher(item ? String(item.valor) : '')
    setBusca('')
    setAberto(false)
  }

  function teclado(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAberto(true); setDestacado((d) => Math.min(d + 1, filtrados.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setDestacado((d) => Math.max(d - 1, 0)) }
    else if (e.key === 'Enter' && aberto) { e.preventDefault(); if (filtrados[destacado]) escolher(filtrados[destacado]) }
    else if (e.key === 'Escape') { setAberto(false) }
  }

  return (
    <div ref={caixa} style={{ position: 'relative' }}>
      {escolhido && !aberto ? (
        <div
          className="ios-input"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
            gap: 8, cursor: desabilitado ? 'not-allowed' : 'pointer',
            opacity: desabilitado ? 0.5 : 1,
          }}
          onClick={() => { if (!desabilitado) { setAberto(true); setDestacado(0) } }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {escolhido.rotulo}
            {escolhido.detalhe && (
              <span style={{ color: 'var(--color-text-secondary)' }}> — {escolhido.detalhe}</span>
            )}
          </span>
          <button className="ios-btn"
            type="button"
            aria-label="Limpar seleção"
            onClick={(e) => { e.stopPropagation(); escolher(null) }}
            style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--color-text-secondary)' }}
          >×</button>
        </div>
      ) : (
        <input
          id={id}
          className="ios-input"
          value={busca}
          disabled={desabilitado}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(e) => { setBusca(e.target.value); setAberto(true); setDestacado(0) }}
          onFocus={() => setAberto(true)}
          onKeyDown={teclado}
        />
      )}

      {/* O campo escondido carrega a validação nativa do formulário: sem ele,
          `required` não teria em que se apoiar, já que o visível some quando há
          escolha. */}
      {obrigatorio && (
        <input
          tabIndex={-1}
          required
          value={valor ?? ''}
          onChange={() => {}}
          style={{ position: 'absolute', opacity: 0, height: 0, width: 0, pointerEvents: 'none' }}
        />
      )}

      {aberto && !desabilitado && (
        <ul
          role="listbox"
          style={{
            position: 'absolute', zIndex: 30, left: 0, right: 0, top: '100%', marginTop: 4,
            maxHeight: 260, overflowY: 'auto', listStyle: 'none', padding: 4, margin: 0,
            background: 'var(--color-surface)', border: '1px solid var(--color-separator)',
            borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
          }}
        >
          {filtrados.length === 0 && (
            <li style={{ padding: '8px 10px', fontSize: 14, color: 'var(--color-text-secondary)' }}>{vazio}</li>
          )}
          {filtrados.map((i, idx) => (
            <li
              key={i.valor}
              role="option"
              aria-selected={idx === destacado}
              onMouseEnter={() => setDestacado(idx)}
              onMouseDown={(e) => { e.preventDefault(); escolher(i) }}
              style={{
                padding: '8px 10px', borderRadius: 7, cursor: 'pointer', fontSize: 14,
                background: idx === destacado ? 'var(--color-surface-secondary)' : 'transparent',
              }}
            >
              <div>{i.rotulo}</div>
              {i.detalhe && (
                <div style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{i.detalhe}</div>
              )}
            </li>
          ))}
          {/* O teto que se anuncia. Sem esta linha, quem procura um cliente
              que caiu na posição 51 recebe uma lista com cara de resposta
              completa e conclui que ele não está cadastrado. */}
          {escondidos > 0 && (
            <li
              aria-live="polite"
              style={{
                padding: '8px 10px', fontSize: 12, color: 'var(--color-text-secondary)',
                borderTop: '1px solid var(--color-separator)', marginTop: 4,
              }}
            >
              Mostrando {TETO} de {TETO + escondidos} — escreva mais para estreitar a busca.
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
