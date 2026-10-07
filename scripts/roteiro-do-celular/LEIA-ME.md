# O roteiro do celular — o dia do técnico, percorrido de verdade

Dois programas que, juntos, produzem o artefato "O dia do técnico no celular":
dezoito passos do login à ordem fechada, **com o print de cada tela**.

- `percorrer.mjs` abre o Chrome em tamanho de celular (412 × 915), entra como
  técnico no painel de produção e **executa o fluxo**: inicia a visita, manda
  recado ao escritório, confere IMEI e ICCID, preenche as duas passagens do
  check-list, lança material, envia foto e conclui a ordem. Cada passo vira um
  PNG em `Downloads/roteiro-NN-*.png`.
- `montar-artefato.py` lê esses PNGs, embute cada um na página (base64) e
  escreve o HTML do passo a passo.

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
