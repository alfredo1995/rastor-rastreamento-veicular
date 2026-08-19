# RUNBOOK — Migração do RASTOR para uma VPS nova

Deploy limpo com **showroom** (sem dados reais da Contabo), domínio **painel.rastor.com.br**.
A stack já é Dockerizada (3 containers). Este kit torna o processo repetível e elimina as 8 armadilhas da migração anterior.

Pré-condições: VPS Ubuntu 22.04 ou 24.04, acesso root SSH, e o repositório acessível (git privado com token, ou envio por scp).

---

## Passo 0 — Antes de tocar na VPS (pode fazer agora)

1. **DNS**: quando decidir o switchover, aponte `painel.rastor.com.br` (registro A) para o IP novo. Enquanto testa, dá para usar o IP direto ou um subdomínio provisório. O SSL só sai depois do DNS resolver para a VPS nova.
2. **Build do frontend**: garanta que `public/` é o build atual (`base:'/'`, api `/api`). Já está compatível com o domínio raiz; não precisa mexer a menos que haja mudança de front.
3. **Token wdapi2 (placas)**: tenha em mãos o `PLATE_API_TOKEN` (cofre da equipe).

---

## Passo 1 — Provisionar a VPS

```bash
# na VPS, como root
bash bootstrap.sh          # (envie só este arquivo, ou o repo inteiro)
```
Instala Docker + compose, nginx do host, certbot, firewall (ufw: 22/80/443) e cria `/opt/rastor`.

## Passo 2 — Enviar o código

```bash
# opção A: git (repo privado)
git clone https://<TOKEN>@github.com/alfredo1995/rastor-rastreamento-veicular.git /opt/rastor

# opção B: scp do seu Windows (Git Bash)
#   scp -r ./ root@IP:/opt/rastor
```

## Passo 3 — Segredos frescos

```bash
cd /opt/rastor
./deploy/vps/gen-secrets.sh          # gera /opt/rastor/.env com APP_KEY/JWT/DB novos
```
Guarde uma cópia de `APP_KEY` e `JWT_SECRET` no cofre. Se perder o `APP_KEY`, credenciais de integração cifradas no banco ficam irrecuperáveis.

## Passo 4 — Subir stack + banco + showroom

```bash
./deploy/vps/deploy.sh
```
O script: sobe os containers, espera o banco, aplica o **schema completo via `prisma db push`**, carrega login essencial + platform_plans, roda os **16 seeds do showroom na ordem certa** e valida (`/api/health` + tamanho do hash de senha).

## Passo 5 — SSL / domínio

```bash
cp deploy/vps/nginx-painel.rastor.com.br.conf /etc/nginx/sites-available/painel.rastor.com.br
ln -sf ../sites-available/painel.rastor.com.br /etc/nginx/sites-enabled/painel.rastor.com.br
nginx -t && systemctl reload nginx
certbot --nginx -d painel.rastor.com.br      # DNS já apontando para a VPS
```

## Passo 6 — Validar

```bash
curl -s https://painel.rastor.com.br/api/health   # {"status":"ok",...}
```
Login demo: `admin@rastor.com.br / Admin@2025`, `super@rastor.com.br / Super@2025`.
**Troque essas senhas** logo após validar (são públicas no repo).

---

## Switchover (quando decidir que esta VPS vira produção)

1. Confirme tudo verde no IP/subdomínio provisório.
2. Aponte o DNS de `painel.rastor.com.br` para o IP novo (baixe o TTL antes).
3. Rode o `certbot` no host novo (Passo 5) depois que o DNS propagar.
4. Desligue a stack da Contabo só após 24-48h de observação.

## Rollback

A Contabo continua intacta até você desligá-la. Reverter = reapontar o DNS de volta. Nenhum dado real é tocado (deploy é limpo/showroom).

---

## Armadilhas conhecidas (já tratadas neste kit)

| Armadilha da migração anterior | Como o kit resolve |
|---|---|
| `init/` incompleto → banco quebrado | Schema vem do `prisma db push` (superset das 56 tabelas), não do init |
| Hash bcrypt truncado em import manual | Login carregado via `mariadb < 01_schema.sql` (sem truncamento); `deploy.sh` verifica `LENGTH(senha)=60` |
| Migrations em PHP, não em SQL | `prisma db push` dispensa o `migrations_consolidated.sql` manual |
| `create_super_admin.sql` duplicava no initdb | Não usado; login vem do `01_schema.sql` (ON DUPLICATE KEY) |
| `02_platform_plans` duplica ao re-rodar | `deploy.sh` faz `TRUNCATE` antes de recarregar |
| `showroom_seed` duplica ao re-rodar | `run-seeds.sh` roda `showroom_cleanup` antes |
| Segredos de produção vazados no repo | `gen-secrets.sh` gera novos; template sem segredo |
| BOM do PowerShell quebrava bash remoto | Scripts são `.sh` executados na própria VPS |

## Notas

- **Nome do banco fixo**: os seeds têm `USE tracktvo_rastor_v1`. Não altere `DB_DATABASE`.
- **Porta do banco**: exposta só em `127.0.0.1:3306` (loopback). Em produção, considere remover o mapeamento de porta do compose.
- **CORS**: o `.env` já libera `https://painel.rastor.com.br` (o exemplo antigo do repo esquecia esse domínio).
- **App mobile**: aponta para `painel.rastor.com.br/api`; nenhuma mudança necessária se o domínio for mantido.
