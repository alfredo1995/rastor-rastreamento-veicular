#!/usr/bin/env bash
# =====================================================================
# Gera o .env de producao com segredos FRESCOS para a VPS nova.
# Uso:   ./deploy/vps/gen-secrets.sh [caminho-de-saida]
# Padrao de saida: <raiz-do-repo>/.env
# NAO sobrescreve um .env existente (protege segredos ja em uso).
# =====================================================================
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
OUT="${1:-$REPO_ROOT/.env}"

if [[ -f "$OUT" ]]; then
  echo "ERRO: $OUT ja existe. Remova/renomeie antes de gerar de novo." >&2
  exit 1
fi

command -v openssl >/dev/null || { echo "openssl nao encontrado" >&2; exit 1; }

APP_KEY="base64:$(openssl rand -base64 32)"
JWT_SECRET="$(openssl rand -hex 48)"
DB_PASSWORD="$(openssl rand -hex 16)"
DB_ROOT_PASSWORD="$(openssl rand -hex 16)"
DB_UPDATE_TOKEN="$(openssl rand -hex 32)"

read -r -p "PLATE_API_TOKEN (wdapi2, enter p/ deixar vazio): " PLATE_API_TOKEN || true

cat > "$OUT" <<EOF
# Gerado por gen-secrets.sh. NAO commitar. Guarde uma copia no cofre.
DB_DATABASE=tracktvo_rastor_v1
DB_USERNAME=tracktvo_rastor_v1
DB_PASSWORD=${DB_PASSWORD}
DB_ROOT_PASSWORD=${DB_ROOT_PASSWORD}

APP_KEY=${APP_KEY}
LOG_LEVEL=info

JWT_SECRET=${JWT_SECRET}
JWT_TTL_MINUTES=60
JWT_REFRESH_TTL_MINUTES=2880

CORS_ALLOWED_ORIGINS=https://painel.rastor.com.br
HTTP_TLS_VERIFY_DEFAULT=true
PLATE_API_TOKEN=${PLATE_API_TOKEN}
DB_UPDATE_TOKEN=${DB_UPDATE_TOKEN}
EOF

chmod 600 "$OUT"
echo "OK: .env gerado em $OUT (chmod 600)."
echo "Guarde uma copia segura de APP_KEY e JWT_SECRET: se perder o APP_KEY,"
echo "credenciais de integracao cifradas no banco ficam irrecuperaveis."
