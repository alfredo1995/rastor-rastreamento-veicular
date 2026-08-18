#!/usr/bin/env bash
# =====================================================================
# Popula o banco com o SHOWROOM completo, na ordem de dependencia.
# Pre-requisito: schema ja criado (deploy.sh roda `prisma db push` antes)
# e o container rastor-db no ar.
#
# Idempotente: showroom_cleanup roda antes do showroom_seed, e os
# demais seeds usam DELETE+INSERT / IF NOT EXISTS por tenant.
#
# Uso (normalmente chamado pelo deploy.sh):
#   ./deploy/vps/run-seeds.sh
# =====================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
SEEDS="$REPO_ROOT/docker/mariadb/seeds"
DB_CONTAINER="${DB_CONTAINER:-rastor-db}"

# Le DB_ROOT_PASSWORD do .env
set -a; . "$REPO_ROOT/.env"; set +a
: "${DB_ROOT_PASSWORD:?defina DB_ROOT_PASSWORD no .env}"

run() {
  local f="$1"
  [[ -f "$SEEDS/$f" ]] || { echo "!! seed ausente: $f (pulando)"; return 0; }
  echo ">> aplicando $f"
  docker exec -i "$DB_CONTAINER" mariadb -u root -p"$DB_ROOT_PASSWORD" < "$SEEDS/$f"
}

# Ordem confirmada por analise de dependencias:
# base do showroom -> cadastros -> ajustes -> vendas -> funil -> agenda
# -> instalador -> tabelas de retencao -> visual (por ultimo).
run showroom_cleanup.sql
run showroom_seed.sql
run plans_contracts_trackmax.sql
run populate_trackmax.sql
run ajustes_trackmax.sql
run ajustes2_operadoras_tecnologias.sql
run tagmax_seed.sql
run seed_vendas_ficticias.sql
run leads_pipeline.sql
run agenda_setup.sql
run installer_user.sql
run dunning_create.sql
run payouts_create.sql
run nps_create.sql
run referrals_create.sql
run sms_create.sql
run asaas_gate.sql
run fiscal_create.sql
run showroom_visual.sql

echo ">> Showroom populado."
