#!/usr/bin/env bash
#
# Dump do banco de producao, comprimido e datado.
#
# Existe por dois motivos. O imediato: nao mexer em dado de producao sem ter
# como voltar. O permanente: ate agora nao havia NENHUMA rotina de backup do
# banco — o unico backup registrado na VPS era um tar do /etc/nginx do dia do
# deploy. Colocar cliente real para operar assim e o maior risco em aberto.
#
#   ./scripts/backup-banco.sh                 # dump em /opt/rastor/backups
#   ./scripts/backup-banco.sh /outro/destino
#
# Para rodar sozinho todo dia as 3h (na VPS, como root):
#   crontab -e
#   0 3 * * * /opt/rastor/scripts/backup-banco.sh >> /var/log/rastor-backup.log 2>&1
#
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

: "${DB_DATABASE:?DB_DATABASE ausente no .env}"
# root, e nao o usuario da aplicacao: o dump leva routines e events, que o
# usuario comum nao consegue ler. O script pedia DB_PASSWORD (senha da
# aplicacao) e mandava com `-u root` — o banco recusava com "Access denied for
# user 'root'", e o backup nunca acontecia.
: "${DB_ROOT_PASSWORD:?DB_ROOT_PASSWORD ausente no .env}"

mkdir -p "$DESTINO"
CARIMBO="$(date +%Y%m%d-%H%M%S)"
ARQUIVO="$DESTINO/rastor-$CARIMBO.sql.gz"

echo "[$(date +'%F %T')] dump de $DB_DATABASE -> $ARQUIVO"

# --single-transaction: dump consistente sem travar as tabelas, entao o sistema
# segue no ar durante o backup.
# --routines --events: procedures e agendamentos tambem, senao o restore vem
# incompleto e so se descobre na hora errada.
docker compose exec -T mariadb \
  mysqldump \
    --single-transaction \
    --routines \
    --events \
    --quick \
    -u root -p"$DB_ROOT_PASSWORD" \
    "$DB_DATABASE" \
  | gzip -9 > "$ARQUIVO"

# mysqldump pode falhar DEPOIS de ja ter escrito bytes; sem esta conferencia um
# dump truncado passaria por backup valido ate o dia em que fosse preciso.
#
# `-s` (tamanho > 0) NAO basta: quando o mysqldump falha na conexao e nao
# escreve nada, o gzip ainda produz um arquivo de 20 bytes com o cabecalho
# dele. Foi exatamente o que ficou no disco na primeira tentativa aqui — um
# "backup" de 20 bytes ao lado dos de verdade, indistinguivel numa listagem
# apressada. Por isso a checagem e pelo CONTEUDO.
if [ ! -s "$ARQUIVO" ] || [ "$(stat -c%s "$ARQUIVO" 2>/dev/null || echo 0)" -lt 1024 ]; then
  echo "ERRO: dump vazio ou pequeno demais para ser um banco. Arquivo removido." >&2
  rm -f "$ARQUIVO"
  exit 1
fi

if ! gzip -t "$ARQUIVO" 2>/dev/null; then
  echo "ERRO: dump corrompido (gzip -t falhou). Arquivo removido." >&2
  rm -f "$ARQUIVO"
  exit 1
fi

TAMANHO="$(du -h "$ARQUIVO" | cut -f1)"
LINHAS="$(zcat "$ARQUIVO" | grep -c '^CREATE TABLE' || true)"

# Zero tabela e dump invalido, por mais que o arquivo pese e descompacte: e o
# caso do dump que falhou na autenticacao e so guardou a mensagem de erro.
if [ "$LINHAS" -lt 1 ]; then
  echo "ERRO: dump sem nenhuma tabela. Arquivo removido." >&2
  rm -f "$ARQUIVO"
  exit 1
fi

echo "[$(date +'%F %T')] ok — $TAMANHO, $LINHAS tabelas"

# Um backup que so existe na mesma maquina do banco protege contra erro humano,
# nao contra perda da maquina. Copie para fora tambem.
if [ -n "${BACKUP_REMOTO:-}" ]; then
  echo "enviando para $BACKUP_REMOTO"
  scp -q "$ARQUIVO" "$BACKUP_REMOTO/" && echo "copia remota ok"
fi

APAGADOS="$(find "$DESTINO" -name 'rastor-*.sql.gz' -mtime "+$MANTER_DIAS" -print -delete | wc -l)"
[ "$APAGADOS" -gt 0 ] && echo "removidos $APAGADOS backups com mais de $MANTER_DIAS dias"

echo "restaurar com:"
echo "  zcat $ARQUIVO | docker compose exec -T mariadb mysql -u root -p\"\$DB_ROOT_PASSWORD\" $DB_DATABASE"
