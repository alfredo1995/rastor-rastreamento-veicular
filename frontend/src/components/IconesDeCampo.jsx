/**
 * Os icones de CAMPO: o fone ao lado do telefone, o alfinete ao lado da cidade.
 *
 * Nasceram em 07/10/2026 do pedido do dono sobre a tela de Indicadores —
 * "coloca icone de telefone" — e ficam num arquivo so porque o mesmo telefone
 * aparece em tres lugares da mesma tela (o cartao, o cabecalho da secao do
 * formulario e a ficha que o botao Ver abre). Tres desenhos soltos divergiriam
 * no primeiro ajuste.
 *
 * ─── Por que desenho, e nao emoji ─────────────────────────────────────
 *
 * Porque emoji NAO ACEITA COR. O painel ja tinha sido mordido por isso: o 📞
 * sai vermelho e o 💳 amarelo dentro de um cabecalho cinza, cada um puxando o
 * olho para um lado enquanto o texto ao lado e cinza — e nao ha CSS que
 * conserte, `color` nao atinge a tinta do glifo. Pior, o desenho do emoji vem
 * da fonte do SISTEMA: muda de forma entre Windows, Android e iPhone, e glifo
 * que a fonte nao tem vira o retangulo vazio (foi o caso do 🛻 em 82 veiculos,
 * no Windows 10).
 *
 * Com `currentColor` o icone herda a cor de onde esta — cinza no cabecalho da
 * secao, terciario ao lado do telefone no cartao — e vale nos dois temas sem
 * nenhuma regra a mais.
 *
 * A linguagem visual e a MESMA do menu lateral (`Sidebar.jsx`): contorno de
 * peso 2, pontas arredondadas, caixa de 24. Sem isso o painel teria dois
 * conjuntos de icones com sotaques diferentes na mesma tela.
 */

/* `tamanho` em vez de width/height soltos: o cartao pede 14, o cabecalho da
 * secao pede 15 e a ficha pede 16, e e o unico numero que muda entre eles. */
const base = (tamanho) => ({
  width: tamanho, height: tamanho, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
  /* `aria-hidden` por padrao: o icone esta sempre ao lado de um texto que ja
   * diz a mesma coisa (o rotulo do campo, ou o `title` de quem o posiciona).
   * Anunciado duas vezes, o leitor de tela fica repetitivo. */
  'aria-hidden': 'true',
})

/** Fone no gancho — telefone de contato. */
export const IconeTelefone = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <path d="M21 16.9v2.6a2 2 0 0 1-2.2 2 19.5 19.5 0 0 1-8.5-3 19.2 19.2 0 0 1-5.9-5.9 19.5 19.5 0 0 1-3-8.6A2 2 0 0 1 3.4 2H6a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L7.1 9.8a16 16 0 0 0 6 6l1.2-1.1a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.8 2z" />
  </svg>
)

/** Envelope — e-mail. */
export const IconeEmail = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <rect x="2.5" y="5" width="19" height="14" rx="2" />
    <path d="M3 6.5l9 6 9-6" />
  </svg>
)

/** Alfinete no mapa — cidade, endereco. */
export const IconeLocal = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <path d="M12 21.5s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11z" />
    <circle cx="12" cy="10.2" r="2.6" />
  </svg>
)

/** Cracha com a foto e duas linhas — CPF/CNPJ. */
export const IconeDocumento = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
    <circle cx="8" cy="10.5" r="2" />
    <path d="M4.8 16.2a3.4 3.4 0 0 1 6.4 0" />
    <path d="M14.5 9.5h4.5M14.5 13.5h4.5" />
  </svg>
)

/**
 * Chave — a chave PIX.
 *
 * Chave de porta, e nao o simbolo do PIX: o losango do PIX nao se le a 14px
 * (vira um quadrado torto) e, desenhado em contorno, fica igual ao alfinete.
 * A palavra "chave" esta no rotulo do campo, e o desenho a confirma.
 */
export const IconeChave = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <circle cx="7.5" cy="16.5" r="3.5" />
    <path d="M10 14l8.5-8.5" />
    <path d="M16 8l2.5 2.5M19 5l2 2" />
  </svg>
)

/** Cedula — valor combinado, recompensa. */
export const IconeDinheiro = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.6" />
    <path d="M6 12h.01M18 12h.01" />
  </svg>
)

/** Folha com dobra — observacao. */
export const IconeNota = ({ tamanho = 14 }) => (
  <svg {...base(tamanho)}>
    <path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
    <path d="M14 2.5V8h5.5" />
    <path d="M8.5 13h7M8.5 17h4.5" />
  </svg>
)

/**
 * Olho — o botao de VER a ficha.
 *
 * Desenho, e nao o emoji 👁️, por um motivo medido no dia anterior nos Pontos
 * de Instalacao: a tinta do 👁️ a 16px da 18x13, contra os 18x19 do ✏️ e do 🗑️
 * que ficam ao lado — dois tercos da altura dos vizinhos, e o botao do meio
 * parecia menor que os outros dois. O contorno aqui ocupa a caixa inteira, e
 * `currentColor` o deixa branco sobre o azul do botao sem nenhuma regra extra.
 */
export const IconeOlho = ({ tamanho = 17 }) => (
  <svg {...base(tamanho)}>
    <path d="M1.8 12S5.5 5.2 12 5.2 22.2 12 22.2 12 18.5 18.8 12 18.8 1.8 12 1.8 12z" />
    <circle cx="12" cy="12" r="3.1" />
  </svg>
)
