#!/usr/bin/env bash
# =====================================================================
# Sobe a stack RASTOR do zero na VPS e monta o banco (schema + showroom).
# Rodar a partir da RAIZ do repo (ex.: /opt/rastor):
#   ./deploy/vps/deploy.sh
#
# Sequencia determinista (nao depende do init automatico do MariaDB):
#   1. docker compose up --build (db + api + web)
#   2. espera o banco ficar healthy
#   3. prisma db push  -> schema COMPLETO (56 tabelas do schema.prisma)
#      (usa container node descartavel; a imagem de runtime nao tem CLI)
#   4. carrega login essencial (super/admin/tenant) + platform_plans
#   5. run-seeds.sh -> showroom completo, em ordem
#   6. health check + verificacao de senha
# =====================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$REPO_ROOT"

[[ -f .env ]] || { echo "ERRO: .env ausente. Rode ./deploy/vps/gen-secrets.sh" >&2; exit 1; }
set -a; . ./.env; set +a
: "${DB_ROOT_PASSWORD:?}" ; : "${DB_DATABASE:?}" ; : "${DB_USERNAME:?}" ; : "${DB_PASSWORD:?}"

echo "==> 1/6 Subindo containers (build)..."
docker compose up -d --build

echo "==> 2/6 Aguardando o banco ficar healthy..."
for i in $(seq 1 30); do
  status="$(docker inspect -f '{{.State.Health.Status}}' rastor-db 2>/dev/null || echo starting)"
  [[ "$status" == "healthy" ]] && break
  sleep 3
  [[ $i -eq 30 ]] && { echo "Banco nao ficou healthy a tempo." >&2; docker compose logs mariadb | tail -30; exit 1; }
done
echo "    banco healthy."

echo "==> 3/6 Aplicando schema com prisma db push (container node descartavel)..."
NET="$(docker network ls --format '{{.Name}}' | grep -E '_rastor$' | head -1 || true)"
: "${NET:?nao achei a rede _rastor do compose}"
docker run --rm \
  --network "$NET" \
  -v "$REPO_ROOT/backend-node:/app" -w /app \
  -e DATABASE_URL="mysql://${DB_USERNAME}:${DB_PASSWORD}@mariadb:3306/${DB_DATABASE}" \
  node:22-alpine sh -c '
    apk add --no-cache openssl >/dev/null 2>&1 || true
    npm ci --include=dev >/dev/null 2>&1 || npm install >/dev/null 2>&1
    npx prisma db push --accept-data-loss --skip-generate
  '

echo "==> 4/6 Carregando login essencial + platform_plans..."
# 01_schema: CREATE IF NOT EXISTS (no-op) + INSERT ON DUPLICATE (super/admin/tenant).
# Passa o nome do banco: o arquivo nao tem "USE" e daria "No database selected".
docker exec -i rastor-db mariadb -u root -p"$DB_ROOT_PASSWORD" "$DB_DATABASE" < docker/mariadb/init/01_schema.sql
# platform_plans: carrega SO se a tabela estiver vazia. Evita duplicar (INSERT
# nao-idempotente) sem usar TRUNCATE, que a FK tenants->platform_plans barra.
PP_COUNT=$(docker exec rastor-db mariadb -u root -p"$DB_ROOT_PASSWORD" -N -B \
  -e "SELECT COUNT(*) FROM ${DB_DATABASE}.platform_plans;" 2>/dev/null || echo 0)
if [ "${PP_COUNT:-0}" = "0" ]; then
  docker exec -i rastor-db mariadb -u root -p"$DB_ROOT_PASSWORD" "$DB_DATABASE" < docker/mariadb/init/02_platform_plans.sql
fi

# Os hashes bcrypt do 01_schema usam prefixo $2y$ e NAO validam no Node.
# Regenera super/admin com o bcrypt do container (prefixo $2b$), senao o login falha.
echo "    regenerando hashes de senha (super/admin)..."
AH=$(docker exec rastor-api node -e "console.log(require('bcrypt').hashSync('Admin@2025',12))")
SH2=$(docker exec rastor-api node -e "console.log(require('bcrypt').hashSync('Super@2025',12))")
docker exec rastor-db mariadb -u root -p"$DB_ROOT_PASSWORD" "$DB_DATABASE" \
  -e "UPDATE users SET senha='$AH' WHERE email='admin@rastor.com.br'; UPDATE users SET senha='$SH2' WHERE email='super@rastor.com.br';"

echo "==> 5/6 Populando o showroom..."
bash deploy/vps/run-seeds.sh

echo "==> 6/6 Verificacoes..."
docker exec rastor-api wget -qO- http://localhost:3000/api/health && echo
echo -n "    login admin (espera success:true): "
docker exec rastor-db mariadb -u root -p"$DB_ROOT_PASSWORD" -N -B \
  -e "SELECT CONCAT('users=', COUNT(*)) FROM ${DB_DATABASE}.users;"

cat <<'TXT'

======================================================================
Stack no ar (interno em 127.0.0.1:8080). Falta o nginx do host + SSL:

  cp deploy/vps/nginx-painel.rastor.com.br.conf \
     /etc/nginx/sites-available/painel.rastor.com.br
  ln -sf /etc/nginx/sites-available/painel.rastor.com.br \
         /etc/nginx/sites-enabled/painel.rastor.com.br
  nginx -t && systemctl reload nginx
  certbot --nginx -d painel.rastor.com.br

Login demo: admin@rastor.com.br / Admin@2025
            super@rastor.com.br / Super@2025
TROQUE essas senhas apos validar (sao publicas no repo).
======================================================================
TXT
