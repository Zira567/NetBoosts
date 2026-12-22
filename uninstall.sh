#!/system/bin/sh
MODDIR=${0%/*}
STATE_DIR="$MODDIR"

. "$MODDIR/backup.sh"

KNOWN_SYSCTLS="net.ipv4.tcp_congestion_control
net.ipv4.tcp_window_scaling
net.ipv4.tcp_sack
net.ipv4.tcp_fastopen
net.ipv4.tcp_timestamps
net.ipv4.tcp_mtu_probing
net.ipv4.tcp_ecn
net.ipv4.tcp_retries1
net.ipv4.tcp_retries2
net.ipv4.tcp_keepalive_time
net.ipv4.tcp_keepalive_intvl
net.ipv4.tcp_keepalive_probes
net.ipv4.tcp_rmem
net.ipv4.tcp_wmem"

restore

for KEY in $KNOWN_SYSCTLS; do
  has_backup "$KEY" || echo "[NetBoost] Sin respaldo original para $KEY; no se restaura."
done

if ! restore_dns; then
  echo "[NetBoost] Sin respaldo original de DNS; no se restaura."
fi

rm -rf "$STATE_DIR"
