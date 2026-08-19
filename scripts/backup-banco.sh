#!/usr/bin/env bash
#
# Dump do banco de producao, comprimido e datado.
#
# Existe por dois motivos. O imediato: nao mexer em dado de producao sem ter
# como voltar. O permanente: ate agosto/2026 nao havia NENHUMA rotina de backup
# do banco — o unico backup registrado na VPS era um tar do /etc/nginx do dia
# do deploy.
#
# ─── Ele segue o banco ATIVO ──────────────────────────────────────────
# Em 19/08/2026 a producao passou de MariaDB para PostgreSQL (DB_PROVIDER no
# .env). Este script so sabia fazer `mysqldump`: a partir do corte ele
# continuaria salvando, todo dia as 3h, um MariaDB que nao recebe mais escrita
# — e o banco de verdade ficaria sem backup nenhum, sem nada indicando isso.
#
# Agora ele le `DB_PROVIDER` e salva o banco ativo. Enquanto o MariaDB seguir
# de pe como plano de volta, ele TAMBEM e salvo: durante a transicao os dois
# importam, e o dia em que o container for desligado o script simplesmente
# deixa de tentar.
#
#   ./scripts/backup-banco.sh                 # dump em /opt/rastor/backups
#   ./scripts/backup-banco.sh /outro/destino
#
# Todo dia as 3h (na VPS, como root):
#   0 3 * * * /opt/rastor/scripts/backup-banco.sh >> /var/log/rastor-backup.log 2>&1
set -euo pipefail

DESTINO="${1:-/opt/rastor/backups}"
COMPOSE_DIR="${COMPOSE_DIR:-/opt/rastor}"
MANTER_DIAS="${MANTER_DIAS:-14}"

cd "$COMPOSE_DIR"

# As credenciais vem do proprio .env da stack — nao ficam neste arquivo, que e
# versionado.
if [ ! -f .env ]; then
  echo "ERRO: $COMPOSE_DIR/.env nao encontrado." >&2
  exit 1
fi
set -a; . ./.env; set +a

mkdir -p "$DESTINO"
CARIMBO="$(date +%Y%m%d-%H%M%S)"
ATIVO="${DB_PROVIDER:-mysql}"

# ─── Conferencias de um dump ──────────────────────────────────────────
# Um dump pode falhar DEPOIS de ja ter escrito bytes; sem estas checagens um
# arquivo truncado passaria por backup valido ate o dia em que fosse preciso.
#
# `-s` (tamanho > 0) NAO basta: quando o dump falha na conexao e nao escreve
# nada, o gzip ainda produz um arquivo de 20 bytes so com o cabecalho dele.
# Foi exatamente o que ficou no disco na primeira tentativa aqui — um "backup"
# de 20 bytes ao lado dos de verdade, indistinguivel numa listagem apressada.
# Por isso a checagem e pelo CONTEUDO: tem que haver tabela dentro.
conferir_dump() {
  local arquivo="$1" rotulo="$2"

  if [ ! -s "$arquivo" ] || [ "$(stat -c%s "$arquivo" 2>/dev/null || echo 0)" -lt 1024 ]; then
    echo "ERRO [$rotulo]: dump vazio ou pequeno demais para ser um banco. Removido." >&2
    rm -f "$arquivo"; return 1
  fi
  if ! gzip -t "$arquivo" 2>/dev/null; then
    echo "ERRO [$rotulo]: dump corrompido (gzip -t falhou). Removido." >&2
    rm -f "$arquivo"; return 1
  fi

  local tabelas
  tabelas="$(zcat "$arquivo" | grep -c '^CREATE TABLE' || true)"
  if [ "$tabelas" -lt 1 ]; then
    echo "ERRO [$rotulo]: dump sem nenhuma tabela. Removido." >&2
    rm -f "$arquivo"; return 1
  fi

  echo "[$(date +'%F %T')] ok [$rotulo] — $(du -h "$arquivo" | cut -f1), $tabelas tabelas"
  return 0
}

# O `</dev/null` nos dumps: `docker compose exec -T` LE o stdin. Sem ele, este
# script chamado por `ssh 'bash -s' < script.sh` engoliria o resto do proprio
# script — as linhas seguintes sumiriam sem erro nenhum. No cron nao morde
# (stdin ja e /dev/null), mas quem rodar daqui de fora leva o susto.

# ─── PostgreSQL ───────────────────────────────────────────────────────
backup_postgres() {
  : "${PG_PASSWORD:?PG_PASSWORD ausente no .env}"
  local banco="${PG_DATABASE:-rastor}" usuario="${PG_USERNAME:-rastor}"
  local arquivo="$DESTINO/rastor-pg-$CARIMBO.sql.gz"

  echo "[$(date +'%F %T')] dump PostgreSQL de $banco -> $arquivo"
  # --clean --if-exists: o arquivo restaura sobre um banco ja existente sem
  # exigir que alguem lembre de zerar antes.
  docker compose exec -T -e PGPASSWORD="$PG_PASSWORD" postgres \
    pg_dump --clean --if-exists --no-owner --no-privileges -U "$usuario" "$banco" </dev/null \
    | gzip -9 > "$arquivo"

  conferir_dump "$arquivo" "postgres" || return 1
  echo "  restaurar:  zcat $arquivo | docker compose exec -T -e PGPASSWORD=\"\$PG_PASSWORD\" postgres psql -U $usuario -d $banco"
  ULTIMO_ARQUIVO="$arquivo"
}

# ─── MariaDB ──────────────────────────────────────────────────────────
backup_mariadb() {
  : "${DB_DATABASE:?DB_DATABASE ausente no .env}"
  # root, e nao o usuario da aplicacao: o dump leva routines e events, que o
  # usuario comum nao consegue ler. O script pedia DB_PASSWORD e mandava com
  # `-u root` — o banco recusava e o backup nunca acontecia.
  : "${DB_ROOT_PASSWORD:?DB_ROOT_PASSWORD ausente no .env}"
  local arquivo="$DESTINO/rastor-$CARIMBO.sql.gz"

  echo "[$(date +'%F %T')] dump MariaDB de $DB_DATABASE -> $arquivo"
  # --single-transaction: dump consistente sem travar as tabelas, entao o
  # sistema segue no ar durante o backup.
  # --routines --events: procedures e agendamentos tambem, senao o restore vem
  # incompleto e so se descobre na hora errada.
  docker compose exec -T mariadb \
    mysqldump --single-transaction --routines --events --quick \
      -u root -p"$DB_ROOT_PASSWORD" "$DB_DATABASE" </dev/null \
    | gzip -9 > "$arquivo"

  conferir_dump "$arquivo" "mariadb" || return 1
  ULTIMO_ARQUIVO="$arquivo"
}

# O container esta rodando?
esta_de_pe() {
  docker compose ps --status running --format '{{.Service}}' 2>/dev/null | grep -qx "$1"
}

FALHAS=0
ULTIMO_ARQUIVO=""

if [ "$ATIVO" = "postgres" ]; then
  backup_postgres || FALHAS=$((FALHAS + 1))
  # O MariaDB continua sendo o plano de volta enquanto o container existir.
  # Quando for desligado de vez, este bloco simplesmente para de rodar.
  if esta_de_pe mariadb; then
    backup_mariadb || FALHAS=$((FALHAS + 1))
  else
    echo "  (MariaDB desligado — nada a salvar dele)"
  fi
else
  backup_mariadb || FALHAS=$((FALHAS + 1))
  if esta_de_pe postgres; then
    backup_postgres || FALHAS=$((FALHAS + 1))
  fi
fi

# Um backup que so existe na mesma maquina do banco protege contra erro humano,
# nao contra perda da maquina. Copie para fora tambem.
if [ -n "${BACKUP_REMOTO:-}" ] && [ -n "$ULTIMO_ARQUIVO" ]; then
  echo "enviando para $BACKUP_REMOTO"
  scp -q "$DESTINO"/*-"$CARIMBO".sql.gz "$BACKUP_REMOTO/" && echo "copia remota ok"
fi

APAGADOS="$(find "$DESTINO" \( -name 'rastor-*.sql.gz' -o -name 'rastor-pg-*.sql.gz' \) -mtime "+$MANTER_DIAS" -print -delete | wc -l)"
[ "$APAGADOS" -gt 0 ] && echo "removidos $APAGADOS backups com mais de $MANTER_DIAS dias"

if [ "$FALHAS" -gt 0 ]; then
  echo "ERRO: $FALHAS backup(s) falharam." >&2
  exit 1
fi
