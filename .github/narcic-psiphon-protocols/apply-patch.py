#!/usr/bin/env python3
"""Patch narcic-ctl (v1.0.110) for Psiphon per Valid's NarcicGateway source
+ AnyTLS in the Xray generator. Idempotent; fails loudly if an anchor moved.

Psiphon (PsiphonServerList.kt / AetherCommands.kt / fetch-psiphon-servers.sh):
  * --psiphon-server-entries <unpacked entries> when psiphonBundledList
    (uci aether_psiphon_bundled, default 1 like AetherProfile) and a verified
    list exists; flag dropped when there is none (withShippedList null case),
    so the core fetches its own. Preserved copy
    /etc/narcic/psiphon/psiphon_servers.dat wins over the shipped
    /usr/share/narcic/psiphon_servers.dat (filesDir before assets).
    Verification/unpack/keep-previous is done by /usr/bin/narcic-psiphon-list
    (exact port of PsiphonServerList.unpack/entriesFile).
  * Connected for chain/only requires the core's 'psiphon is ready' word
    (AetherCommands.PSIPHON_READY / readyNeedsWord) AND a real SOCKS trace
    answer; the SOCKS greeting alone says nothing.
  * No fixed 180s cap for Psiphon: wait while the core lives (Valid checks
    every 300ms while the core lives; router polls every 2s), honest elapsed
    logged. Tor-only keeps its 240s budget. Manual disconnect kills the core,
    which ends the wait.
  * /etc/narcic/psiphon/ added to the sysupgrade preserve list so the dat +
    unpacked healthy entries survive online update.

AnyTLS: xray_gen_config settings {address,port,password} (patterniha
Xray-core v26.12.27 protocol "anytls", verified by config test in the
workflow), subscription extract + redact recognise anytls://.
XHTTP+REALITY already generatable (network=xhttp, security=reality);
workflow config-tests it against the exact core.
"""
import sys

path = sys.argv[1]
s = open(path).read()
orig = s

def rep(old, new, name):
    global s
    if new in s:
        print("already:", name); return
    assert old in s, "ANCHOR MISSING: " + name
    s = s.replace(old, new, 1)
    print("patched:", name)

# --- 1. psiphon_entries_file() helper, after psiphon_overlay_write ---
anchor = 'wan_ip(){'
helper = '''# Psiphon bundled server list, exactly NarcicGateway PsiphonServerList.kt +
# AetherCommands.withShippedList: psiphonBundledList default true; the
# preserved copy in $BASE/psiphon/psiphon_servers.dat (filesDir) wins over
# the shipped /usr/share/narcic/psiphon_servers.dat (APK assets). The helper
# verifies the signed dat (zlib/JSON/key-digest/RSA-SHA256) and unpacks it
# once per dat version; a corrupt/foreign list is never handed to the core
# and the previously unpacked healthy entries stay. Echoes the entries path,
# or nothing when there is no usable list (flag dropped, core fetches its own).
psiphon_entries_file(){
  [ "$(uci_get aether_psiphon_bundled)" = 0 ] && { log_add INFO chain "psiphon bundled list off (psiphonBundledList=false); no --psiphon-server-entries, Psiphon fetches its own"; return 0; }
  _dat=""
  if [ -f "$BASE/psiphon/psiphon_servers.dat" ]; then _dat="$BASE/psiphon/psiphon_servers.dat"
  elif [ -f /usr/share/narcic/psiphon_servers.dat ]; then _dat=/usr/share/narcic/psiphon_servers.dat; fi
  [ -n "$_dat" ] || { log_add WARN chain "no Psiphon server list is bundled; Psiphon fetches its own"; return 0; }
  [ -x /usr/bin/narcic-psiphon-list ] || { log_add WARN chain "narcic-psiphon-list helper missing; bundled Psiphon list not handed to core unverified"; return 0; }
  mkdir -p "$BASE/psiphon"
  _ent=$(/usr/bin/narcic-psiphon-list "$_dat" "$BASE/psiphon" 2>/tmp/narcic/psiphon-list.err)
  if [ -n "$_ent" ] && [ -s "$_ent" ]; then
    log_add INFO chain "psiphon server entries verified+unpacked from $_dat entries=$(grep -c . "$_ent" 2>/dev/null) -> $_ent"
    printf '%s' "$_ent"
  else
    log_add WARN chain "the Psiphon server list is not usable ($(cat /tmp/narcic/psiphon-list.err 2>/dev/null)); no --psiphon-server-entries"
  fi
}
wan_ip(){'''
rep(anchor, helper, "psiphon_entries_file")

# --- 2. pass --psiphon-server-entries in try_aether psiphon flags ---
rep(
    '''      set -- "$@" --psiphon-mode "$psi_conn" --psiphon-bin /usr/bin/pt/psiphon-tunnel-core --psiphon-dir "$BASE/psiphon"''',
    '''      set -- "$@" --psiphon-mode "$psi_conn" --psiphon-bin /usr/bin/pt/psiphon-tunnel-core --psiphon-dir "$BASE/psiphon"
      _psi_entries=$(psiphon_entries_file)
      [ -n "$_psi_entries" ] && set -- "$@" --psiphon-server-entries "$_psi_entries"''',
    "psiphon-server-entries flag")

# --- 3. carrier wait: no 180s cap for Psiphon, ready-word gate ---
rep(
    '''    _carrier=0; [ "$psi_mode" != off ] && _carrier=1; [ "$tor_mode" != off ] && _carrier=1
    if [ $_carrier = 1 ]; then
      _need=180; [ "$tor_mode" != off ] && _need=240
      [ "$wait_s" -lt "$_need" ] && wait_s=$_need
      log_add INFO chain "carrier wait: mode=$lbl psiphon=$psi_mode tor=$tor_mode real_wait=${wait_s}s (no 3-trace early kill for carriers)"
    fi
    ex=""; exloc=""; ir_rejects=0; i=0; _trace_fails=0; _t0=$(date +%s); _deadline=$((_t0+wait_s))
    while [ "$(date +%s)" -lt "$_deadline" ]; do''',
    '''    _carrier=0; [ "$psi_mode" != off ] && _carrier=1; [ "$tor_mode" != off ] && _carrier=1
    # NarcicGateway AetherCommands.readyNeedsWord: chain/only listener is
    # Psiphon's; it answers the SOCKS greeting before it has a tunnel, so
    # readiness needs the core's 'psiphon is ready' word AND a real SOCKS
    # answer. No fixed cap while the core lives (Valid: check while core
    # lives, no 180s); Tor-only keeps its bounded budget.
    _psi_ready_need=0; case "$psi_mode" in chain|only) _psi_ready_need=1;; esac
    _psi_no_cap=0; [ "$psi_mode" != off ] && _psi_no_cap=1
    if [ $_carrier = 1 ]; then
      if [ $_psi_no_cap = 1 ]; then
        log_add INFO chain "carrier wait: mode=$lbl psiphon=$psi_mode tor=$tor_mode no fixed cap while core lives (no 180s kill, ready_word_needed=$_psi_ready_need)"
      else
        _need=240; [ "$wait_s" -lt "$_need" ] && wait_s=$_need
        log_add INFO chain "carrier wait: mode=$lbl psiphon=$psi_mode tor=$tor_mode real_wait=${wait_s}s (no 3-trace early kill for carriers)"
      fi
    fi
    ex=""; exloc=""; ir_rejects=0; i=0; _trace_fails=0; _t0=$(date +%s); _deadline=$((_t0+wait_s)); _psi_ready=0; _wait_log_t=0
    while :; do
      if [ $_psi_no_cap = 0 ] && [ "$(date +%s)" -ge "$_deadline" ]; then break; fi
      if [ $_carrier = 1 ] && ! kill -0 "$(cat /tmp/narcic/aether.pid 2>/dev/null)" 2>/dev/null; then
        log_add WARN chain "mode=$lbl carrier core exited while waiting after $(( $(date +%s) - _t0 ))s (psiphon=$psi_mode tor=$tor_mode ready=$_psi_ready)"; break
      fi
      if [ $_psi_ready_need = 1 ] && [ $_psi_ready = 0 ] && tail -n +"$((_logmark+1))" "$LOGF" 2>/dev/null | grep -q 'psiphon is ready'; then
        _psi_ready=1; log_add INFO chain "psiphon is ready seen after $(( $(date +%s) - _t0 ))s; now requiring real SOCKS traffic answer"
      fi
      _elapsed=$(( $(date +%s) - _t0 ))
      if [ $_psi_no_cap = 1 ] && [ $((_elapsed-_wait_log_t)) -ge 30 ]; then _wait_log_t=$_elapsed; log_add INFO chain "psiphon still establishing elapsed=${_elapsed}s ready=$_psi_ready (waiting while core lives, no cap; disconnect stops it)"; progress 50 "در حال اتصال؛ Psiphon در حال برقراری (${_elapsed} ثانیه)"; fi''',
    "carrier wait no-cap + ready gate")

# dead-gateway / IR fail-fast must not kill a Psiphon carrier hunt
rep(
    '''      _dead_n=$(tail -n +"$((_logmark+1))" "$LOGF" 2>/dev/null | grep -cE 'tunnel (exited|failed) before validation|Connection refused' || true)
      if [ "${_dead_n:-0}" -ge 2 ]; then''',
    '''      _dead_n=$(tail -n +"$((_logmark+1))" "$LOGF" 2>/dev/null | grep -cE 'tunnel (exited|failed) before validation|Connection refused' || true)
      if [ $_psi_no_cap = 0 ] && [ "${_dead_n:-0}" -ge 2 ]; then''',
    "dead-gateway fail-fast not for psiphon")

rep(
    '''      if port_open; then
        trace=$(curl -s --max-time 6 --socks5-hostname 127.0.0.1:1819 https://www.cloudflare.com/cdn-cgi/trace 2>/dev/null)''',
    '''      if port_open && { [ $_psi_ready_need = 0 ] || [ $_psi_ready = 1 ]; }; then
        trace=$(curl -s --max-time 6 --socks5-hostname 127.0.0.1:1819 https://www.cloudflare.com/cdn-cgi/trace 2>/dev/null)''',
    "SOCKS trace only after psiphon ready")

rep(
    '''      log_add WARN aether "mode=$lbl no verified exit after $(( $(date +%s) - _t0 ))s real elapsed (wait budget ${wait_s}s, trace_fails=${_trace_fails:-0}, ir_rejects=${ir_rejects:-0}); stopping core (no loop left running)"''',
    '''      log_add WARN aether "mode=$lbl no verified exit after $(( $(date +%s) - _t0 ))s real elapsed (psiphon=$psi_mode ready=$_psi_ready no_cap=$_psi_no_cap trace_fails=${_trace_fails:-0}, ir_rejects=${ir_rejects:-0}); stopping core (no loop left running)"''',
    "honest failure log")

# --- 4. preserve /etc/narcic/psiphon/ across online update ---
rep(
    "printf '/etc/config/narcic\\n/etc/narcic/aether-keys/\\n/etc/narcic/profiles/\\n",
    "printf '/etc/config/narcic\\n/etc/narcic/aether-keys/\\n/etc/narcic/psiphon/\\n/etc/narcic/profiles/\\n",
    "sysupgrade preserve psiphon dir")
rep(
    "sed -i '\\#^/etc/narcic/tailscale/$#d;",
    "sed -i '\\#^/etc/narcic/psiphon/$#d; \\#^/etc/narcic/tailscale/$#d;",
    "sysupgrade preserve dedupe psiphon")

# --- 5. AnyTLS via sing-box (patterniha Xray 26.12.27 has NO anytls
# outbound: "unknown config id: anytls", proven in workflow run; sing-box
# 1.13.21 on the modem DOES support anytls outbound, config-checked there).
# Separate process name sing-box-anytls so routing_up's `killall sing-box`
# (LAN routing instance) never kills the AnyTLS tunnel instance.
rep(
    "xray_connect(){",
    '''anytls_gen_config(){
  mkdir -p /tmp/narcic
  export AT_ADDRESS="$(uci_get xray_address)" AT_PORT="$(uci_get xray_port)" AT_PASSWORD="$(uci_get xray_userid)" \
    AT_SNI="$(uci_get xray_sni)" AT_INSECURE="$(uci_get xray_allow_insecure)" AT_ALPN="$(uci_get xray_alpn)" AT_FP="$(uci_get xray_fingerprint)"
  jq -n \'{
    log:{level:"warn",output:"/tmp/narcic/anytls.log",timestamp:true},
    inbounds:[{type:"socks",tag:"in",listen:"127.0.0.1",listen_port:1819}],
    outbounds:[{type:"anytls",tag:"proxy",server:env.AT_ADDRESS,
      server_port:(try (env.AT_PORT|tonumber) catch 443),password:env.AT_PASSWORD,
      tls:({enabled:true,server_name:(if env.AT_SNI!="" then env.AT_SNI else env.AT_ADDRESS end),
        insecure:(env.AT_INSECURE=="1"),
        alpn:(if env.AT_ALPN!="" then (env.AT_ALPN|split(",")) else null end),
        utls:(if env.AT_FP!="" then {enabled:true,fingerprint:env.AT_FP} else null end)}
        | with_entries(select(.value!=null)))}],
    route:{final:"proxy"}} \' > /tmp/narcic/anytls.json 2>/tmp/narcic/xray-gen.log
}
xray_connect(){''',
    "anytls sing-box config generator")
rep(
    '''  if ! xray_gen_config; then echo "Xray config generation failed: $(tail -n 2 /tmp/narcic/xray-gen.log)"; log_add ERROR xray "config generation failed"; return 1; fi
  if ! /usr/bin/xray run -test -c /tmp/narcic/xray.json >/tmp/narcic/xray-check.log 2>&1; then
    echo "Xray config rejected by core: $(grep -v \'(Warning)\' /tmp/narcic/xray-check.log | tail -n 3 | tr \'\\n\' \' \')"
    log_add ERROR xray "config rejected by patterniha core"
    return 1
  fi''',
    '''  _is_anytls=0; [ "$(uci_get xray_protocol)" = anytls ] && _is_anytls=1
  if [ $_is_anytls = 1 ]; then
    [ -x /usr/bin/sing-box ] || { echo "sing-box core missing for AnyTLS"; log_add ERROR xray "AnyTLS connect failed: sing-box missing"; return 1; }
    if ! anytls_gen_config; then echo "AnyTLS config generation failed"; log_add ERROR xray "AnyTLS config generation failed"; return 1; fi
    if ! sing-box check -c /tmp/narcic/anytls.json >/tmp/narcic/xray-check.log 2>&1; then
      echo "AnyTLS config rejected by sing-box: $(tail -n 3 /tmp/narcic/xray-check.log | tr \'\\n\' \' \')"
      log_add ERROR xray "AnyTLS config rejected by sing-box 1.13.21"
      return 1
    fi
    log_add INFO xray "AnyTLS via sing-box outbound (patterniha Xray 26.12.27 has no anytls outbound)"
  else
    if ! xray_gen_config; then echo "Xray config generation failed: $(tail -n 2 /tmp/narcic/xray-gen.log)"; log_add ERROR xray "config generation failed"; return 1; fi
    if ! /usr/bin/xray run -test -c /tmp/narcic/xray.json >/tmp/narcic/xray-check.log 2>&1; then
      echo "Xray config rejected by core: $(grep -v \'(Warning)\' /tmp/narcic/xray-check.log | tail -n 3 | tr \'\\n\' \' \')"
      log_add ERROR xray "config rejected by patterniha core"
      return 1
    fi
  fi''',
    "anytls connect branch check")
rep(
    '''  /usr/bin/xray run -c /tmp/narcic/xray.json >>/tmp/narcic/xray-run.log 2>&1 &
  echo $! >/tmp/narcic/xray.pid''',
    '''  if [ $_is_anytls = 1 ]; then
    ln -sf /usr/bin/sing-box /tmp/narcic/sing-box-anytls
    /tmp/narcic/sing-box-anytls run -c /tmp/narcic/anytls.json >>/tmp/narcic/xray-run.log 2>&1 &
  else
    /usr/bin/xray run -c /tmp/narcic/xray.json >>/tmp/narcic/xray-run.log 2>&1 &
  fi
  echo $! >/tmp/narcic/xray.pid''',
    "anytls launch separate sing-box name")
rep(
    "_re='^(vless|vmess|trojan|ss|shadowsocks|socks|socks5|http|hysteria2|hy2)://'",
    "_re='^(vless|vmess|trojan|ss|shadowsocks|socks|socks5|http|hysteria2|hy2|anytls)://'",
    "anytls subscription extract")
rep(
    "s#(vless|vmess|trojan|ss|hysteria2|hy2)://[^ ]+#",
    "s#(vless|vmess|trojan|ss|hysteria2|hy2|anytls)://[^ ]+#",
    "anytls redact")

open(path, "w").write(s)
print("OK patched", path)
