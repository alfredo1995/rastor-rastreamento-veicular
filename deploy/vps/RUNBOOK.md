# RUNBOOK — instalar, atualizar, migrar, salvar, restaurar e voltar atrás

Procedimentos operacionais do RASTOR. Tudo aqui é reproduzível a partir do
código-fonte oficial: não há passo manual que não esteja escrito.

> **Reescrito em 21/08/2026.** A versão anterior descrevia uma instalação
> inteiramente MariaDB, com seeds em `docker/mariadb/seeds/`. A produção passou
> a rodar em **PostgreSQL em 19/08/2026** e o documento não acompanhou — quem o
> seguisse subiria um sistema diferente do real e só descobriria ao comparar.
> Nenhum passo aplicava os deltas de `prisma/sql/`, e por isso a instalação
> nova nunca reproduzia a produção.

---

## O que compõe uma instalação

| Peça | Onde vive | Como chega ao servidor |
|---|---|---|
| Código | repositório | `git archive` ou `git clone` |
| Imagem da API | `backend-node/Dockerfile` | `docker compose build` |
| Painel (build) | `public/`, **versionado** | vai junto com o código |
| Estrutura do banco | `prisma/schema*.prisma` | `prisma db push` |
| O que o schema não expressa | `prisma/sql/` | `prisma/migrar.mjs` |
| Dados mínimos | `prisma/seed-base.mjs` | `deploy.sh` |
| Configuração | `.env` na raiz | `gen-secrets.sh` + edição |
| SSL / domínio | nginx **do host** | `nginx-painel.modelo.conf` |

**Não há nada fora desta lista.** Cron do host, arquivo solto no `/opt`,
comando digitado uma vez: se aparecer, é defeito — o agendador vive dentro da
API justamente para não depender do crontab (ver `docs/ORIENTACAO.md` §8).

---

## 1. Instalar num servidor novo

Pré-requisitos: Ubuntu 22.04 ou 24.04, acesso root, DNS do domínio já
apontando para o IP (o certificado depende disso).

```bash
# 1. Provisionar (Docker, nginx do host, certbot, firewall, /opt/rastor)
bash deploy/vps/bootstrap.sh

# 2. Levar o código
git clone <repo> /opt/rastor        # ou: git archive HEAD | ssh host "tar -x -C /opt/rastor"
cd /opt/rastor

# 3. Segredos frescos — o domínio desta instalação é ARGUMENTO, não opcional
./deploy/vps/gen-secrets.sh https://painel.suaempresa.com.br
```

O `.env` sai pronto para subir: `APP_URL`, `CORS_ALLOWED_ORIGINS`,
`DB_PROVIDER=postgres`, `TZ`, as senhas dos dois bancos, `APP_KEY`,
`JWT_SECRET`, `VIGIA_TOKEN` e `DB_UPDATE_TOKEN` — todos frescos.

> **O domínio não tem padrão, e isso é a correção de 31/08/2026.** O gerador
> antigo escrevia `CORS_ALLOWED_ORIGINS=https://painel.rastor.com.br` — o
> domínio da primeira empresa — e omitia `APP_URL` e `DB_PROVIDER`. A omissão
> de `APP_URL` o deploy denuncia; a de `DB_PROVIDER` fazia a instalação nova
> subir em **MariaDB**, e o CORS errado não produz sintoma nenhum, porque o
> painel é servido na mesma origem.

Falta preencher **a mão**, e as duas falham em silêncio — o molde comentado de
todas as 63 variáveis está em `.env.docker.example`:

```ini
SMTP_HOST=… SMTP_PORT=… SMTP_USER=… SMTP_PASS=… SMTP_FROM=…   # sem isto, nenhum e-mail sai
TELEGRAM_BOT_TOKEN=…  TELEGRAM_CHAT_ID=…                      # sem isto, o vigia não avisa ninguém
```

> **`APP_KEY` perdido = credenciais de integração irrecuperáveis.** Elas ficam
> cifradas no banco com essa chave. Guarde uma cópia no cofre antes de seguir.

> **`APP_URL` não tem valor padrão, de propósito.** Até 21/08/2026 o domínio
> estava escrito dentro do código, em três lugares que montam link para o
> cliente final. Uma segunda instalação mandaria o cliente para o painel da
> primeira, com o link abrindo normalmente.

```bash
# 4. Subir tudo: containers, schema, deltas e seed
./deploy/vps/deploy.sh
# O seed vai recusar (NODE_ENV=production). E esperado — veja logo abaixo.

# 5. SSL e domínio (nginx do HOST, não o do container)
D=painel.suaempresa.com.br
sed "s/SEU_DOMINIO/$D/g" deploy/vps/nginx-painel.modelo.conf > /etc/nginx/sites-available/$D
ln -sf /etc/nginx/sites-available/$D /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
certbot --nginx -d $D

# 6. Conferir
curl -s https://$D/api/health
```

### O primeiro login de um servidor novo

`seed-base.mjs` **se recusa a rodar com `NODE_ENV=production`** — as senhas
padrão dele estão escritas no repositório, e plantá-las num servidor público é
entregar o sistema a quem leu o README. Por isso o `deploy.sh` avisa em vez de
falhar quando ele recusa: numa **atualização** não há nada para semear.

Num servidor **novo** o primeiro login vem daqui, com senha forte de fora:

```bash
docker exec -e SEED_SUPER_SENHA='<senha forte>' -e SEED_ADMIN_SENHA='<senha forte>' \
  rastor-api node prisma/seed-base.mjs --producao
```

Mínimo de 12 caracteres, e `Super@2025` / `Admin@2025` são recusadas
explicitamente.

### Conferir que a instalação reproduz a produção

```bash
# no servidor novo e no atual, compare estrutura:
docker compose exec -T postgres psql -U rastor -d rastor -At -c \
  "SELECT table_name||'.'||column_name FROM information_schema.columns
    WHERE table_schema='public' ORDER BY 1;" | sha256sum
```

As duas somas devem bater. Foi assim que a auditoria de 21/08 provou a
reprodutibilidade: 905 colunas idênticas, diferença só na tabela de controle
`schema_migrations`.

---

## 2. Atualizar uma instalação existente

```bash
cd /opt/rastor
git archive HEAD | ssh <host> "tar -x -C /opt/rastor"   # do seu computador
./deploy/vps/deploy.sh                                   # no servidor
```

`deploy.sh` faz, nesta ordem: build da imagem → espera os containers →
`prisma db push` → **`prisma/migrar.mjs`** → `seed-base.mjs`.

A ordem não é arbitrária. `db push` reconcilia o banco com o schema e **desfaz
o que não conhece** — índice sobre expressão, coluna gerada. O migrador roda
depois porque `prisma/sql/repetiveis/` existe para reconstruir exatamente isso.

> **`tar -x` não apaga nada.** Arquivo removido num commit continua no
> servidor. Se um arquivo saiu do repositório, apague-o à mão lá.

### Antes de atualizar

```bash
./scripts/backup-banco.sh            # dump datado em /opt/rastor/backups
git -C /opt/rastor rev-parse HEAD    # anote: é para onde o rollback volta
```

---

## 3. Mudança de banco: como acrescentar uma

Todo ajuste de estrutura entra em **dois** lugares — é regra, não convenção
(`docs/ORIENTACAO.md` §2.4):

1. **os dois schemas Prisma** (`schema.prisma` e `schema.postgres.prisma`), para
   que o `db push` de uma instalação nova já traga a mudança;
2. **um arquivo em `prisma/sql/`**, para os bancos que já existem.

O arquivo precisa da primeira linha declarando a que banco serve:

```sql
-- dialeto: postgres
```

Sem ela o migrador recusa o arquivo, e há teste que reprova o commit
(`src/config/portabilidade.test.ts`). O motivo: em 21/08 descobriu-se que 13
dos 19 deltas eram MySQL puro e quebravam no PostgreSQL, e nada dizia qual era
qual.

**`prisma/sql/repetiveis/`** é para o que o `db push` desfaz — só entra aí o
que não é expressável no schema Prisma, e precisa ser idempotente.

```bash
docker exec rastor-api node prisma/migrar.mjs --lista   # o que está pendente
docker exec rastor-api node prisma/migrar.mjs           # aplica
```

O registro fica em `schema_migrations`. Delta já aplicado **não se reescreve**:
o migrador avisa quando o arquivo mudou depois de aplicado, porque isso
significa dois bancos com o mesmo registro e estruturas diferentes.

---

## 4. Backup

Já automatizado — `scripts/backup-banco.sh` segue o `DB_PROVIDER` ativo e salva
os dois bancos enquanto o MariaDB seguir de pé.

```bash
./scripts/backup-banco.sh                # /opt/rastor/backups, comprimido e datado
./scripts/backup-banco.sh /outro/destino
```

No crontab do host (é o único cron legítimo, porque salvar o banco não pode
depender da API estar viva):

```cron
0 3 * * * /opt/rastor/scripts/backup-banco.sh >> /var/log/rastor-backup.log 2>&1
```

Retenção padrão: 14 dias (`MANTER_DIAS`).

**O que o backup do banco NÃO cobre:**

| Item | Onde está | Como salvar |
|---|---|---|
| `.env` (inclui `APP_KEY`) | `/opt/rastor/.env` | cofre, à mão. **Sem ele o dump é inútil** para credenciais cifradas |
| Uploads (logos, anexos) | volume `rastor_uploads` | `docker run --rm -v rastor_uploads:/d -v $PWD:/b alpine tar czf /b/uploads.tgz -C /d .` |
| Certificado SSL | `/etc/letsencrypt` | o certbot reemite; não é crítico |

### Provar que o backup restaura

```bash
./scripts/testar-restauracao.sh    # restaura numa base descartável e confere
```

Semanal, no crontab. Backup que nunca foi restaurado é esperança, não garantia:
dump truncado, senha errada, extensão faltando — nada disso aparece na hora de
gravar, só no dia em que se precisa.

---

## 5. Restaurar

```bash
cd /opt/rastor
docker compose stop api                       # ninguém escrevendo durante a restauração

# PostgreSQL
zcat backups/rastor-pg-AAAAMMDD-HHMM.sql.gz \
  | docker compose exec -T postgres psql -U rastor -d rastor

# MariaDB (se DB_PROVIDER=mysql)
set -a; . ./.env; set +a
zcat backups/rastor-db-AAAAMMDD-HHMM.sql.gz \
  | docker exec -i rastor-db mariadb -u root -p"$DB_ROOT_PASSWORD" "$DB_DATABASE"

docker exec rastor-api node prisma/migrar.mjs   # repõe o que o dump não trouxe
docker compose start api
curl -s https://SEU_DOMINIO/api/health
```

O `.env` restaurado precisa ter o **mesmo `APP_KEY`** de quando o dump foi
feito. Com outra chave, o sistema sobe, o login funciona, e toda credencial de
integração no banco vira lixo ilegível — a sincronização para de funcionar sem
mensagem que explique.

---

## 6. Voltar atrás (rollback)

O código é a parte fácil; o banco é a que exige cuidado.

### Só código (o caso comum)

```bash
cd /opt/rastor
git -C . checkout <commit-anterior> -- .    # ou reenvie o archive do commit bom
./deploy/vps/deploy.sh
```

Seguro quando a atualização **não mexeu no banco**. Os deltas são aditivos:
uma coluna a mais não atrapalha o código antigo.

### Código e banco

Deltas não têm desfazer automático, de propósito — `DROP COLUMN` gerado sozinho
é como se perde dado. Para voltar de verdade:

```bash
docker compose stop api
zcat backups/<dump-de-antes-da-atualizacao>.sql.gz | docker compose exec -T postgres psql -U rastor -d rastor
git -C /opt/rastor checkout <commit-anterior> -- .
./deploy/vps/deploy.sh
```

Depois **apague do `schema_migrations`** os deltas que o dump não contém, senão
o migrador os considera aplicados e nunca mais os roda:

```sql
DELETE FROM schema_migrations WHERE nome >= '2026-08-21-';
```

### Trocar de banco (PostgreSQL ↔ MariaDB)

Enquanto o MariaDB seguir populado, o corte se desfaz **sem deploy**:

```bash
sed -i 's/^DB_PROVIDER=.*/DB_PROVIDER=mysql/' .env
docker compose up -d --force-recreate api
```

O MariaDB não recebe escrita desde 19/08/2026: voltar para ele significa
perder tudo que entrou depois dessa data. Serve para emergência, não para
operação.

---

## 7. Verificações que provam que está no ar

```bash
curl -s https://SEU_DOMINIO/api/health                     # {"success":true,...,"db":{"ok":true}}
docker compose ps                                          # 4 containers, api healthy
docker exec rastor-api node prisma/migrar.mjs --lista      # 0 pendentes
docker compose logs api --tail 40                          # sem erro repetido
```

E o que nenhum comando local prova: **o vigia externo**
(`alfredo1995/rastor-vigia-externo`, GitHub Actions, a cada 30 min). Ele existe
porque os dois vigias deste repositório rodam DENTRO da VPS — se ela cair, caem
junto, e o silêncio parece saúde.

---

## 8. Endurecer o SSH — **APLICADO em 08/09/2026**

> **Estado atual, medido com `sshd -T`** (a configuração *efetiva*, e não o arquivo):
>
> ```
> permitrootlogin        without-password
> passwordauthentication no
> authenticationmethods  publickey
> ```
>
> Antes eram `yes` / `yes` / `any`, com **13.452 tentativas de força bruta** contadas
> pelo fail2ban. A senha do root deixou de abrir o SSH.

**Falta uma coisa, e ela é do dono:** a senha do root circulou em texto puro
(`memory/vps_acesso.md`, 24/08/2026) e **continua valendo no console VNC do
provedor**, que é a porta de resgate. Trocá-la fecha o assunto:

```bash
ssh rastor-tec 'passwd root'
```

O arquivo aplicado é **`deploy/vps/sshd-endurecimento.conf`**, instalado como
`/etc/ssh/sshd_config.d/00-rastor-endurecimento.conf`.

### Como foi aplicado com segurança, e por que assim

Cada comando do deploy abre e fecha a própria sessão SSH — **não há uma sessão
aberta para desfazer à mão** se a chave parar de entrar. A saída foi uma rede de
segurança temporária: um processo que desfaria o endurecimento sozinho depois de
10 minutos, cancelado só depois de o teste passar.

```bash
# 1. Arma a rede ANTES de mexer em qualquer coisa
ssh rastor-tec 'cat > /root/desfazer-ssh.sh <<"EOF"
#!/bin/bash
sleep 600
if [[ -f /etc/ssh/sshd_config.d/00-rastor-endurecimento.conf ]]; then
  rm -f /etc/ssh/sshd_config.d/00-rastor-endurecimento.conf
  systemctl reload ssh
fi
EOF
chmod +x /root/desfazer-ssh.sh
setsid nohup /root/desfazer-ssh.sh >/dev/null 2>&1 < /dev/null &'

# 2. Instala e recarrega
ssh rastor-tec 'install -m 644 -o root -g root     /opt/rastor/deploy/vps/sshd-endurecimento.conf     /etc/ssh/sshd_config.d/00-rastor-endurecimento.conf
  sshd -t && systemctl reload ssh'

# 3. PROVA que a chave entra, numa sessão nova
ssh -o ControlMaster=no -o ControlPath=none rastor-tec 'echo entrei'

# 4. PROVA que a senha não entra (esperado: "Permission denied (publickey)")
ssh -o PubkeyAuthentication=no -o PreferredAuthentications=password     -o NumberOfPasswordPrompts=0 root@SEU_IP 'echo nao deveria'

# 5. Só então cancela a rede — e repare no `[d]` do padrão
ssh rastor-tec 'pkill -f "[d]esfazer-ssh.sh"; rm -f /root/desfazer-ssh.sh'
```

**O `[d]` do passo 5 não é firula.** Sem ele o padrão do `pkill` casa com a
*própria* linha de comando da sessão que o executa, e ela se mata — devolvendo
`exit 255`. Aconteceu aqui em 08/09: o cancelamento funcionou, a sessão caiu
junto, e foi preciso reconectar para conferir o estado.

### Antes de tudo: por que editar `sshd_config` **não** resolve

`/etc/ssh/sshd_config` faz `Include /etc/ssh/sshd_config.d/*.conf` na linha 12,
e **no sshd a PRIMEIRA ocorrência de uma opção vence** (ao contrário de quase
toda configuração de Unix, onde ganha a última). Os drop-ins de hoje se
contradizem:

| arquivo | diz | efeito |
|---|---|---|
| `50-cloud-init.conf` | `PasswordAuthentication yes` | **vence** (ordena antes) |
| `60-cloudimg-settings.conf` | `PasswordAuthentication no` | ignorado |

A imagem do Ubuntu já vinha endurecida; o cloud-init reabriu. Quem escrever
`PasswordAuthentication no` no arquivo principal reinicia o serviço, vai embora
achando que resolveu, e **nada muda** — `sshd -T` continua dizendo `yes`. Por
isso o arquivo se chama `00-` : ordena antes de todos, e sobrevive ao
cloud-init reescrever o `50-`.

### Os passos, nesta ordem

```bash
# 1. Levar o arquivo (NÃO instalar ainda)
scp deploy/vps/sshd-endurecimento.conf rastor-tec:/tmp/00-rastor-endurecimento.conf

# 2. Ensaiar numa árvore isolada — /etc/ssh continua intacto.
#    Isto já foi feito em 08/09/2026 e o resultado está no fim desta seção.
ssh rastor-tec '
  rm -rf /tmp/ensaio-ssh && mkdir -p /tmp/ensaio-ssh/sshd_config.d
  cp /etc/ssh/sshd_config.d/*.conf /tmp/ensaio-ssh/sshd_config.d/
  cp /tmp/00-rastor-endurecimento.conf /tmp/ensaio-ssh/sshd_config.d/
  sed "s|^Include /etc/ssh/sshd_config.d/\*.conf|Include /tmp/ensaio-ssh/sshd_config.d/*.conf|" \
      /etc/ssh/sshd_config > /tmp/ensaio-ssh/sshd_config
  sshd -t -f /tmp/ensaio-ssh/sshd_config && echo "sintaxe OK"
  sshd -T -f /tmp/ensaio-ssh/sshd_config | grep -E "^permitrootlogin|^passwordauth|^authenticationmethods"
'

# 3. TROCAR A SENHA DO ROOT — antes de instalar, não depois.
#    Ela deixa de abrir o SSH, mas continua valendo no console VNC do provedor,
#    que é a única porta que sobra se algo der errado no passo 5.
ssh rastor-tec 'passwd root'

# 4. Instalar
scp deploy/vps/sshd-endurecimento.conf rastor-tec:/tmp/00-rastor-endurecimento.conf
ssh rastor-tec 'install -m 644 -o root -g root \
    /tmp/00-rastor-endurecimento.conf /etc/ssh/sshd_config.d/00-rastor-endurecimento.conf
  sshd -t && echo "config valida"'

# 5. Recarregar — e NÃO FECHAR ESTA SESSÃO.
ssh rastor-tec 'systemctl reload ssh && sshd -T | grep -E "^permitrootlogin|^passwordauth"'

# 6. Numa sessão NOVA, com a atual ainda aberta, provar que a chave entra:
ssh rastor-tec 'echo "entrei por chave"'

# 7. Provar que a senha NÃO entra mais (deve responder "Permission denied (publickey)"):
ssh -o PreferredAuthentications=password -o PubkeyAuthentication=no root@169.58.49.81
```

**Se o passo 6 falhar**, não feche a sessão do passo 5. Desfaça com
`rm /etc/ssh/sshd_config.d/00-rastor-endurecimento.conf && systemctl reload ssh`.

### O que o ensaio de 08/09/2026 devolveu

```
sintaxe OK
permitrootlogin           without-password   (era: yes)
passwordauthentication    no                 (era: yes)
kbdinteractiveauthentication no
authenticationmethods     publickey          (era: any)
```

`prohibit-password` e não `no`: **todo o acesso operacional desta VPS é root por
chave** — `rastor-tec`, `claude-deploy@trackmax` e `s5willianmax@gmail.com` são
as três autorizadas, e não há usuário não-root com sudo para assumir o lugar.
`PermitRootLogin no` quebraria deploy e backup no mesmo minuto. Conferido antes
de escrever: **nenhum dos três depende de senha.**

> **A VPS é compartilhada** (`tec.trackmax.com.br`, `portal-tags.trackmax.com.br`).
> O passo 4 fecha o login por senha para **todo mundo**, e não só para o RASTOR.
> Os dois terceiros com chave autorizada continuam entrando; quem entrasse por
> senha, não. Avise antes.

---

## 9. Migrar para outro servidor (cutover com DNS)

Mudar a produção de máquina — o caso concreto: **sair da Contabo/França
(169.58.49.81) para um servidor no Brasil**, pela latência (medida em 09/09:
~850 ms por requisição do Brasil, contra 6–48 ms de dentro) e pela
transferência internacional de dado pessoal.

Os dados são pequenos (banco ~19 MB, uploads ~108 KB): mover é trivial. O que
exige cuidado é o `APP_KEY`, o DNS e o certificado. **O servidor antigo fica
intacto até o novo ser aprovado — ele é o rollback.**

> **A armadilha central: NÃO rode `gen-secrets.sh` no servidor novo.** Ele gera
> um `APP_KEY` novo, e com chave diferente da que cifrou o banco toda credencial
> de integração (`ENC:`) vira lixo ilegível — o sistema sobe, o login funciona,
> e a sincronização/cobrança param sem mensagem que explique. Migrar é
> **copiar o `.env` do servidor atual**, não gerar um. Ver seção 5.

### Pré-requisitos (só o dono provê)

- **Servidor de destino** no Brasil: Ubuntu 22.04/24.04, acesso root/SSH. (São
  Paulo dá a menor latência.)
- **Controle do DNS** de `painel.rastor.com.br` — para trocar o registro A.
- **Reduzir o TTL do DNS** para 300 s com um dia de antecedência: encurta a
  janela de propagação no dia do corte.

### Preparar o novo (sem downtime — o antigo segue servindo)

```bash
# no NOVO servidor
bash deploy/vps/bootstrap.sh                       # Docker, nginx do host, certbot, firewall
git archive HEAD | ssh NOVO "tar -x -C /opt/rastor"   # do repositorio, o commit em producao

# .env: COPIAR do antigo, preservando APP_KEY/JWT_SECRET — nunca gerar novo
scp rastor-tec:/opt/rastor/.env /tmp/env-antigo && scp /tmp/env-antigo NOVO:/opt/rastor/.env

# certificado: copiar o do antigo evita a janela sem HTTPS (o cert vale pelo
# DOMINIO, nao pela maquina; o certbot renova depois, ja no novo)
ssh rastor-tec "tar czf - -C /etc/letsencrypt ." | ssh NOVO "mkdir -p /etc/letsencrypt && tar xzf - -C /etc/letsencrypt"

# vhost do painel + subir a stack
ssh NOVO "cp /opt/rastor/deploy/vps/nginx-painel.modelo.conf /etc/nginx/sites-available/painel.rastor.com.br && \
          ln -sf ../sites-available/painel.rastor.com.br /etc/nginx/sites-enabled/ && nginx -t && systemctl reload nginx && \
          cd /opt/rastor && docker compose up -d --build"
```

Restaurar um dump recente e **validar por IP** antes de tocar no DNS (o
`--resolve` finge o domínio sem mudar o DNS de verdade):

```bash
# dump recente do antigo -> novo (ver seção 5 para o comando completo)
curl --resolve painel.rastor.com.br:443:IP_DO_NOVO https://painel.rastor.com.br/api/health
```

### O corte (downtime de minutos)

```bash
ssh rastor-tec "cd /opt/rastor && docker compose stop api"   # antigo para de escrever
# dump FINAL do antigo -> restaurar no novo (secao 5) -> migrar.mjs no novo
# só então: trocar o registro A de painel.rastor.com.br para IP_DO_NOVO
```

Com o TTL baixo, a propagação é de minutos. Validar no novo: os cinco
cabeçalhos, o `/api/health` com o commit certo, o vigia limpo (seção 7), e um
login real.

### Depois

- **Guardar o backup permanente** e o `.env` como manda
  `dados-reais-em-backup-banco-limpo` — o `.env` do novo tem de ter o mesmo
  `APP_KEY`.
- **Não apagar o servidor antigo por alguns dias.** Rollback = reapontar o
  registro A de volta para 169.58.49.81 (que ficou intacto). Só desligar
  depois de o novo rodar um ciclo completo (backup, régua se ligada, sync).
- **Rever o `server_tokens`/HSTS** e conferir que os vhosts de terceiros
  (`tec.trackmax.com.br`, `portal-tags`) **não** precisam ir junto — eles são
  de outros sites e ficam onde estão.

---

## Armadilhas que já custaram caro

| Armadilha | O que a evita hoje |
|---|---|
| Documentação descrevendo um sistema que mudou | este arquivo e o `deploy.sh` leem `DB_PROVIDER`, em vez de assumir |
| `prisma db push` desfaz índice sobre expressão e coluna gerada | `prisma/sql/repetiveis/`, aplicado **depois** do push |
| Delta em dialeto errado quebra a instalação no meio | cabeçalho `-- dialeto:` obrigatório, com teste que reprova |
| Variável nova não chega ao container | `src/config/contrato-de-ambiente.test.ts` compara as três listas |
| Domínio fixo no código manda cliente para o painel errado | `APP_URL` obrigatória + `src/config/portabilidade.test.ts` |
| Seed indo para o banco errado em silêncio | os `.mjs` carregam `dotenv` e respeitam `DB_PROVIDER` |
| `tar -x` não apaga arquivo removido | apagar à mão; conferir antes de publicar |
| Cron do host fora do repositório | o agendador vive dentro da API; só backup fica no cron |
