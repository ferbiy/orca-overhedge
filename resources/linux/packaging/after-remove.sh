#!/bin/bash
# Remove only our install-owned symlink; preserve any unrelated /usr/bin/orca-ide.
set -e

# RPM passes an instance count; dpkg passes the package lifecycle action.
case "${1-}" in
  0 | remove | purge) ;;
  *) exit 0 ;;
esac

# Overhedge: drop the AppArmor profile after-install.sh installed (ours only: it names orca-ide).
apparmor_dst="/etc/apparmor.d/orca-ide"
if [ -f "$apparmor_dst" ] && [ ! -L "$apparmor_dst" ] &&
  grep -q '^profile "\?orca-ide"\? ' "$apparmor_dst" 2>/dev/null; then
  if command -v apparmor_parser >/dev/null 2>&1 && [ -d /sys/kernel/security/apparmor ]; then
    apparmor_parser -R "$apparmor_dst" >/dev/null 2>&1 || true
  fi
  rm -f -- "$apparmor_dst" "/var/cache/apparmor/"*/orca-ide 2>/dev/null || true
fi

link="/usr/bin/orca-ide"

if [ -L "$link" ]; then
  target="$(readlink "$link" || true)"
  case "$target" in
    /opt/Orca/*|/opt/orca-ide/*|/opt/orca/*)
      rm -f "$link"
      ;;
  esac
fi

exit 0
