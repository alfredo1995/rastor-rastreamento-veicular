# Orientacoes para gerar o token de API

> Documento de ENTREGA para a empresa cliente. Escrito em 28/09/2026 a partir
> do codigo: `modules/migration/migration.routes.ts` (autenticacao e catalogo
> de plataformas), `services/tracking/traccar-client-factory.ts`,
> `modules/client-portal/client-portal.routes.ts` e a tela
> `frontend/src/pages/Tenants.jsx` (Empresas > Editar Empresa).
>
> Sao DOIS tokens diferentes, e confundi-los trava a integracao:
>
> | | Parte 1 | Parte 2 |
> |---|---|---|
> | Qual | credencial da PLATAFORMA de rastreamento | token do PORTAL DO CLIENTE |
> | Quem gera | a empresa, no painel de rastreamento dela | o RASTOR (super admin) |
> | Para que | o RASTOR LER veiculos e posicoes | o app/site da empresa LER faturas no RASTOR |
> | Direcao | RASTOR -> plataforma | app da empresa -> RASTOR |

---

## Parte 1 - Credencial da plataforma de rastreamento (a empresa gera)

E o que permite ao RASTOR entrar na plataforma (TrackMax ou Traccar) e ler os
veiculos, os grupos e as posicoes. Sem isso a empresa fica em **modo manual**:
tudo e cadastrado a mao, e nenhuma posicao aparece no painel.

### O que precisamos receber

| Campo | Exemplo | Observacao |
|---|---|---|
| Plataforma e versao | TrackMax / Traccar v5 / Traccar v6 | se nao souber a versao, mande um print do rodape do painel |
| URL do servidor | `https://sistema.exemplo.com.br` | **sem `/api` no final** |
| Porta | `8082` | deixe em branco se o endereco ja abre no navegador sem porta |
| E-mail (login) | `admin@exemplo.com.br` | conta de **administrador ou gerente/revenda** - ver o aviso abaixo |
| Senha | - | ver "Como enviar com seguranca" |
| Token da API | so no Traccar v6 | alternativa a e-mail+senha - ver abaixo |
| Certificado | - | avise se o servidor usa certificado proprio/autoassinado |

### O aviso que mais causa problema: o PERFIL da conta

A plataforma decide o que devolver pelo dono da credencial. Uma conta comum
so enxerga os proprios dispositivos, e uma conta de revenda que nao tem
aparelho pendurado nela mesma devolve **lista vazia**. O resultado e o pior
tipo de erro: o teste diz "conectado, 0 dispositivos", e isso se le como "a
base esta vazia" em vez de "a conta nao tem permissao".

**Mande a credencial de uma conta com perfil administrador ou gerente
(manager/revenda).** E a unica que consegue listar a frota inteira.

### Traccar v6 - gerando o Token de API

No Traccar 6 da para trocar e-mail+senha por um token. Use **um ou outro**,
nao os dois.

1. Entre no painel do Traccar com a conta de administrador.
2. Abra **Configuracoes** (engrenagem) -> **Conta** (ou *Perfil do usuario*).
3. Procure o campo **Token**. Se a sua tela estiver diferente, e o campo
   chamado "Token" dentro da tela da propria conta.
4. Clique no botao de gerar (icone de atualizar/setas).
5. Defina a **validade** com folga - um ano ou mais. Token vencido derruba a
   sincronizacao em silencio: o painel simplesmente para de atualizar posicao.
6. **Salve** a tela e copie o token gerado.

O TrackMax e o Traccar v5 **nao tem** esse token: neles a autenticacao e
sempre por e-mail e senha.

### Como conferir do lado de voces antes de enviar

Um teste de 10 segundos, no terminal, com a mesma credencial que vai nos
mandar:

```bash
# e-mail e senha (TrackMax, Traccar v5 e v6)
curl -i -c cookie.txt -X POST "https://SEU-SERVIDOR:8082/api/session" \
  -d "email=admin@exemplo.com.br" -d "password=SUA-SENHA"

curl -s -b cookie.txt "https://SEU-SERVIDOR:8082/api/devices?all=true" | head -c 300

# token (somente Traccar v6)
curl -s -H "Authorization: Bearer SEU-TOKEN" \
  "https://SEU-SERVIDOR:8082/api/devices?all=true" | head -c 300
```

O que cada resposta significa:

- **lista com os veiculos** - e a credencial certa, pode enviar;
- **`[]` (lista vazia)** - autenticou, mas a conta nao tem permissao para ver
  a frota. Troque pela conta de administrador;
- **HTTP 401** - e-mail, senha ou token errados;
- **erro de conexao** - o endereco ou a porta estao errados, ou o servidor nao
  aceita conexao de fora.

### O que o RASTOR faz com a credencial

- Autentica em `POST /api/session` (ou `Authorization: Bearer` quando e token).
- **Le** `/api/devices`, `/api/groups`, `/api/positions` e afins.
- Guarda a credencial **cifrada** no banco (AES-256), e ela nunca volta para
  nenhuma tela: o campo de senha aparece vazio mesmo para quem administra.
- A plataforma continua sendo a dona do dispositivo. O RASTOR cuida do
  negocio: cliente, contrato, fatura, ordem de servico.

### Como enviar com seguranca

- **Nao** mande senha ou token em grupo de WhatsApp, e-mail encaminhado ou
  planilha compartilhada.
- Prefira: URL, porta e e-mail por um canal; a senha/token por outro
  (mensagem direta ao responsavel).
- Se preferir, crie uma conta de integracao dedicada na plataforma (perfil
  administrador/gerente) so para o RASTOR. Assim da para revogar essa conta
  sem mexer no acesso de ninguem.
- Trocou a senha ou revogou o token? Avise. A credencial antiga para de
  funcionar e a sincronizacao morre em silencio.

---

## Parte 2 - Token do Portal do Cliente (o RASTOR gera)

Esse e o caminho contrario: e o token que o **app ou site da empresa** usa para
consultar, dentro do RASTOR, as faturas do cliente final - segunda via, PIX,
boleto e historico de pagamento.

**Quem gera somos nos**, no painel: *Empresas > Editar Empresa > Portal do
Cliente (API App Rastreamento) > Gerar Token*. E so pedir.

### Regras que valem a pena saber antes de pedir

- O token tem 64 caracteres e **aparece uma unica vez**, no momento em que e
  gerado. Guardamos apenas o resumo criptografico dele, entao nao ha como
  "ver de novo": se perder, geramos outro.
- **Gerar de novo invalida o anterior.** Qualquer app que ainda use o token
  antigo para de funcionar na hora.
- O token identifica a EMPRESA. Quem diz de qual cliente e a consulta e o
  segundo cabecalho, com o CPF/CNPJ.

### Como usar

Endereco base: `https://painel.rastor.com.br/api`
(ou o dominio proprio da empresa, quando houver).

Cabecalhos obrigatorios em toda chamada:

```
X-Tenant-Token: <token de 64 caracteres>
X-Client-Doc:   <CPF ou CNPJ do cliente, com ou sem pontuacao>
```

Endpoints disponiveis:

| Metodo | Caminho | O que devolve |
|---|---|---|
| POST | `/portal/auth` | dados do cliente, da empresa e o resumo financeiro |
| GET | `/portal/invoices` | faturas (filtro `status`, `page`, `per_page`) |
| GET | `/portal/invoices/{id}` | uma fatura com linha digitavel, PIX e PDF |
| GET | `/portal/invoices/{id}/segunda-via` | segunda via da cobranca |
| GET | `/portal/payments` | historico de pagamentos |
| GET | `/portal/subscription` | assinatura/plano do cliente |

Exemplo:

```bash
curl -X POST https://painel.rastor.com.br/api/portal/auth \
  -H "X-Tenant-Token: SEU-TOKEN" \
  -H "X-Client-Doc: 123.456.789-00"

curl -X GET "https://painel.rastor.com.br/api/portal/invoices?status=pendente" \
  -H "X-Tenant-Token: SEU-TOKEN" \
  -H "X-Client-Doc: 123.456.789-00"
```

### Limites e respostas

- **Paginacao:** `per_page` vale ate 50 por pagina (padrao 15).
- **Limite de chamadas:** 60 por IP e 200 por token, a cada 5 minutos. Acima
  disso a resposta e HTTP 429 - espere os 5 minutos em vez de repetir.
- **401** - token invalido, empresa inativa, ou faltou um dos dois cabecalhos.
- **404** - nao existe cliente com aquele CPF/CNPJ **nesta empresa**. Cliente
  inadimplente ou suspenso CONTINUA respondendo, de proposito: e justamente
  quem precisa pegar a segunda via. So contrato encerrado fica de fora.
- O token abre somente as faturas dos clientes daquela empresa. Nao alcanca
  cadastro, veiculo, ordem de servico nem dado de outra empresa.

---

## Resumo do que enviar

- [ ] Plataforma e versao (TrackMax, Traccar v5 ou Traccar v6)
- [ ] URL do servidor, sem `/api` no final
- [ ] Porta (ou "abre sem porta")
- [ ] E-mail da conta **administrador/gerente** e senha - por canal separado
- [ ] Ou, no Traccar v6, o **token** com validade longa
- [ ] Aviso se o certificado do servidor for proprio/autoassinado
- [ ] Se for usar a API do Portal do Cliente, peca o token do portal

Com isso em maos, cadastramos a empresa em **modo API** e rodamos o teste de
conexao: ele responde em segundos com "Conexao estabelecida" e a quantidade de
dispositivos encontrados.
