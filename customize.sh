#!/system/bin/sh
MODDIR=${0%/*}

ui_print "- Instalando NetBoost v2.5.2"

chmod 0755 "$MODDIR/service.sh" "$MODDIR/uninstall.sh" "$MODDIR/backup.sh" 2>/dev/null

if command -v set_perm_recursive >/dev/null 2>&1; then
  set_perm_recursive "$MODDIR/webroot" 0 0 0755 0644 2>/dev/null
fi
