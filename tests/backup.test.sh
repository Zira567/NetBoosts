#!/usr/bin/bash
set -eu

ROOT_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
TMP_DIR=$(mktemp -d)
trap 'rm -rf "$TMP_DIR"' EXIT

cp "$ROOT_DIR/backup.sh" "$TMP_DIR/backup.sh"
STATE_DIR="$TMP_DIR"
export MOCK_STATE_DIR="$TMP_DIR"

printf 'net.ipv4.tcp_window_scaling=1\nnet.ipv4.tcp_sack=1\nnet.ipv4.tcp_keepalive_time=7200\n' > "$TMP_DIR/sysctl.state"
printf 'private_dns_mode=hostname\nprivate_dns_specifier=dns.google\n' > "$TMP_DIR/dns.state"

cat > "$TMP_DIR/sysctl" <<'MOCK'
#!/usr/bin/bash
set -eu
if [ "${1:-}" = "-n" ]; then
  KEY="${2:-}"
  VALUE=$(grep "^${KEY}=" "$MOCK_STATE_DIR/sysctl.state" 2>/dev/null | head -1 | cut -d= -f2-)
  [ -n "$VALUE" ] || exit 1
  echo "$VALUE"
elif [ "${1:-}" = "-w" ]; then
  KEY_VALUE="${2:-}"
  KEY=${KEY_VALUE%%=*}
  VALUE=${KEY_VALUE#*=}
  grep -q "^${KEY}=" "$MOCK_STATE_DIR/sysctl.state" || exit 1
  grep -v "^${KEY}=" "$MOCK_STATE_DIR/sysctl.state" > "$MOCK_STATE_DIR/sysctl.state.tmp"
  mv "$MOCK_STATE_DIR/sysctl.state.tmp" "$MOCK_STATE_DIR/sysctl.state"
  printf '%s=%s\n' "$KEY" "$VALUE" >> "$MOCK_STATE_DIR/sysctl.state"
  echo "$KEY = $VALUE"
else
  exit 1
fi
MOCK

cat > "$TMP_DIR/settings" <<'MOCK'
#!/usr/bin/bash
set -eu
if [ "${1:-}" = "get" ]; then
  case "${3:-}" in
    private_dns_mode) grep '^private_dns_mode=' "$MOCK_STATE_DIR/dns.state" | cut -d= -f2- ;;
    private_dns_specifier) grep '^private_dns_specifier=' "$MOCK_STATE_DIR/dns.state" | cut -d= -f2- ;;
  esac
elif [ "${1:-}" = "put" ]; then
  case "${3:-}" in
    private_dns_mode)
      grep -v '^private_dns_mode=' "$MOCK_STATE_DIR/dns.state" > "$MOCK_STATE_DIR/dns.state.tmp"
      mv "$MOCK_STATE_DIR/dns.state.tmp" "$MOCK_STATE_DIR/dns.state"
      printf 'private_dns_mode=%s\n' "${4:-}" >> "$MOCK_STATE_DIR/dns.state"
      ;;
    private_dns_specifier)
      grep -v '^private_dns_specifier=' "$MOCK_STATE_DIR/dns.state" > "$MOCK_STATE_DIR/dns.state.tmp"
      mv "$MOCK_STATE_DIR/dns.state.tmp" "$MOCK_STATE_DIR/dns.state"
      printf 'private_dns_specifier=%s\n' "${4:-}" >> "$MOCK_STATE_DIR/dns.state"
      ;;
  esac
elif [ "${1:-}" = "delete" ]; then
  case "${3:-}" in
    private_dns_mode)
      grep -v '^private_dns_mode=' "$MOCK_STATE_DIR/dns.state" > "$MOCK_STATE_DIR/dns.state.tmp"
      mv "$MOCK_STATE_DIR/dns.state.tmp" "$MOCK_STATE_DIR/dns.state"
      printf 'private_dns_mode=null\n' >> "$MOCK_STATE_DIR/dns.state"
      ;;
    private_dns_specifier)
      grep -v '^private_dns_specifier=' "$MOCK_STATE_DIR/dns.state" > "$MOCK_STATE_DIR/dns.state.tmp"
      mv "$MOCK_STATE_DIR/dns.state.tmp" "$MOCK_STATE_DIR/dns.state"
      printf 'private_dns_specifier=null\n' >> "$MOCK_STATE_DIR/dns.state"
      ;;
  esac
fi
MOCK

chmod +x "$TMP_DIR/sysctl" "$TMP_DIR/settings"
export PATH="$TMP_DIR:$PATH"

run_backup() {
  (cd "$TMP_DIR" && sh "$TMP_DIR/backup.sh" "$@")
}

run_backup ensure net.ipv4.tcp_window_scaling
grep -qx 'net\.ipv4\.tcp_window_scaling=1' "$TMP_DIR/sysctl_backup.state"

run_backup ensure net.ipv4.tcp_window_scaling
count=$(grep -c '^net\.ipv4\.tcp_window_scaling=' "$TMP_DIR/sysctl_backup.state")
test "$count" -eq 1

run_backup ensure 'net.ipv4.tcp_window_scaling;rm'
test "$(grep -c ';' "$TMP_DIR/sysctl_backup.state" || true)" -eq 0

sysctl -w net.ipv4.tcp_window_scaling=0
grep -qx 'net\.ipv4\.tcp_window_scaling=0' "$TMP_DIR/sysctl.state"
run_backup restore
grep -qx 'net\.ipv4\.tcp_window_scaling=1' "$TMP_DIR/sysctl.state"

run_backup ensure_dns
grep -qx 'private_dns_mode=hostname' "$TMP_DIR/dns_backup.state"
grep -qx 'private_dns_specifier=dns.google' "$TMP_DIR/dns_backup.state"

cd "$TMP_DIR"
sh ./backup.sh restore_dns
grep -qx 'private_dns_mode=hostname' "$TMP_DIR/dns.state"
grep -qx 'private_dns_specifier=dns.google' "$TMP_DIR/dns.state"

settings put global private_dns_mode off
settings put global private_dns_specifier off.example
sh ./backup.sh restore_dns
grep -qx 'private_dns_mode=hostname' "$TMP_DIR/dns.state"
grep -qx 'private_dns_specifier=dns.google' "$TMP_DIR/dns.state"

printf 'shell backup tests passed\n'
