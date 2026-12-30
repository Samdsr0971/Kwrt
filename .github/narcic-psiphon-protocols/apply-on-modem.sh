#!/bin/sh
# Apply Psiphon/AnyTLS/AmneziaWG artifact on the R2S WITHOUT touching
# settings, Discord marked-UDP path, or Muse voice route2.
# Run on the modem (Bridge) with artifact files in /tmp/narcic-psiphon-pkg/:
#   narcic-ctl.patched  narcic-psiphon-list (arm64)  psiphon_servers.dat
#   [amneziawg-go] [awg]
# It does NOT disconnect/restart the running engine, does NOT write UCI,
# does NOT create a Release. Rollback: restore $BK/narcic-ctl.
set -e
PKG=${1:-/tmp/narcic-psiphon-pkg}
BK=/etc/narcic/backup/psiphon-protocols-$(date +%Y%m%d-%H%M%S)
mkdir -p "$BK" /etc/narcic/psiphon /usr/share/narcic /tmp/narcic
echo "backup=$BK"
cp -a /usr/sbin/narcic-ctl "$BK/narcic-ctl" 2>/dev/null || true
# settings fingerprint before (hash only, never printed values)
uci export narcic 2>/dev/null | sha256sum | cut -d' ' -f1 >"$BK/uci-narcic.sha256.before"
[ -f /etc/narcic/voice-direct-ws ] && echo route2_marker=present || echo route2_marker=absent
netstat -lnt 2>/dev/null | grep -q '127.0.0.1:1824' && echo route2_1824=listening || echo route2_1824=not-listening

sh -n "$PKG/narcic-ctl.patched"
install -m 0755 "$PKG/narcic-psiphon-list" /usr/bin/narcic-psiphon-list
# shipped list (assets equivalent); preserved copy, if the user placed one
# in /etc/narcic/psiphon/, still wins and is never overwritten here.
install -m 0644 "$PKG/psiphon_servers.dat" /usr/share/narcic/psiphon_servers.dat
# verify+unpack exactly like PsiphonServerList.entriesFile (keep-previous
# on any signature/format failure); fail the apply if no usable entries.
ENT=$(/usr/bin/narcic-psiphon-list /usr/share/narcic/psiphon_servers.dat /etc/narcic/psiphon)
test -s "$ENT"
echo "psiphon_entries=$ENT count=$(grep -c . "$ENT")"
grep -qx '/etc/narcic/psiphon/' /etc/sysupgrade.conf 2>/dev/null || echo '/etc/narcic/psiphon/' >>/etc/sysupgrade.conf

install -m 0755 "$PKG/narcic-ctl.patched" /usr/sbin/narcic-ctl
sh -n /usr/sbin/narcic-ctl
grep -q -- '--psiphon-server-entries' /usr/sbin/narcic-ctl
grep -q 'psiphon is ready' /usr/sbin/narcic-ctl
! grep -q '_need=180' /usr/sbin/narcic-ctl

# AmneziaWG userspace binaries: installed only, never started here.
[ -f "$PKG/amneziawg-go" ] && install -m 0755 "$PKG/amneziawg-go" /usr/bin/amneziawg-go && echo amneziawg_go=installed
[ -f "$PKG/awg" ] && install -m 0755 "$PKG/awg" /usr/bin/awg && echo awg=installed

uci export narcic 2>/dev/null | sha256sum | cut -d' ' -f1 >"$BK/uci-narcic.sha256.after"
if cmp -s "$BK/uci-narcic.sha256.before" "$BK/uci-narcic.sha256.after"; then
  echo settings=unchanged
else
  echo "settings=CHANGED (unexpected; investigate, backup in $BK)"; exit 1
fi
[ -f /etc/narcic/voice-direct-ws ] && echo route2_marker_after=present || echo route2_marker_after=absent
echo "APPLIED live files only; running engine/Discord/route2 untouched."
echo "Test when Reza says: Psiphon only, then Psiphon chain; Connected only after 'psiphon is ready' + real SOCKS exit/YouTube; no 180s kill."
echo "Rollback: cp $BK/narcic-ctl /usr/sbin/narcic-ctl && chmod 755 /usr/sbin/narcic-ctl"
