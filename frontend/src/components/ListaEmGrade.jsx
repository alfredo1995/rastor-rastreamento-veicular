/**
 * A GRADE das listas de cartao, e o motivo de ela existir.
 *
 * O dono chama de "planilha" qualquer lista em FAIXA DE LARGURA CHEIA: 1.200px
 * por registro para mostrar quatro dados curtos, com meia tela de branco a
 * direita, e oito registros que nao cabem numa tela. Trocar a tabela por um
 * cartao nao resolve isso sozinho — o que resolve e a grade.
 *
 * `auto-fill` e nao `auto-fit`: com `auto-fit` um cartao sozinho estica pela
 * faixa inteira e o desperdicio volta. Com `auto-fill` ele para no minimo e o
 * resto da faixa fica vazio de proposito.
 *
 * `min(Npx, 100%)` porque a coluna minima nao pode ser maior que a tela: num
 * celular de 360px com o padding do conteudo, uma faixa de 330 estouraria e a
 * pagina inteira rolaria para o lado.
 *
 * Nasceu dentro de Reports.jsx em 01/10/2026 e virou componente em 09/10,
 * quando o mesmo conserto precisou valer para Contratos, NFS-e, Asaas, SMS,
 * WhatsApp, Reajustes e Observabilidade.
 */
export default function ListaEmGrade({ min = 330, gap = 12, children, style }) {
  return (
    <div style={{
      display: 'grid', gap,
      gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, 100%), 1fr))`,
      ...style,
    }}>{children}</div>
  )
}
