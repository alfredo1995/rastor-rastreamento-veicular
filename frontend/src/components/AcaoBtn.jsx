/**
 * Botao de acao do CARTAO: pilula fina com icone + rotulo, um quarto da linha.
 *
 * Nasceu em Indicacoes e virou componente em 02/10/2026, quando o dono comparou
 * as duas telas no celular e decidiu: "botao assim fininho desse tamanho e
 * melhor do que esse quadrinho". O "quadrinho" e o botao de 30x30 (44x44 no
 * toque) com so um emoji dentro — ele obriga a adivinhar o que faz, e no
 * telefone quatro deles viram um bloco de icones sem palavra nenhuma.
 *
 * A pilula ocupa a largura que ja existe, em vez de deixar vao branco dos dois
 * lados. O rotulo e OPCIONAL (`children`): onde o icone e convencao basta ele,
 * e o texto fica no `title`/`aria-label`.
 */
export default function AcaoBtn({ cor, icone, children, onClick, title, tamanhoDoIcone, ajusteDoIcone }) {
  return (
    <button onClick={onClick} title={title} aria-label={title}
      style={{
        background: cor, color: '#fff', border: 'none',
        // O tamanho vem das variaveis do `cupertino.css`, e nao de numeros
        // escritos aqui: em 02/10/2026 esta pilula virou o tamanho de TODO
        // botao do sistema ("quero todos os botoes com esse tamanho"), entao
        // numero repetido aqui seria a segunda fonte da mesma medida — e as
        // duas se separam no primeiro ajuste.
        borderRadius: 'var(--btn-raio)', fontSize: 'var(--btn-corpo)',
        minHeight: 'var(--btn-altura)', height: 'var(--btn-altura)',
        // A folga LATERAL continua sendo daqui, e e a unica coisa que destoa
        // do padrao: 6px em vez dos 12px do `.ios-btn`. Medido na tela — e o
        // maior corpo em que "Qualificar" cabe INTEIRO num botao de um quarto
        // de cartao; com 12px faltavam 2px e o rotulo saia "Qualifi...".
        padding: '7px 6px', fontWeight: 600, cursor: 'pointer',
        gap: 3, minWidth: 0,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        // Um QUARTO da linha, menos os tres vaos de 6px. Com quatro acoes eles
        // preenchem a linha exata; com uma acao so, o botao tem o mesmo tamanho
        // dos quatro do cartao vizinho e fica centralizado.
        flex: '0 1 calc((100% - 18px) / 4)',
        // O teto e para o cartao de LARGURA CHEIA (Clientes): um quarto de
        // 1.250px dava um botao de 300px para a palavra "Ver". Nos cartoes em
        // grade (Indicacoes) o quarto ja da uns 90px e o teto nao encosta.
        maxWidth: 140,
      }}>
      {/* O icone e MAIOR que o corpo do rotulo, e maior ainda quando esta
          sozinho: a 11,5px herdados ele ficava do tamanho de um acento, e sem
          palavra ao lado e ele quem precisa ser lido (pedido do dono em
          02/10/2026). A pilula nao cresce — 32px de altura, com folga.

          `tamanhoDoIcone` existe porque emoji do mesmo `font-size` NAO desenha
          do mesmo tamanho: cada glifo traz a propria folga dentro do quadrado.
          O 🚗 sai visivelmente menor que o 🗑️ a 16px, e so o que o olho ve
          conta. Use para igualar um emoji que destoa, nao para variar a
          hierarquia dos botoes.

          `ajusteDoIcone` e a consequencia do outro: `align-items: center`
          centraliza a CAIXA da linha, nao a tinta do glifo. Crescer o corpo
          cresce a caixa e empurra a linha de base para baixo — medido, a tinta
          do 🚗 a 21px cai 4,8px mais baixo que a do 🗑️ a 16px, e e por isso
          que ele parecia descentralizado no botao. Meca antes de escolher o
          numero; nao chute. */}
      <span style={{
        flexShrink: 0, fontSize: tamanhoDoIcone ?? (children ? 13 : 16), lineHeight: 1,
        // `translateY` e nao `margin`: desloca o desenho sem mexer no layout,
        // entao a pilula continua com 32px e os quatro botoes seguem iguais.
        transform: ajusteDoIcone ? `translateY(${ajusteDoIcone}px)` : undefined,
      }}>{icone}</span>
      {/* Sem rotulo, so o icone — e o caso de Clientes (👁️ ✏️ 🗑️ 🚗 sao
          convencao, nao precisam de palavra). O que o botao faz continua dito
          no `title`/`aria-label`. Em Indicacoes o rotulo FICA: 🔗 🎯 💳 🚫 nao
          se adivinham. */}
      {children ? (
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>
      ) : null}
    </button>
  )
}
