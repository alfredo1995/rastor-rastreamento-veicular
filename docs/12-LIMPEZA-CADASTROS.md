# Limpar cadastros simulados

Como separar cadastro de teste de cadastro real e remover o de teste, sem
levar junto o que não devia.

A ferramenta é `backend-node/tools/limpar-cadastros.mjs`. **Sem `--confirmar`
ela não apaga nada** — o padrão de uma operação sem volta precisa ser o
inofensivo.

---

## 0. Backup — antes de qualquer coisa em produção

Não havia rotina de backup deste banco. O script novo:

```bash
/opt/rastor/scripts/backup-banco.sh
```

Ele conclui verificando que o arquivo não está vazio nem corrompido —
`mysqldump` pode falhar *depois* de já ter escrito bytes, e um dump truncado
passa por backup válido até o dia em que você precisa dele.

Deixe rodando sozinho, independentemente desta limpeza:

```
0 3 * * * /opt/rastor/scripts/backup-banco.sh >> /var/log/rastor-backup.log 2>&1
```

---

## 1. Distinguir: quais cadastros são simulados?

```bash
docker compose exec api node tools/limpar-cadastros.mjs --tenant <id> --auditar
```

Não apaga nada. Classifica os clientes por sinal, do mais confiável ao mais
fraco:

| Sinal | Confiança |
|---|---|
| `tipo_cadastro = 'ficticio'` | **alta** — é o próprio sistema dizendo |
| documento com dígito repetido (`111.111.111-11`) | alta |
| documento de exemplo (`123.456.789-00`) | alta |
| nome contendo TESTE, DEMO, EXEMPLO, XXX | média |
| e-mail descartável (example.com, mailinator) | média |

O primeiro sinal existe porque a tela de cliente tem a opção **"Cadastro
Fictício"**. Quem cadastrou marcando essa opção já deixou o registro
identificado.

**Se a auditoria não achar nada** e ainda assim houver dados de teste, eles não
são separáveis por regra automática — vão precisar de seleção manual por id.
Isso acontece quando o cadastro falso foi feito com nome e CPF realistas.

---

## 2. Excluir os fictícios

```bash
# em seco primeiro — mostra o que sairia
docker compose exec api node tools/limpar-cadastros.mjs --tenant <id> --ficticios

# executa
docker compose exec api node tools/limpar-cadastros.mjs --tenant <id> --ficticios --confirmar
```

Remove os clientes marcados como fictício **e tudo que pendura neles** —
veículos, faturas, ordens de serviço, contatos, histórico. A cascata é
calculada percorrendo as chaves estrangeiras reais do banco, não uma lista
escrita à mão.

Tudo acontece numa transação: se uma tabela falhar, **nenhuma linha some**. Um
banco pela metade é pior que um banco intocado.

### O que preserva sempre

`tenants`, `users`, `tenant_settings`, `rate_limits` — sem eles ninguém entra
no sistema.

E o catálogo (planos, operadoras, APNs, modelos de rastreador, tecnologias,
fornecedores): é configuração, não cadastro. Sai só com `--incluir-catalogo`.

---

## 3. Zerar uma empresa inteira

Para o banco local, onde a empresa toda é demonstração:

```bash
node tools/limpar-cadastros.mjs --tenant 1 --tudo --confirmar
```

Para remover também a empresa e seus usuários (empresa de teste que sobrou):

```bash
node tools/limpar-cadastros.mjs --tenant 2 --tudo --remover-empresa --confirmar
```

> **No banco local, restaure o seed depois.** A suíte de testes depende dos
> dados de demonstração: sem eles, 3 arquivos falham e 26 testes são pulados —
> inclusive um de segurança, que precisa dos dados do tenant A existirem para
> provar que o tenant B não os enxerga. Os dados de demonstração locais não são
> lixo, são infraestrutura de teste.
>
> ```bash
> node prisma/seed-demo.mjs
> ```

---

## O que já foi verificado

- A cascata foi exercitada com um cliente fictício real: apagou o cliente, seu
  veículo e sua fatura — e **só** eles, deixando os outros 69 clientes, 143
  veículos e 384 faturas intactos.
- A ordem de exclusão sai de `information_schema`. O schema Prisma **não**
  serve para isso: declara 2 relações, enquanto o banco tem 96 chaves
  estrangeiras. Uma primeira versão desta ferramenta usava o schema e produzia
  ordem errada — apagaria `clients` antes de `vehicles`.
- Limpeza total e restauração do seed testadas no banco local: 331/331 antes,
  331/331 depois.

## O que não foi verificado

- **Nunca rodou em produção.** Rode `--auditar` primeiro, confira a lista com
  quem cadastrou, e só então `--ficticios`.
- A ferramenta não distingue cadastro falso feito com dados realistas. Nesse
  caso a decisão é humana.
