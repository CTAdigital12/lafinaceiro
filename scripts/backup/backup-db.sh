#!/bin/bash
# Backup completo do banco do La Financeiro para o computador local.
#
#   npm run backup              cópia agora (use ANTES de qualquer SQL que altere dados)
#   backup-db.sh --se-preciso   só faz se ainda não houver cópia hoje (usado pelo agendamento)
#
# Cada cópia é uma pasta  $BACKUP_DIR/lafinaceiro-AAAA-MM-DD-HHMM/  com:
#   public.dump   schema public inteiro (pg_dump -Fc)
#   auth.dump     auth.users e auth.identities (quem é dono de cada linha)
#   counts.tsv    linhas por tabela no momento da cópia
#   SHA256SUMS    para conferir que os arquivos não mudaram
#
# A pasta só ganha o nome final depois de tudo conferido; cópia pela metade fica
# como *.partial e é descartada na próxima execução.
#
# Uma execução por vez: o agendamento (login, ao acordar, 12h) e um
# `npm run backup` na mão podem coincidir, e as duas dividem o mesmo nome de
# pasta *.partial; a mais nova apagava a pasta da mais velha no meio do dump
# ("auth.dump: No such file", 28/12/2026). Quem chega depois espera a primeira
# terminar (LAFIN_LOCK_WAIT_SECONDS, 900 por padrão) e então faz a sua.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=common.sh
. "$SCRIPT_DIR/common.sh"

umask 077
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
LOG="$BACKUP_DIR/backup.log"
exec > >(tee -a "$LOG") 2>&1

trap 'die "erro inesperado na linha $LINENO (detalhes em $LOG)"' ERR

# Trava por diretório (mkdir é atômico; o macOS não tem flock). O dono grava o
# pid; trava de processo que já não existe é desfeita sozinha.
LOCK="$BACKUP_DIR/.backup.lock"
have_lock=""
release_lock() {
  if [ -n "$have_lock" ] && [ "$(cat "$LOCK/pid" 2>/dev/null || true)" = "$$" ]; then
    rm -f "$LOCK/pid"
    rmdir "$LOCK" 2>/dev/null || true
  fi
}
acquire_lock() {
  local waited=0 max="${LAFIN_LOCK_WAIT_SECONDS:-900}" holder
  while ! mkdir "$LOCK" 2>/dev/null; do
    holder="$(cat "$LOCK/pid" 2>/dev/null || true)"
    if [ -n "$holder" ] && ! kill -0 "$holder" 2>/dev/null; then
      log "trava de uma execução que não existe mais (pid $holder); desfazendo"
      rm -f "$LOCK/pid"
      rmdir "$LOCK" 2>/dev/null || true
      continue
    fi
    if [ "$waited" -ge "$max" ]; then
      die "outra cópia segue em andamento há ${max}s (pid ${holder:-?}). Se não houver, apague $LOCK"
    fi
    [ "$waited" -eq 0 ] && log "outra cópia em andamento (pid ${holder:-?}); aguardando terminar"
    sleep 1
    waited=$((waited + 1))
  done
  echo "$$" > "$LOCK/pid"
  have_lock=1
}
trap release_lock EXIT
acquire_lock

if [ "${1:-}" = "--se-preciso" ]; then
  today="$(date +%Y-%m-%d)"
  if ls -d "$BACKUP_DIR"/lafinaceiro-"$today"-[0-9][0-9][0-9][0-9] >/dev/null 2>&1; then
    log "já existe cópia de hoje; nada a fazer"
    exit 0
  fi
fi

load_conf
BIN="$(pick_pg_bin)" || die "pg_dump não encontrado. Instale: brew install postgresql@17"

# O agendamento dispara no login e ao acordar do repouso, quando a rede (DNS)
# ainda não voltou: uma tentativa só perdeu a cópia do dia (23/11/2026). No modo
# automático, insiste por alguns minutos; na mão (`npm run backup`), falha logo.
attempts=1
if [ "${1:-}" = "--se-preciso" ]; then attempts="${LAFIN_CONNECT_ATTEMPTS:-10}"; fi
retry_wait="${LAFIN_RETRY_SECONDS:-30}"
try=1
until server_num="$("$BIN/psql" -XAtq -c 'show server_version_num')"; do
  if [ "$try" -ge "$attempts" ]; then
    die "não conectou em $PGHOST:$PGPORT como $PGUSER (senha, rede ou projeto pausado?)"
  fi
  log "sem conexão (tentativa $try de $attempts); nova tentativa em ${retry_wait}s"
  sleep "$retry_wait"
  try=$((try + 1))
done
server_major=$((server_num / 10000))
client_major="$("$BIN/pg_dump" --version | sed -E 's/^[^0-9]*([0-9]+).*/\1/')"
if [ "$server_major" -gt "$client_major" ]; then
  die "servidor é Postgres $server_major e o pg_dump é $client_major. Rode: brew install postgresql@$server_major"
fi

# Restos de execução interrompida.
for p in "$BACKUP_DIR"/lafinaceiro-*.partial; do
  [ -d "$p" ] && rm -rf -- "$p"
done

stamp="$(date +%Y-%m-%d-%H%M)"
final="$BACKUP_DIR/lafinaceiro-$stamp"
if [ -e "$final" ]; then final="$final-$(date +%S)"; fi
work="$final.partial"
mkdir "$work"

log "copiando de $PGHOST (Postgres $server_major, pg_dump $client_major) para $final"

"$BIN/pg_dump" -Fc --no-owner --no-privileges -n public -f "$work/public.dump"
"$BIN/pg_dump" -Fc --no-owner --no-privileges -t auth.users -t auth.identities -f "$work/auth.dump"
"$BIN/psql" -XAtq -F $'\t' -c "$COUNTS_SQL" > "$work/counts.tsv"

# Conferência: os dumps abrem e trazem dados.
for f in public auth; do
  n="$("$BIN/pg_restore" --list "$work/$f.dump" | grep -c 'TABLE DATA' || true)"
  [ "$n" -gt 0 ] || die "$f.dump não tem nenhuma tabela com dados"
done
tx_now="$(awk -F'\t' '$1=="public.transactions"{print $2}' "$work/counts.tsv")"
[ -n "$tx_now" ] || die "a contagem não achou public.transactions"

(cd "$work" && shasum -a 256 public.dump auth.dump counts.tsv > SHA256SUMS)
mv "$work" "$final"

size="$(du -sh "$final" | cut -f1)"
log "ok: $final ($size, $tx_now transações)"

# Alarme: transações caíram muito desde a cópia anterior. A cópia de hoje fica,
# mas as antigas NÃO são podadas — são elas que salvam o dia nesse caso.
prev="$( (ls -1d "$BACKUP_DIR"/lafinaceiro-20* 2>/dev/null | grep -v '\.partial$' | sort | grep -B1 -x "$final" | head -1) || true)"
if [ -n "$prev" ] && [ "$prev" != "$final" ] && [ -f "$prev/counts.tsv" ]; then
  tx_prev="$(awk -F'\t' '$1=="public.transactions"{print $2}' "$prev/counts.tsv")"
  if [ -n "$tx_prev" ] && [ "$tx_prev" -gt 0 ] && [ $((tx_now * 100)) -lt $((tx_prev * 80)) ]; then
    log "ALERTA: transações caíram de $tx_prev para $tx_now desde $(basename "$prev"). Poda suspensa."
    notify "La Financeiro: transações SUMIRAM?" "Eram $tx_prev, agora $tx_now. Backups antigos preservados em $BACKUP_DIR"
    exit 2
  fi
fi

# Poda: todas as cópias dos últimos KEEP_DAYS dias com backup; antes disso, a
# mais recente de cada mês, por KEEP_MONTHS meses. Só toca em pastas com o
# padrão de nome dentro de $BACKUP_DIR.
days=0; last_day=""; months=0; last_month=""
all="$( (ls -1d "$BACKUP_DIR"/lafinaceiro-20* 2>/dev/null | grep -v '\.partial$' | sort -r) || true)"
for d in $all; do
  [ -d "$d" ] || continue
  name="$(basename "$d")"
  day="${name:12:10}"; month="${name:12:7}"
  if [ "$day" != "$last_day" ]; then days=$((days + 1)); last_day="$day"; fi
  [ "$days" -le "$KEEP_DAYS" ] && continue
  if [ "$month" != "$last_month" ] && [ "$months" -lt "$KEEP_MONTHS" ]; then
    last_month="$month"; months=$((months + 1)); continue
  fi
  log "poda: removendo $name"
  rm -rf -- "$d"
done
