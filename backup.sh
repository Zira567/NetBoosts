#!/system/bin/sh
STATE_DIR=${0%/*}
BACKUP_FILE="$STATE_DIR/sysctl_backup.state"
DNS_BACKUP_FILE="$STATE_DIR/dns_backup.state"

ensure() {
  local KEY VALUE
  KEY="$1"
  [ -n "$KEY" ] || return 0
  printf '%s' "$KEY" | grep -Eq '^[a-z0-9_.-]{1,64}$' || return 0
  mkdir -p "$STATE_DIR"
  [ -f "$BACKUP_FILE" ] || : > "$BACKUP_FILE"
  grep -q "^${KEY}=" "$BACKUP_FILE" 2>/dev/null && return 0
  VALUE=$(sysctl -n "$KEY" 2>/dev/null)
  [ -n "$VALUE" ] || return 0
  printf '%s=%s\n' "$KEY" "$VALUE" >> "$BACKUP_FILE"
}

ensure_dns() {
  local MODE SPEC
  mkdir -p "$STATE_DIR"
  [ -f "$DNS_BACKUP_FILE" ] || : > "$DNS_BACKUP_FILE"
  grep -q '^private_dns_mode=' "$DNS_BACKUP_FILE" 2>/dev/null && return 0
  MODE=$(settings get global private_dns_mode 2>/dev/null) || MODE=""
  SPEC=$(settings get global private_dns_specifier 2>/dev/null) || SPEC=""
  [ -n "$MODE" ] || [ -n "$SPEC" ] || return 0
  printf 'private_dns_mode=%s\nprivate_dns_specifier=%s\n' "${MODE:-null}" "${SPEC:-null}" >> "$DNS_BACKUP_FILE"
}

restore_dns() {
  local MODE SPEC
  [ -f "$DNS_BACKUP_FILE" ] || return 1
  MODE=$(grep '^private_dns_mode=' "$DNS_BACKUP_FILE" 2>/dev/null | head -1 | cut -d= -f2-)
  SPEC=$(grep '^private_dns_specifier=' "$DNS_BACKUP_FILE" 2>/dev/null | head -1 | cut -d= -f2-)
  case "$MODE" in
    null) settings delete global private_dns_mode 2>/dev/null ;;
    opportunistic|hostname|off) settings put global private_dns_mode "$MODE" ;;
    *)
      echo "[NetBoost] private_dns_mode original inválido ($MODE); omitido." ;;
  esac
  case "$SPEC" in
    null) settings delete global private_dns_specifier 2>/dev/null ;;
    "")
      echo "[NetBoost] private_dns_specifier original no respaldado; omitido." ;;
    *[!A-Za-z0-9.-]*)
      echo "[NetBoost] private_dns_specifier original inválido ($SPEC); omitido." ;;
    *)
      settings put global private_dns_specifier "$SPEC" ;;
  esac
  return 0
}

apply_sysctl() {
  local KEY VALUE
  KEY="$1"
  VALUE="$2"
  printf '%s' "$KEY" | grep -Eq '^[a-z0-9_.-]{1,64}$' || return 1
  printf '%s' "$VALUE" | grep -Eq '^[A-Za-z0-9 _.,+-]{1,128}$' || return 1
  ensure "$KEY"
  sysctl -w "$KEY=$VALUE"
}

restore() {
  local KEY VALUE
  [ -f "$BACKUP_FILE" ] || return 0
  while IFS='=' read -r KEY VALUE; do
    printf '%s' "$KEY" | grep -Eq '^[a-z0-9_.-]{1,64}$' || continue
    printf '%s' "$VALUE" | grep -Eq '^[A-Za-z0-9 _.,+-]{1,128}$' || continue
    sysctl -w "$KEY=$VALUE" 2>/dev/null
  done < "$BACKUP_FILE"
}

has_backup() {
  local KEY
  KEY="$1"
  [ -f "$BACKUP_FILE" ] || return 1
  grep -q "^${KEY}=" "$BACKUP_FILE" 2>/dev/null
}

if [ "$(basename "$0")" = "backup.sh" ]; then
  case "${1:-}" in
    ensure) ensure "${2:-}" ;;
    restore) restore ;;
    has_backup) has_backup "${2:-}" ;;
    ensure_dns) ensure_dns ;;
    restore_dns) restore_dns ;;
  esac
fi
