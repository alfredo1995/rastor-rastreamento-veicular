#!/usr/bin/env bash
#
# Vigia da stack: confere se o RASTOR esta de pe e avisa quando nao esta.
#
# ─── Por que existe ───────────────────────────────────────────────────
# Ate 19/08/2026 nao havia NADA olhando o sistema. Se a API caisse as 2h da
# manha, ninguem saberia ate o primeiro cliente reclamar — e o `restart:
# unless-stopped` do compose so cobre processo que morre, nao processo que
# ficou vivo e parou de responder, nem banco inacessivel, nem disco cheio.
#
# ─── O que ele confere ────────────────────────────────────────────────
#   1. a API responde e diz que o banco esta acessivel (/api/health)
#   2. o painel responde
#   3. os containers esperados estao rodando
#   4. as posicoes continuam chegando (o coracao do produto)
#   5. o disco nao esta perto de encher
#   6. houve backup nas ultimas 48h
#
# ─── Para onde vai o aviso ────────────────────────────────────────────
# Sempre para o journal do sistema (`journalctl -t rastor-vigia`), que existe
# neste servidor e nao depende de configurar nada.
#
# Alem disso, se `ALERTA_WEBHOOK` estiver no .env, manda um POST com o texto —
# serve para Slack, Discord, Telegram (via bot), ntfy, Zapier ou qualquer coisa
# que aceite JSON. Foi feito assim porque o servidor nao tem `mail` e o sistema
# ainda nao tem SMTP configurado: exigir e-mail seria deixar o alerta pronto e
# desligado, que e o mesmo que nao ter.
#
# Rodar a cada 5 minutos (na VPS, como root):
#   */5 * * * * bash /opt/rastor/scripts/vigia.sh >> /var/log/rastor-vigia.log 2>&1
#
# O `bash` na frente NAO e enfeite. Todo deploy e um `git archive | tar -x`,
# que reescreve este arquivo com o modo do repositorio — e o bit de execucao
# ja se perdeu duas vezes: uma no primeiro deploy depois de entrar no cron,
# outra num merge que trouxe o arquivo de volta como 100644. Nos dois casos o
# cron passou a falhar com "Permission denied" a cada 5 minutos, em silencio,
# e o sistema ficou sem vigia POR CAUSA de um deploy — a pior hora possivel.
#
# Chamando pelo interpretador, o modo do arquivo deixa de importar. O +x
# continua marcado no git (e o certo para um script), mas nada mais depende
# dele para o vigia funcionar.
set -uo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-/opt/rastor}"
URL="${VIGIA_URL:-https://painel.rastor.com.br}"
# Quanto tempo sem posicao nova ate reclamar. O job roda a cada 120s; um teto
# de 30 min tolera indisponibilidade curta da plataforma sem virar barulho.
POSICOES_MAX_MIN="${POSICOES_MAX_MIN:-30}"
DISCO_MAX_PCT="${DISCO_MAX_PCT:-85}"

cd "$COMPOSE_DIR" || exit 1
[ -f .env ] && { set -a; . ./.env; set +a; }

PROBLEMAS=()
anotar() { PROBLEMAS+=("$1"); }

# 1. API
SAUDE="$(curl -s -m 15 "$URL/api/health" 2>/dev/null || true)"
# A resposta e cortada: quando o endereco cai no fallback do SPA vem uma
# pagina HTML inteira, e despejar isso no alerta esconde o que importa.
RESUMO="$(printf '%s' "$SAUDE" | tr -d '
' | cut -c1-120)"
case "$SAUDE" in
  *'"ok":true'*)   : ;;
  '')              anotar "API nao respondeu em $URL/api/health" ;;
  *'"ok":false'*)  anotar "API no ar mas o BANCO esta inacessivel" ;;
  *)               anotar "resposta inesperada de $URL/api/health: $RESUMO" ;;
esac

# 2. Painel
# `|| true`, e nao `|| echo 000`: quando o curl falha ele JA imprimiu o 000 do
# `-w`, e o echo grudava um segundo — o alerta saia dizendo "HTTP 000000", que
# nao e codigo nenhum e faz duvidar do resto da mensagem.
CODIGO="$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$URL/" 2>/dev/null || true)"
[ -n "$CODIGO" ] || CODIGO=000
[ "$CODIGO" = "200" ] || anotar "painel devolveu HTTP $CODIGO"

# 3. Containers
RODANDO="$(docker compose ps --status running --format '{{.Service}}' 2>/dev/null || true)"
for s in api web; do
  echo "$RODANDO" | grep -qx "$s" || anotar "container '$s' NAO esta rodando"
done
# O banco esperado depende de qual esta ativo.
BANCO_ATIVO="postgres"; [ "${DB_PROVIDER:-mysql}" = "mysql" ] && BANCO_ATIVO="mariadb"
echo "$RODANDO" | grep -qx "$BANCO_ATIVO" || anotar "container do banco ativo ('$BANCO_ATIVO') NAO esta rodando"

# 4. Posicoes — o coracao do produto. Mapa parado tem cara de mapa atual, entao
#    ninguem percebe olhando; e aqui que isso vira aviso.
#
#    O `</dev/null` importa: `docker compose exec -T` LE o stdin. Sem ele, este
#    script chamado por `ssh 'bash -s' < vigia-e-mais-coisas.sh` engole o resto
#    do script e as linhas seguintes somem sem erro. No cron nao morde (stdin
#    ja e /dev/null), mas quem depurar daqui de fora leva o susto.
if [ "${DB_PROVIDER:-mysql}" = "postgres" ]; then
  IDADE="$(docker compose exec -T -e PGPASSWORD="${PG_PASSWORD:-}" postgres \
    psql -U "${PG_USERNAME:-rastor}" -d "${PG_DATABASE:-rastor}" -tAc \
    "SELECT COALESCE(EXTRACT(EPOCH FROM (NOW() AT TIME ZONE 'UTC' - MAX(updated_at)))::int / 60, 99999) FROM last_positions" </dev/null 2>/dev/null || echo "")"
else
  IDADE="$(docker compose exec -T mariadb mysql -u root -p"${DB_ROOT_PASSWORD:-}" -N -B \
    -e "SELECT COALESCE(TIMESTAMPDIFF(MINUTE, MAX(updated_at), UTC_TIMESTAMP()), 99999) FROM ${DB_DATABASE:-rastor}.last_positions" </dev/null 2>/dev/null || echo "")"
fi
if [ -z "$IDADE" ]; then
  anotar "nao foi possivel consultar a idade das posicoes"
elif [ "$IDADE" -gt "$POSICOES_MAX_MIN" ] 2>/dev/null; then
  anotar "posicoes paradas ha ${IDADE} min (limite ${POSICOES_MAX_MIN})"
fi

# 5. Disco
USO="$(df --output=pcent / | tail -1 | tr -dc '0-9')"
[ -n "$USO" ] && [ "$USO" -ge "$DISCO_MAX_PCT" ] && anotar "disco em ${USO}% (limite ${DISCO_MAX_PCT}%)"

# 6. Backup recente — backup que parou de rodar so se descobre quando precisa.
RECENTES="$(find "${COMPOSE_DIR}/backups" -name '*.sql.gz' -mmin -2880 2>/dev/null | wc -l)"
[ "$RECENTES" -eq 0 ] && anotar "nenhum backup nas ultimas 48h"

# ─── Resultado ────────────────────────────────────────────────────────
if [ "${#PROBLEMAS[@]}" -eq 0 ]; then
  logger -t rastor-vigia "ok"
  echo "[$(date +'%F %T')] ok"
  exit 0
fi

TEXTO="RASTOR com problema em $(hostname):"
for p in "${PROBLEMAS[@]}"; do TEXTO="$TEXTO"$'\n'"  - $p"; done

logger -t rastor-vigia -p user.err "$TEXTO"
echo "[$(date +'%F %T')] $TEXTO"

if [ -n "${ALERTA_WEBHOOK:-}" ]; then
  # `--data-urlencode` nao serve: a maioria dos destinos espera JSON. O texto
  # passa por jq-menos-jq: escapa aspas e quebras de linha na mao para nao
  # depender de pacote extra no servidor.
  ESCAPADO="$(printf '%s' "$TEXTO" | sed 's/\\/\\\\/g; s/"/\\"/g' | awk '{printf "%s\\n", $0}')"
  # A resposta ia para /dev/null. Alerta que o destino RECUSA sumia sem
  # deixar rastro: o journal registrava o problema, o webhook devolvia 400 e
  # ninguem ficava sabendo que o aviso nao saiu.
  #
  # Isto e o defeito que este arquivo inteiro existe para combater — falha
  # silenciosa — dentro do proprio avisador. Em 21/08/2026 gastou-se meia hora
  # para descobrir, de fora, se uma mensagem havia sido entregue, porque a
  # unica prova possivel tinha sido descartada na hora.
  #
  # `-w %{http_code}` em vez de `-f`: interessa o codigo E o corpo, que e onde
  # o destino explica o motivo ("chat not found", "message text is empty").
  RESPOSTA="$(curl -s -m 15 -w '\n%{http_code}' -X POST "$ALERTA_WEBHOOK" \
    -H 'Content-Type: application/json' \
    -d "{\"text\":\"$ESCAPADO\",\"content\":\"$ESCAPADO\",\"message\":\"$ESCAPADO\"}" 2>&1 || true)"
  CODIGO_ALERTA="$(printf '%s' "$RESPOSTA" | tail -1)"
  CORPO_ALERTA="$(printf '%s' "$RESPOSTA" | sed '$d' | tr -d '\n' | cut -c1-200)"
  case "$CODIGO_ALERTA" in
    2*) : ;;
    # Sem o codigo: curl nem chegou a falar com o destino (DNS, timeout, TLS).
    '') logger -t rastor-vigia -p user.err "ALERTA NAO ENTREGUE: sem resposta do webhook"
        echo "[$(date +'%F %T')] ALERTA NAO ENTREGUE: sem resposta do webhook" ;;
    *)  logger -t rastor-vigia -p user.err "ALERTA NAO ENTREGUE (HTTP $CODIGO_ALERTA): $CORPO_ALERTA"
        echo "[$(date +'%F %T')] ALERTA NAO ENTREGUE (HTTP $CODIGO_ALERTA): $CORPO_ALERTA" ;;
  esac
fi

exit 1
