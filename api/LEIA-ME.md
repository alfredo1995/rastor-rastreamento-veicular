# Este código NÃO está em produção

Backend PHP original do RASTOR. **Nada aqui roda.** O sistema em produção é o
`backend-node/`, servido em https://painel.rastor.com.br.

Verificado em 21/08/2026:

| Evidência | Resultado |
|---|---|
| `trackmax.com.br/sistemas/rastor/rastor_v1/index.php` | **HTTP 404** |
| Commits nesta pasta em toda a história do repositório | **1** (`57a2047`, a cópia inicial) |
| Referências executáveis a `api/` no Node ou no frontend | **nenhuma** |

Se você chegou aqui por uma busca e achou que encontrou o código do sistema:
não é este. Procure o mesmo assunto em `backend-node/src/`.

## Então por que continua no repositório?

Porque ele é a **especificação executável** de formatos que os dados de
produção ainda usam. Três lugares do Node citam este código como fonte da
verdade:

```
backend-node/src/core/crypto.ts:4   Compativel bit-a-bit com api/core/Crypto.php (AES-256-CBC)
backend-node/src/core/jwt.ts:6      JWT HS256 com payload identico a api/core/JWT.php
backend-node/src/modules/dashboard/dashboard.service.ts:5   paridade com DashboardController.php
```

Isso não é nostalgia. Em 21/08/2026 ainda havia **dado cifrado em produção com
o esquema definido aqui** — credencial de plataforma gravada com o prefixo
`ENC:` em `tenants`. Quem mexer em `crypto.ts` sem esta referência não tem como
conferir se continua conseguindo decifrar o que já está gravado, e a falha
apareceria como "credencial inválida" muito depois, sem ligação óbvia com a
mudança.

## Quando dá para apagar

Quando as três condições valerem ao mesmo tempo:

1. Nenhum valor com prefixo `ENC:` restar no banco nem no `.env` da VPS:

   ```sql
   SELECT COUNT(*) FROM tenants
   WHERE COALESCE(api_senha,'')  LIKE 'ENC:%'
      OR COALESCE(api_token,'')  LIKE 'ENC:%';
   ```

2. Nenhum comentário no Node citar `api/` como referência de compatibilidade
   (hoje: `crypto.ts`, `jwt.ts`, `dashboard.service.ts`).

3. O histórico ficar alcançável — ele fica: `git show 57a2047:api/core/Crypto.php`
   funciona para sempre, mesmo depois de a pasta sair.

Até lá, apagar troca uma incômoda pasta antiga por um risco silencioso de
perder acesso a dado cifrado. Não compensa.
