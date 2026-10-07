# -*- coding: utf-8 -*-
"""Monta o artefato do roteiro do celular, com os prints embutidos."""
import base64, io, os, json

DOWN = os.path.join(os.path.expanduser('~'), 'Downloads')
SAIDA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'roteiro-do-celular.html')

PASSOS = [
    ('01-login', 'Chegar', 'A entrada',
     'O técnico entra com o login dele — <code>tecnico.geral@</code>, perfil instalador. '
     'O painel é o mesmo endereço do escritório; o que muda é o que ele alcança, e isso é '
     'decidido no servidor, não na tela.'),
    ('02-agenda', 'Chegar', 'O dia dele, e só o dele',
     'Oito visitas hoje. Cada cartão traz a hora grande, a situação, o cliente, o serviço, a placa e '
     'o endereço — e três botões: <strong>Ver</strong>, a <strong>conversa</strong> (azul, com a '
     'contagem, quando há recado por ler) e <strong>Iniciar</strong>. '
     'Não há <strong>Editar</strong>: remarcar, trocar o técnico e escrever a nota são da gestão, '
     'e a API recusa os três. A ordem que ele já começou nem botão tem — diz '
     '“em andamento, conclua em Minhas Ordens”.'),
    ('03-iniciar', 'Chegar', '“Cheguei”',
     'Um toque em <strong>▶ Iniciar</strong>. A ordem vai para <em>em andamento</em> e o horário real '
     'de chegada fica gravado (<code>data_inicio</code>). Tocar de novo não reescreve essa hora: '
     'ela é a prova de quando o serviço começou.'),

    ('04-conversa-escrevendo', 'Falar com o escritório', 'O recado do campo',
     'A conversa da ordem abre no mesmo cartão. O técnico escreve do lado de quem está no cliente; '
     'o escritório responde do outro lado. Até 06/10 os dois escreviam no MESMO campo de '
     'observação — quem salvasse por último apagava o recado do outro, sem erro e sem histórico.'),
    ('05-conversa-enviada', 'Falar com o escritório', 'Entrou com autor e hora',
     'O recado aparece com o nome, o papel (<em>técnico em campo</em>) e a hora. Ninguém apaga nem '
     'reescreve recado de ninguém. O escritório vê o mesmo balão, do lado de lá, e o cartão da '
     'agenda dele passa a mostrar a contagem.'),

    ('06-minhas-ordens', 'Executar', 'Minhas Ordens',
     'A lista traz apenas as ordens atribuídas a ele. Não é um filtro da tela: o recorte é do '
     'servidor, e pedir a ordem de um colega pelo número responde 404.'),
    ('07-detalhe', 'Executar', 'A ordem aberta',
     'O endereço escrito e <strong>desenhado no mapa</strong> — para “AV. DUQUE DE CAXIAS, 455, EM '
     'FRENTE AO POSTO” o desenho vale mais que o texto. Abaixo, cliente, telefone e o veículo.'),
    ('08-conjunto', 'Executar', 'Conferir o conjunto',
     'IMEI do rastreador, ICCID do chip, modelo e operadora — <strong>montados pela gestão</strong>, '
     'conferidos por ele contra a etiqueta do aparelho. Se não baterem, não instale: avise o '
     'escritório. Ao lado, a lista do que falta para fechar a ordem, que é a regra desta empresa, '
     'não do sistema.'),
    ('09-checklist-antes-vazio', 'Executar', 'Check-list de chegada',
     'Vinte e um itens, em duas passagens. O <strong>ANTES</strong> é a vistoria de chegada: o que '
     'já estava quebrado quando ele chegou. É o que defende o instalador de levar a culpa por '
     'avaria que não causou.'),
    ('10-checklist-antes-marcado', 'Executar', '“Tudo OK” de uma vez',
     'O caso comum é um veículo sem nenhuma avaria — e obrigar vinte e um toques nesse caso '
     'ensina a responder sem olhar. O botão marca todos, e o que estiver diferente ele corrige '
     'item a item.'),
    ('11-checklist-antes-salvo', 'Executar', 'Gravado',
     'O aviso confirma a passagem gravada. Daqui em diante, o que mudar aparece na comparação '
     'com a passagem de saída.'),
    ('12-item-digitado', 'Executar', 'O material usado',
     'Chicote, fusível, sirene, hora técnica. Sem os itens, “quanto essa instalação custou” '
     'não tem resposta — a ordem só carregaria o valor cobrado.'),
    ('13-item-lancado', 'Executar', 'O custo real',
     'O item entra na lista com o total ao lado. Esta empresa exige ao menos um material lançado '
     'para fechar a ordem.'),
    ('14-foto', 'Executar', 'Onde o aparelho ficou',
     'A foto da instalação é o registro de onde o rastreador foi escondido. Ela não fica numa '
     'pasta pública: o servidor nega a pasta e a imagem passa pela API, que confere de quem é a '
     'ordem antes de entregar o arquivo.'),
    ('15-checklist-depois', 'Executar', 'Check-list de saída',
     'A segunda passagem é a única prova de que a instalação não quebrou nada. O sistema compara '
     'as duas e aponta, numa lista curta, o item que funcionava antes e não funciona depois — '
     'conferir vinte e um pares a olho é o que ninguém faz.'),

    ('16-antes-de-concluir', 'Fechar', 'As pendências zeradas',
     'Check-list dos dois lados, um material lançado, uma foto enviada e o conjunto montado. '
     'Só agora o botão de concluir fecha alguma coisa — antes disso ele responde dizendo '
     'exatamente o que falta.'),
    ('17-concluida', 'Fechar', 'Concluída pelo celular',
     'A resposta do servidor diz o que aconteceu junto: <em>“Ordem concluída e placa ativada. Sem '
     'comissão: a ordem não tem vendedor.”</em> Concluir uma instalação ATIVA a placa — é daí que '
     'nasce a cobrança e, quando há vendedor na ordem, a comissão.'),
    ('18-agenda-final', 'Fechar', 'A agenda depois',
     'A visita sai das pendências do dia e passa a dizer “concluída — não se edita”. '
     'Reabrir existe, exige motivo e é da gestão.'),
]

ATOS = {
    'Chegar': ('O técnico abre o dia e diz que chegou', '①'),
    'Falar com o escritório': ('A dúvida de campo não espera a volta', '②'),
    'Executar': ('Conferir, vistoriar, lançar e fotografar', '③'),
    'Fechar': ('A ordem só fecha com tudo cumprido', '④'),
}

def b64(arquivo):
    with open(os.path.join(DOWN, 'roteiro-%s.png' % arquivo), 'rb') as f:
        return base64.b64encode(f.read()).decode()

# ── a página ──────────────────────────────────────────────────────────
partes = []
ato_atual = None
for i, (arq, ato, titulo, texto) in enumerate(PASSOS, start=1):
    if ato != ato_atual:
        ato_atual = ato
        sub, _ = ATOS[ato]
        partes.append(
            u'<section class="ato"><h2>%s</h2><p class="ato-sub">%s</p></section>' % (ato, sub))
    partes.append(u'''
<article class="passo">
  <div class="passo-rail"><span class="passo-num">%02d</span></div>
  <div class="passo-corpo">
    <h3>%s</h3>
    <p>%s</p>
  </div>
  <figure class="tela">
    <img src="data:image/png;base64,%s" alt="%s" loading="lazy" width="412" height="915">
  </figure>
</article>''' % (i, titulo, texto, b64(arq), titulo.replace('"', '')))

html = u'''<title>O dia do técnico no celular</title>
<style>
  :root {
    color-scheme: light dark;
    --ground: #eef1f6;
    --surface: #ffffff;
    --surface-2: #f6f8fb;
    --linha: #d3dae6;
    --tinta: #141a24;
    --tinta-fraca: #5a6678;
    --azul: #0a63d6;
    --campo: #c75a12;
    --bom: #0f7a46;
    --sombra: 0 1px 2px rgba(20,26,36,.06), 0 10px 24px -14px rgba(20,26,36,.3);
    --display: "Franklin Gothic Medium", "Segoe UI Semibold", "Helvetica Neue", Arial, sans-serif;
    --corpo: Corbel, "Segoe UI", system-ui, -apple-system, sans-serif;
    --dado: Consolas, ui-monospace, "SF Mono", Menlo, monospace;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --ground: #0d1117;
      --surface: #161c26;
      --surface-2: #1c232f;
      --linha: #2b3545;
      --tinta: #e8edf5;
      --tinta-fraca: #94a1b5;
      --azul: #5aa2ff;
      --campo: #f08a3c;
      --bom: #3fc07e;
      --sombra: 0 1px 2px rgba(0,0,0,.5), 0 10px 24px -14px rgba(0,0,0,.8);
    }
  }
  :root[data-theme="dark"] {
    --ground: #0d1117;
    --surface: #161c26;
    --surface-2: #1c232f;
    --linha: #2b3545;
    --tinta: #e8edf5;
    --tinta-fraca: #94a1b5;
    --azul: #5aa2ff;
    --campo: #f08a3c;
    --bom: #3fc07e;
    --sombra: 0 1px 2px rgba(0,0,0,.5), 0 10px 24px -14px rgba(0,0,0,.8);
  }

  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--ground); color: var(--tinta);
    font-family: var(--corpo); font-size: 17px; line-height: 1.6;
    -webkit-font-smoothing: antialiased;
  }
  .folha { max-width: 1120px; margin: 0 auto; padding: 48px 24px 96px; }
  code, .dado { font-family: var(--dado); font-size: .88em; }

  /* ── cabeçalho ── */
  header.capa { display: grid; gap: 18px; padding-bottom: 32px; border-bottom: 2px solid var(--tinta); }
  .etiqueta {
    font-family: var(--dado); font-size: 12px; letter-spacing: .14em; text-transform: uppercase;
    color: var(--campo); display: flex; gap: 10px; flex-wrap: wrap; align-items: center;
  }
  .etiqueta span.ponto { width: 6px; height: 6px; border-radius: 50%%; background: var(--campo); }
  h1 {
    font-family: var(--display); font-weight: 600; letter-spacing: -.02em;
    font-size: clamp(34px, 6vw, 58px); line-height: 1.03; margin: 0; text-wrap: balance;
  }
  .linha-fina { font-size: 19px; color: var(--tinta-fraca); max-width: 62ch; margin: 0; }

  /* ── o que o roteiro prova ── */
  .provas { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); margin: 32px 0 8px; }
  .prova {
    background: var(--surface); border: 1px solid var(--linha); border-radius: 4px;
    padding: 16px 18px; box-shadow: var(--sombra);
  }
  .prova b { display: block; font-family: var(--display); font-size: 15px; letter-spacing: .01em; margin-bottom: 4px; }
  .prova span { font-size: 15px; color: var(--tinta-fraca); }

  /* ── atos ── */
  .ato { margin: 64px 0 8px; padding-top: 18px; border-top: 1px solid var(--linha); }
  .ato h2 {
    font-family: var(--display); font-weight: 600; font-size: 13px; letter-spacing: .2em;
    text-transform: uppercase; color: var(--campo); margin: 0 0 2px;
  }
  .ato-sub { margin: 0; font-size: 22px; color: var(--tinta); font-family: var(--display); letter-spacing: -.01em; }

  /* ── passos ── */
  .passo {
    display: grid; grid-template-columns: 54px 1fr 236px; gap: 22px; align-items: start;
    padding: 26px 0; border-bottom: 1px solid var(--linha);
  }
  .passo-rail { display: flex; justify-content: flex-end; }
  .passo-num {
    font-family: var(--dado); font-size: 15px; font-variant-numeric: tabular-nums;
    color: var(--surface); background: var(--tinta); border-radius: 3px;
    padding: 3px 7px; letter-spacing: .04em;
  }
  .passo-corpo h3 {
    font-family: var(--display); font-weight: 600; font-size: 23px; letter-spacing: -.01em;
    margin: -2px 0 8px; text-wrap: balance;
  }
  .passo-corpo p { margin: 0; max-width: 58ch; color: var(--tinta); }
  .passo-corpo strong { color: var(--azul); }
  .passo-corpo em { color: var(--campo); font-style: normal; font-weight: 600; }

  figure.tela { margin: 0; }
  figure.tela img {
    display: block; width: 100%%; height: auto; border-radius: 14px;
    border: 1px solid var(--linha); background: var(--surface); box-shadow: var(--sombra);
  }

  /* ── fecho ── */
  .fecho { margin-top: 64px; display: grid; gap: 28px; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }
  .bloco { background: var(--surface); border: 1px solid var(--linha); border-radius: 4px; padding: 22px 24px; box-shadow: var(--sombra); }
  .bloco h2 { font-family: var(--display); font-size: 13px; letter-spacing: .18em; text-transform: uppercase; color: var(--campo); margin: 0 0 14px; }
  table { width: 100%%; border-collapse: collapse; font-size: 15.5px; }
  th, td { text-align: left; padding: 7px 0; border-bottom: 1px solid var(--linha); }
  th { font-weight: 400; color: var(--tinta-fraca); }
  td { font-family: var(--dado); font-variant-numeric: tabular-nums; }
  td.ok { color: var(--bom); }
  .bloco ul { margin: 0; padding-left: 18px; }
  .bloco li { margin-bottom: 10px; color: var(--tinta-fraca); }
  .bloco li b { color: var(--tinta); font-weight: 600; }

  footer { margin-top: 48px; padding-top: 18px; border-top: 1px solid var(--linha); color: var(--tinta-fraca); font-size: 14.5px; }

  @media (max-width: 760px) {
    .passo { grid-template-columns: 40px 1fr; }
    .passo-rail { justify-content: flex-start; }
    figure.tela { grid-column: 1 / -1; max-width: 300px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    figure.tela img { transition: transform .2s ease; }
    figure.tela img:hover { transform: translateY(-2px); }
  }
</style>

<div class="folha">
  <header class="capa">
    <div class="etiqueta">
      <span class="ponto"></span>Percorrido em produção &nbsp;·&nbsp; 07/10/2026 &nbsp;·&nbsp; empresa 66 (base de teste)
    </div>
    <h1>O dia do técnico no celular</h1>
    <p class="linha-fina">
      Dezoito passos, do login à ordem fechada, percorridos de verdade no painel —
      cada print é a resposta que o servidor deu, e não uma tela montada para a foto.
      A ordem é a <span class="dado">OS-000335</span>, instalação na Panificadora Pão Dourado,
      atribuída a <strong>Técnico Teste Geral</strong>.
    </p>
    <div class="provas">
      <div class="prova"><b>Sem botão Editar</b><span>O técnico inicia e conclui. Remarcar, trocar o técnico e escrever a nota são da gestão — e a API recusa os três.</span></div>
      <div class="prova"><b>Só as ordens dele</b><span>O recorte é do servidor. Pedir a ordem de um colega pelo número responde 404.</span></div>
      <div class="prova"><b>Conversa com o escritório</b><span>Cada recado com autor, papel e hora. Ninguém apaga o recado de ninguém.</span></div>
      <div class="prova"><b>Conclusão com prova</b><span>Check-list de chegada e de saída, material lançado, foto e conjunto conferido.</span></div>
    </div>
  </header>

  %s

  <div class="fecho">
    <div class="bloco">
      <h2>O que ficou gravado</h2>
      <table>
        <tr><th>Situação da ordem</th><td class="ok">concluída</td></tr>
        <tr><th>Conclusão</th><td>07/10/2026 12:12</td></tr>
        <tr><th>Respostas de check-list</th><td>42 <span style="color:var(--tinta-fraca)">(21 antes + 21 depois)</span></td></tr>
        <tr><th>Materiais lançados</th><td>1</td></tr>
        <tr><th>Fotos da instalação</th><td>1</td></tr>
        <tr><th>Recados na conversa</th><td>1</td></tr>
        <tr><th>Placa</th><td class="ok">ativada na conclusão</td></tr>
      </table>
    </div>
    <div class="bloco">
      <h2>O que este roteiro não exercitou</h2>
      <ul>
        <li><b>Assinatura do cliente.</b> Esta empresa não a exige para fechar a ordem — é parâmetro dela, não do sistema. Com a exigência ligada, ela entra na mesma lista de pendências do passo 16.</li>
        <li><b>Teste de transmissão.</b> “O rastreador está falando?” precisa de plataforma de rastreamento ligada à empresa; a 66 está em modo manual e a resposta seria “não deu para medir” — que é âmbar, e não vermelho, de propósito.</li>
        <li><b>Montar o conjunto.</b> Quem monta rastreador, chip e placa é a <b>gestão</b>; o técnico <b>confere</b> IMEI e ICCID contra a etiqueta. As três montagens deste roteiro foram feitas pelo painel do escritório, antes da visita.</li>
      </ul>
    </div>
  </div>

  <footer>
    Nenhum cliente real aparece aqui: a empresa 66 é a base de teste, e os quatro clientes deste
    roteiro foram criados para ela. Os prints saem do navegador em 412&nbsp;×&nbsp;915 — a tela de
    quem está em campo.
  </footer>
</div>
''' % u'\n'.join(partes)

with io.open(SAIDA, 'w', encoding='utf-8', newline='') as f:
    f.write(html)
print('escrito:', SAIDA, os.path.getsize(SAIDA) // 1024, 'KB')
