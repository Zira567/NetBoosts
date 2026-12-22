#!/system/bin/sh
MODDIR=${0%/*}
STATE_DIR="$MODDIR"

. "$MODDIR/backup.sh"

until [ "$(getprop sys.boot_completed)" = "1" ]; do
  sleep 2
done

if [ -f "$STATE_DIR/dns.state" ]; then
  HOST=$(cat "$STATE_DIR/dns.state")
  if [ "$HOST" = "off" ]; then
    settings put global private_dns_mode off
  else
    settings put global private_dns_mode hostname
    settings put global private_dns_specifier "$HOST"
  fi
fi

prepare_cc() {
  local VALUE="$1"
  modprobe "tcp_${VALUE}" 2>/dev/null || \
    insmod "/system/lib/modules/tcp_${VALUE}.ko" 2>/dev/null || \
    insmod "/vendor/lib/modules/tcp_${VALUE}.ko" 2>/dev/null || \
    insmod "/vendor_dlkm/lib/modules/tcp_${VALUE}.ko" 2>/dev/null || \
    insmod "/system_dlkm/lib/modules/tcp_${VALUE}.ko" 2>/dev/null || \
    for p in "/vendor_dlkm/lib/modules/"*/"tcp_${VALUE}.ko" \
             "/system_dlkm/lib/modules/"*/"tcp_${VALUE}.ko" \
             "/lib/modules/"*/"tcp_${VALUE}.ko"; do
      [ -e "$p" ] && { insmod "$p" 2>/dev/null && break; }
    done || true
  local AVAILABLE_CC
  AVAILABLE_CC=$(cat /proc/sys/net/ipv4/tcp_available_congestion_control 2>/dev/null)
  case " $(cat /proc/sys/net/ipv4/tcp_allowed_congestion_control 2>/dev/null) " in
    *" $VALUE "*) : ;;
    *) [ -n "$AVAILABLE_CC" ] && apply_sysctl net.ipv4.tcp_allowed_congestion_control "$AVAILABLE_CC" ;;
  esac
}

if [ -f "$STATE_DIR/tcp.state" ]; then
  if grep -q '^preset=' "$STATE_DIR/tcp.state"; then
    while IFS='=' read -r KEY VALUE; do
      [ -n "$KEY" ] || continue
      [ "$KEY" = "preset" ] && continue
      if [ "$KEY" = "net.ipv4.tcp_congestion_control" ]; then
        prepare_cc "$VALUE"
      fi
      apply_sysctl "$KEY" "$VALUE"
    done < "$STATE_DIR/tcp.state"
  else
    PRESET=$(head -n 1 "$STATE_DIR/tcp.state" | tr -d '[:space:]')
    case "$PRESET" in
      balanced|conservative) PREF="cubic" ;;
      aggressive|gaming) PREF="bbr" ;;
      *) PREF="" ;;
    esac
    if [ -n "$PREF" ]; then
      AVAILABLE_CC=$(cat /proc/sys/net/ipv4/tcp_available_congestion_control 2>/dev/null)
      ALLOWED_CC=$(cat /proc/sys/net/ipv4/tcp_allowed_congestion_control 2>/dev/null)
      if [ -n "$ALLOWED_CC" ]; then
        case " $ALLOWED_CC " in
          *" $PREF "*) CC="$PREF" ;;
          *) CC="cubic" ;;
        esac
      else
        case " $AVAILABLE_CC " in
          *" $PREF "*) CC="$PREF" ;;
          *) CC="cubic" ;;
        esac
      fi
      EXTRA=""
      [ "$PRESET" = "aggressive" ] || [ "$PRESET" = "gaming" ] && EXTRA="net.ipv4.tcp_fastopen=3"
      prepare_cc "$CC"
      CC_OK=0
      apply_sysctl net.ipv4.tcp_congestion_control "$CC" && CC_OK=1
      apply_sysctl net.ipv4.tcp_window_scaling 1
      apply_sysctl net.ipv4.tcp_sack 1
      [ -n "$EXTRA" ] && apply_sysctl "${EXTRA%%=*}" "${EXTRA#*=}"
      if [ "$CC_OK" = "1" ]; then
        printf 'preset=%s\n%s=%s\nnet.ipv4.tcp_window_scaling=1\nnet.ipv4.tcp_sack=1\n%s\n' \
          "$PRESET" \
          net.ipv4.tcp_congestion_control "$CC" \
          "$EXTRA" > "$STATE_DIR/.tcp_state.tmp" && \
          mv -f "$STATE_DIR/.tcp_state.tmp" "$STATE_DIR/tcp.state"
      fi
    fi
  fi
fi

if [ -f "$STATE_DIR/tcp_advanced.state" ]; then
  while IFS='=' read -r KEY VALUE; do
    if [ "$KEY" = "net.ipv4.tcp_congestion_control" ]; then
      prepare_cc "$VALUE"
    fi
    apply_sysctl "$KEY" "$VALUE"
  done < "$STATE_DIR/tcp_advanced.state"
fi
