#!/usr/bin/env python3
"""Apply URnetwork engine to the Narcic overlay (live-tested on R2S
2026-12-30, dashboard-v211). Run after .github/v111/patch_all.py:
    python3 .github/urnetwork/apply-patch.py overlay
The core binary itself is built by .github/workflows/urnetwork-build.yml
(Valid pinned sources); the image build must place it at
overlay/opt/narcic/urnetwork/urnetwork (linux/arm64, CGO_ENABLED=0).
Account/seed live only on the router under /etc/narcic/profiles/urnetwork.
"""
import pathlib, shutil, sys

overlay = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "overlay")
here = pathlib.Path(__file__).parent

def patch(path, pairs):
    s = path.read_text()
    for old, new in pairs:
        if new in s:
            continue
        assert old in s, f"{path}: anchor missing: {old[:80]}"
        s = s.replace(old, new, 1)
    path.write_text(s)

eng = overlay / "usr/sbin/narcic-engines"
if "start_urnetwork" not in eng.read_text():
    patch(eng, [
        ("valid_engine(){ case \"$1\" in lantern|",
         "valid_engine(){ case \"$1\" in urnetwork|lantern|"),
        ("    lantern) : ;;",
         "    urnetwork) grep -qE '^country=(best|[a-z][a-z])$' \"$_src\" || "
         "{ echo \"URnetwork: country=best یا کد کشور لازم است\"; return 1; };;\n"
         "    lantern) : ;;"),
        ("stop_all_engines(){\n",
         "stop_all_engines(){\n  ur_stop 2>/dev/null\n"),
        ("  start-lantern) start_lantern;;",
         "  start-lantern) start_lantern;;\n"
         "  start-urnetwork) start_urnetwork;;\n"
         "  stop-urnetwork) ur_stop; echo stopped;;\n"
         "  urnetwork-create) ur_create;;\n"
         "  urnetwork-restore) ur_restore;;\n"
         "  urnetwork-status) ur_status;;\n"
         "  urnetwork-balance) ur_balance;;\n"
         "  urnetwork-locations) ur_locations;;\n"
         "  urnetwork-seed) ur_seed_show;;"),
    ])
    s = eng.read_text()
    append = (here / "ur-engines-append.sh").read_text()
    marker = '\ncase "$1" in\n  save)'
    assert marker in s
    eng.write_text(s.replace(marker, "\n" + append + marker, 1))

ctl = overlay / "usr/sbin/narcic-ctl"
if "shield-connect-urnetwork" not in ctl.read_text():
    patch(ctl, [
        ('dashboard_engine(){ _e=$(uci_get dashboard_engine); case "$_e" in xray|',
         'dashboard_engine(){ _e=$(uci_get dashboard_engine); case "$_e" in urnetwork|xray|'),
        ("case \"$_p\" in 1818|1819|1822|1823|10940|10970)",
         "case \"$_p\" in 1818|1819|1822|1823|10930|10940|10970)"),
        ("connected_any(){ connected || xray_connected || ff_connected; }",
         "extra_connected(){ [ -s /tmp/narcic/active-engine ] && "
         "[ -s /tmp/narcic/active-socks-port ] && netstat -lnt 2>/dev/null | "
         "grep -q \"127.0.0.1:$(cat /tmp/narcic/active-socks-port)\"; }\n"
         "connected_any(){ connected || xray_connected || ff_connected || extra_connected; }"),
        ("  ff_power_off\n",
         "  ff_power_off\n"
         "  /usr/sbin/narcic-engines stop-urnetwork >/dev/null 2>&1\n"
         "  rm -f /tmp/narcic/active-engine\n"),
        ("  lantern|geph|outline|amneziawg|openconnect|ikev2)",
         "  urnetwork|lantern|geph|outline|amneziawg|openconnect|ikev2)"),
        ('_eng="$1"; case "$_eng" in xray|',
         '_eng="$1"; case "$_eng" in urnetwork|xray|'),
        ('elif [ "$_eng" = lantern ]',
         'elif [ "$_eng" = urnetwork ] || [ "$_eng" = lantern ]'),
        ("      geph|urnetwork|tunnelbear|outline)",
         "      urnetwork) shield_connect urnetwork && return 0 ;;\n"
         "      geph|tunnelbear|outline)"),
        ("case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox|lantern|"
         "nordvpn|amneziawg|anytls|xhttp-reality|geph|proton|outline|openconnect|ikev2) "
         ";; urnetwork|tunnelbear)",
         "case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox|urnetwork|lantern|"
         "nordvpn|amneziawg|anytls|xhttp-reality|geph|proton|outline|openconnect|ikev2) "
         ";; tunnelbear)"),
        (" shield-connect-lantern) shield_connect lantern ;;",
         " shield-connect-lantern) shield_connect lantern ;;\n"
         " shield-connect-urnetwork) shield_connect urnetwork ;;"),
        ("case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox|lantern|"
         "nordvpn|amneziawg|anytls|xhttp-reality|geph|proton|outline|openconnect|ikev2) shield_connect",
         "case \"$_eng\" in aether|xray|windscribe|tor|psiphon|auto|firefox|urnetwork|lantern|"
         "nordvpn|amneziawg|anytls|xhttp-reality|geph|proton|outline|openconnect|ikev2) shield_connect"),
        ("dashboard_engine) case \"$3\" in aether|xray|windscribe|tor|psiphon|auto|geph|"
         "firefox|urnetwork|tunnelbear|outline)",
         "dashboard_engine) case \"$3\" in aether|xray|windscribe|tor|psiphon|auto|geph|"
         "firefox|urnetwork|tunnelbear|outline|lantern|nordvpn|amneziawg|anytls|"
         "xhttp-reality|proton|openconnect|ikev2)"),
        ("  lantern-servers) /usr/sbin/narcic-engines lantern-servers ;;",
         "  lantern-servers) /usr/sbin/narcic-engines lantern-servers ;;\n"
         "  urnetwork-create) [ \"$2\" = terms-accepted ] || "
         "{ echo \"اول قوانین URnetwork را در پنل بپذیرید\"; exit 1; }; "
         "/usr/sbin/narcic-engines urnetwork-create ;;\n"
         "  urnetwork-restore) /usr/sbin/narcic-engines urnetwork-restore ;;\n"
         "  urnetwork-status) /usr/sbin/narcic-engines urnetwork-status ;;\n"
         "  urnetwork-balance) /usr/sbin/narcic-engines urnetwork-balance ;;\n"
         "  urnetwork-locations) /usr/sbin/narcic-engines urnetwork-locations ;;\n"
         "  urnetwork-seed) /usr/sbin/narcic-engines urnetwork-seed ;;"),
        ('if [ -s /tmp/narcic/wg-active ]; then eng=wireguard; prof=$(cat /tmp/narcic/wg-active); [ -n "$ex" ] && en=1; fi',
         'if [ -s /tmp/narcic/wg-active ]; then eng=wireguard; prof=$(cat /tmp/narcic/wg-active); [ -n "$ex" ] && en=1; fi; '
         'if [ -s /tmp/narcic/active-engine ] && extra_connected; then eng=$(cat /tmp/narcic/active-engine); prof=$eng; [ -n "$ex" ] && en=1; fi'),
    ])

# Panel: dashboard-v211 = current dashboard (v210 live / v208 in repo
# after patch_all renames menu to v210) + URnetwork row/settings append.
view = overlay / "www/luci-static/resources/view/narcic"
src = None
for name in ("dashboard-v210.js", "dashboard-v208.js"):
    if (view / name).exists():
        src = view / name
        break
assert src, "dashboard js not found in overlay"
dst = view / "dashboard-v211.js"
shutil.copyfile(src, dst)
with dst.open("a") as f:
    f.write((here / "ur-panel-append.js").read_text())
menu = overlay / "usr/share/luci/menu.d/luci-app-narcic.json"
s = menu.read_text()
for old in ("dashboard-v210", "dashboard-v208"):
    s = s.replace(old, "dashboard-v211")
menu.write_text(s)
print("URNETWORK_PATCH_OK")
