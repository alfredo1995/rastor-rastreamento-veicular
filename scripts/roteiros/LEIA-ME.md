# Os roteiros — o mesmo dia, pelos dois lados, percorrido de verdade

Nove programas que, juntos, produzem oito artefatos — o mesmo dia de
trabalho visto do celular do técnico, da mesa do escritório, do funil de quem
vende e das contas de quem recebe e paga, **com o print de cada tela** — e um
oitavo que, em vez de um lado do dia, percorre o **ciclo inteiro de um
negócio**, do primeiro telefonema até o dinheiro em caixa.

- `percorrer-celular.mjs` abre o Chrome em tamanho de celular (412 × 915),
  entra como técnico e **executa o fluxo**: inicia a visita, manda recado ao
  escritório, confere IMEI e ICCID, preenche as duas passagens do check-list,
  lança material, envia foto e conclui a ordem. Dezoito prints em
  `Downloads/roteiro-NN-*.png`.
- `percorrer-escritorio.mjs` faz o par em tela de computador (1366 × 940),
  com a conta de administração: cria a ordem, marca dia, hora e técnico, monta
  o conjunto, responde o campo, encerra a conversa e confere o registro.
  Dezesseis prints em `Downloads/admin-NN-*.png`.
- `percorrer-vendas.mjs` faz o terceiro lado, com a conta de vendedor: cria um
  lead, move de estágio, converte em cliente e passa por Comissões e
  Indicações — terminando na tela que o servidor **recusa** para ele. Treze
  prints em `Downloads/vendas-NN-*.png`.
- `percorrer-financeiro.mjs` fecha o circulo com a conta do financeiro: da
  baixa numa fatura, mostra a regua PARADA, lanca uma despesa, olha os
  fechamentos e o caixa do mes — e termina na tela que o servidor recusa. Doze
  prints em `Downloads/financeiro-NN-*.png`. **Ele nao liga a regua, nao emite
  cobranca no gateway e nao paga fechamento**: os tres mexem com dinheiro de
  verdade e estao desligados por decisao do dono.
- `percorrer-importacao.mjs` é o único que começa **antes do primeiro lead
  existir**: com a conta de vendedor, sobe uma planilha de contatos pelo funil,
  confere o que o sistema entendeu de cada coluna, importa e lê o resultado —
  e termina subindo **a mesma planilha de novo**, para mostrar que nada
  duplica. Precisa de `PLANILHA=caminho/do/arquivo.csv`. Oito prints em
  `Downloads/importacao-NN-*.png`. A planilha de ensaio tem oito linhas de
  propósito: as boas entram, uma vem sem nome, uma repete outra da própria
  planilha, uma já está no funil com **outro nome** e o mesmo telefone, e uma
  traz um estágio que não existe. Roteiro de importação que só mostra o caminho
  feliz não ensina a ler o resultado — e o resultado é o que se olha.
- `percorrer-funil-e-agenda.mjs` junta os três pedaços que a pergunta de quem
  opera junta: **cadastro de lead, funil e agendamento**. Com a conta de
  administração, cria o lead (com o retorno marcado na Próxima Ação), move de
  estágio, mostra que perder exige motivo, converte em cliente, cadastra a
  placa, abre a ordem com dia, hora e técnico, e **remarca a visita pela
  agenda** — medindo, a cada Salvar, o que o servidor devolveu. Vinte e seis
  prints em `Downloads/funil-NN-*.png`. Ele é **repetível**: escolhe uma placa
  e um CNPJ ainda livres a cada rodada, porque apagar veículo e ordem é baixa
  lógica e a linha antiga continua ocupando o índice único.
- `percorrer-ciclo-completo.mjs` é o único que não mostra um LADO do dia: ele
  percorre o **ciclo inteiro**, com um negócio só, do telefonema à fatura paga
  — lead no funil, conversão em cliente, placa com plano, contrato gerado e
  **assinado no celular do cliente** (sem login, pelo link), ordem com dia,
  hora, técnico e vendedor, montagem pela gestão, o técnico concluindo **no
  telefone**, e então a ativação, a comissão, a fatura e o caixa. Cinquenta e
  seis prints em `Downloads/ciclo-NN-*.png`, mais o `ciclo-indice.json`.
  **Troca a largura da janela no meio do percurso**, duas vezes, porque duas
  das etapas acontecem em telefone e não em computador — e é do índice que
  `montar-ciclo.py` tira a largura de cada print. É repetível: escolhe placa e
  CNPJ livres a cada rodada e apaga o que a anterior deixou. Consome **um
  rastreador e um chip** do estoque livre por rodada.
- `percorrer-afiliados.mjs` percorre o **programa de indicação**, que tem DOIS
  caminhos com nomes parecidos e tabelas diferentes: o **cliente** que indica
  pelo link próprio (`clients.referral_code` → página pública → `referrals`) e
  o **parceiro** cadastrado em `indicadores` (sem link; o lead aponta para ele,
  e a recompensa congela quando o lead vira ganho). Vinte e três prints em
  `Downloads/afiliado-NN-*.png`. Ele vai até o fim: **marca o fechamento do
  parceiro como pago** — a recompensa do indicador tem uma porta só, ao
  contrário da comissão do vendedor. E prova o congelamento: sobe o combinado
  de R$ 80 para R$ 120 e reapura o mês para mostrar que o apurado não mexe.
  Três achados medidos: não há tela para pegar o link de um cliente que ainda
  não foi indicado, converter o lead **não** converte a indicação (só o botão
  Creditar faz isso), e `referrals.indicado_client_id` nunca é preenchido.
- `gerar-foto-de-ensaio.py` desenha a foto que o técnico envia na ordem. Ela se
  identifica como desenho, de propósito: a empresa exige uma foto para
  concluir, um PNG de 1 pixel passaria pela regra sem mostrar nada, e foto de
  verdade poria veículo de alguém num roteiro de teste.
- `montar-artefato.py <roteiro.json> <saida.html>` lê esses PNGs, embute cada
  um na página (base64) e escreve o passo a passo. **O desenho mora no
  programa, e o texto no JSON**: os dois lados do mesmo dia precisam parecer o
  mesmo documento, senão o leitor acha que são dois sistemas.

`montar-ciclo.py` é o irmão de `montar-artefato.py` para o ciclo completo e
para o de afiliados (`--prefixo=afiliado-`), com
o **mesmo desenho** e três acréscimos: duas larguras na mesma página, um bloco
de **preparo** (em que empresa, com quais logins, com que estoque — sem isso
quem vai repetir trava no meio) e um bloco de **onde se tropeça** no pé. Ele
recusa montar se texto e percurso discordarem: passo sem print, ou print sem
passo, sairia como uma página a menos sem ninguém notar. `--embutir` põe as
imagens dentro do HTML, e `--de=<pasta>` lê os PNGs de outro lugar (é assim que
a versão publicada usa os prints reduzidos a 256 cores — 2,4 MB no lugar de
6,1, sem perder uma letra).

`roteiro-celular.json`, `roteiro-escritorio.json`, `roteiro-vendas.json`,
`roteiro-financeiro.json` e `roteiro-funil-e-agenda.json` são esses textos — o título,
a abertura, os atos, o texto de cada passo e os dois blocos do fim (o que ficou
gravado, e o que o roteiro NÃO exercitou).

## Por que percorrer em vez de montar a tela

Porque o que se quer provar não é o desenho: é que **o fluxo fecha**. Um
roteiro escrito à mão mostra a tela que alguém imaginou; este mostra a resposta
que o servidor deu — inclusive quando ela é "faltam quatro coisas para
concluir". Quatro defeitos da própria semana só apareceram assim.

## ELE CONCLUI UMA ORDEM DE VERDADE

Não é leitura: o programa **fecha a ordem** que receber. Rode só contra a
empresa de teste (66), com um login de teste, e nunca apontando para cliente
real — a regra do dono desde 08/09/2026.

A ordem alvo precisa, antes de começar:

- estar **aberta** (não concluída nem cancelada) e atribuída ao técnico do
  login;
- ter o **conjunto montado** (rastreador + chip + placa). Quem monta é a
  GESTÃO, pelo painel do escritório — o técnico confere. Sem montagem, a ordem
  de instalação não fecha, e o roteiro para no passo 16, que é o
  comportamento certo;
- caber nos parâmetros da empresa (`tenant_parametros`, grupo
  `ordens_servico`): esta empresa exige check-list antes e depois, uma foto e
  um material lançado. Com outra exigência ligada — assinatura do cliente, por
  exemplo — acrescente o passo aqui, senão o roteiro para no fim.

## Uso

```bash
# 1. os prints (precisa do Chrome instalado no caminho padrao do Windows)
SENHA='...' FOTO="$PWD/foto-instalacao.png" ORDEM=OS-000335 \
  node scripts/roteiro-do-celular/percorrer.mjs

# 2. a pagina, com os prints embutidos
python scripts/roteiro-do-celular/montar-artefato.py
```

`FOTO` é qualquer PNG — ele é enviado como a foto da instalação.

O tema é fixado em **claro** por `Emulation.setEmulatedMedia`: o painel segue o
sistema operacional, e a máquina que gravou está no escuro. Print no tema
errado é print de outra tela.
