# --- URnetwork (Valid NarcicGateway UrnetworkController/UrnetworkSupport) ---
# Standalone core /opt/narcic/urnetwork/urnetwork (MLM wrapper over the
# urnetwork SDK, built linux/arm64 on GitHub Actions). Instant account:
# -create writes the JWT to account/jwt and prints the recovery seed;
# both live only on the router under profiles/urnetwork (600, preserved
# across sysupgrade). Run: -socks 127.0.0.1:10930 -memory 48 -control
# [-location <sdk.ConnectLocation JSON>] [-blocker]. Connected only
# after a provider joins the SDK window AND real traffic passes SOCKS5.
UR_BIN=/opt/narcic/urnetwork/urnetwork
[ -x "$UR_BIN" ] || UR_BIN=/usr/bin/urnetwork
ur_dir(){ echo "$PROF/urnetwork"; }
ur_jwt(){ echo "$PROF/urnetwork/account/jwt"; }
ur_seed_file(){ echo "$PROF/urnetwork/account/seed"; }
ur_dirs(){ mkdir -p "$PROF/urnetwork/account" "$PROF/urnetwork/api" "$PROF/urnetwork/run" "$TMP"
  chmod 700 "$PROF/urnetwork" "$PROF/urnetwork/account" "$PROF/urnetwork/api" "$PROF/urnetwork/run" 2>/dev/null; }
ur_dns(){
  _d=$(cat /tmp/resolv.conf.d/resolv.conf.auto /etc/resolv.conf 2>/dev/null \
    | awk '$1=="nameserver"{print $2}' \
    | grep -vE '^(127\.|100\.100\.100\.100|::1|fd|fe80)' \
    | awk '!seen[$0]++' | head -3 | tr '\n' ',' | sed 's/,$//')
  [ -n "$_d" ] || _d="8.8.8.8,1.1.1.1"
  echo "$_d"
}
ur_cfg(){ field "$1" "$(cfg_file urnetwork)"; }
ur_account_name(){
  [ -s "$(ur_jwt)" ] || return 0
  _p=$(cut -d. -f2 "$(ur_jwt)" 2>/dev/null | tr '_-' '/+')
  _m=$(( ${#_p} % 4 )); [ $_m -eq 2 ] && _p="${_p}=="; [ $_m -eq 3 ] && _p="${_p}="
  printf '%s' "$_p" | base64 -d 2>/dev/null | jq -r '.network_name // empty' 2>/dev/null
}
ur_err_text(){ # last [ur] error line of a once-run output file, seed-safe
  grep '^\[ur\] error ' "$1" 2>/dev/null | tail -1 | sed 's/^\[ur\] error //' | cut -c1-200
}
ur_run_once(){ # $@ = core job args; stdin from $UR_STDIN_FILE if set
  ur_dirs
  _out="$TMP/urnetwork-once.out"; : >"$_out"; chmod 600 "$_out"
  if [ -n "${UR_STDIN_FILE:-}" ] && [ -f "$UR_STDIN_FILE" ]; then
    timeout 100 env HOME="$PROF/urnetwork/api" TMPDIR="$TMP" "$UR_BIN" \
      -state "$PROF/urnetwork/api" -account "$(ur_jwt)" \
      -dns "$(ur_dns)" -country "" "$@" <"$UR_STDIN_FILE" >"$_out" 2>&1
  else
    timeout 100 env HOME="$PROF/urnetwork/api" TMPDIR="$TMP" "$UR_BIN" \
      -state "$PROF/urnetwork/api" -account "$(ur_jwt)" \
      -dns "$(ur_dns)" -country "" "$@" </dev/null >"$_out" 2>&1
  fi
  echo $?
}
ur_create(){
  [ -x "$UR_BIN" ] || { echo "URnetwork core missing / هسته URnetwork نیست"; return 1; }
  if [ -s "$(ur_jwt)" ]; then echo "حساب URnetwork از قبل روی مودم هست / account already on router"; return 0; fi
  _rc=$(ur_run_once -create)
  if [ ! -s "$(ur_jwt)" ]; then
    _e=$(ur_err_text "$TMP/urnetwork-once.out"); rm -f "$TMP/urnetwork-once.out"
    log_e ERROR "urnetwork account create failed rc=$_rc"
    echo "حساب ساخته نشد${_e:+: $_e}"; return 1
  fi
  chmod 600 "$(ur_jwt)"
  _seed=$(sed -n 's/^\[ur\] seed //p' "$TMP/urnetwork-once.out" | tail -1)
  rm -f "$TMP/urnetwork-once.out"
  if [ -n "$_seed" ]; then printf '%s' "$_seed" >"$(ur_seed_file)"; chmod 600 "$(ur_seed_file)"; fi
  log_e INFO "urnetwork instant account created on router (token/seed not logged)"
  echo "حساب رایگان URnetwork روی مودم ساخته شد (۳۰ گیگ روزانه)؛ عبارت بازیابی فقط روی مودم ذخیره شد"
}
ur_restore(){
  [ -x "$UR_BIN" ] || { echo "URnetwork core missing / هسته URnetwork نیست"; return 1; }
  _src=/tmp/narcic-urnetwork-seed.txt
  [ -s "$_src" ] || { echo "عبارت بازیابی خالی است"; return 1; }
  tr -s ' \t\r\n' ' ' <"$_src" | sed 's/^ //;s/ $//' >"$TMP/urnetwork-seed-in.txt"
  chmod 600 "$TMP/urnetwork-seed-in.txt"; rm -f "$_src"
  export UR_STDIN_FILE="$TMP/urnetwork-seed-in.txt"; _rc=$(ur_run_once -restore); unset UR_STDIN_FILE
  _e=$(ur_err_text "$TMP/urnetwork-once.out"); rm -f "$TMP/urnetwork-once.out"
  if [ "$_rc" != 0 ] || [ ! -s "$(ur_jwt)" ] || [ -n "$_e" ]; then
    rm -f "$TMP/urnetwork-seed-in.txt"
    log_e ERROR "urnetwork restore rejected rc=$_rc"
    echo "عبارت بازیابی پذیرفته نشد${_e:+: $_e}"; return 1
  fi
  chmod 600 "$(ur_jwt)"
  cp "$TMP/urnetwork-seed-in.txt" "$(ur_seed_file)"; chmod 600 "$(ur_seed_file)"
  rm -f "$TMP/urnetwork-seed-in.txt"
  log_e INFO "urnetwork signed in with recovery phrase (phrase not logged)"
  echo "ورود با عبارت بازیابی انجام شد؛ حساب روی مودم ذخیره شد"
}
ur_api(){ # $1=balance|locations $2=out file ; reauth once on exit 4
  [ -s "$(ur_jwt)" ] || return 4
  _rc=$(ur_run_once -api "$1" -out "$2")
  if [ "$_rc" = 4 ] && [ -s "$(ur_seed_file)" ]; then
    cp "$(ur_seed_file)" "$TMP/urnetwork-seed-in.txt"; chmod 600 "$TMP/urnetwork-seed-in.txt"
    export UR_STDIN_FILE="$TMP/urnetwork-seed-in.txt"; ur_run_once -restore >/dev/null; unset UR_STDIN_FILE
    rm -f "$TMP/urnetwork-seed-in.txt" "$TMP/urnetwork-once.out"
    [ -s "$(ur_jwt)" ] && chmod 600 "$(ur_jwt)"
    _rc=$(ur_run_once -api "$1" -out "$2")
  fi
  rm -f "$TMP/urnetwork-once.out"
  [ "$_rc" = 0 ] && [ -s "$2" ]
}
ur_balance(){
  ur_dirs
  if [ ! -s "$(ur_jwt)" ]; then echo '{"account":0}'; return 0; fi
  _f="$TMP/urnetwork-balance.json"; rm -f "$_f"
  if ur_api balance "$_f"; then
    jq -c '{account:1,
      total:(.start_balance_byte_count//0),
      remaining:(.balance_byte_count//0),
      pending:(.open_transfer_byte_count//0),
      used:([(.start_balance_byte_count//0)-(.balance_byte_count//0)-(.open_transfer_byte_count//0),0]|max),
      reset:([.active_transfer_balances[]?.end_time]|map(select(.!=null))|sort|first//"")}' "$_f" 2>/dev/null \
      || echo '{"account":1,"error":"balance parse failed"}'
    rm -f "$_f"
  else
    echo '{"account":1,"error":"URnetwork balance did not answer"}'
  fi
}
ur_locations(){
  ur_dirs
  _f="$TMP/urnetwork-locations-raw.json"; _cache="$PROF/urnetwork/locations.json"
  rm -f "$_f"
  if [ -s "$(ur_jwt)" ]; then ur_api locations "$_f" || rm -f "$_f"; fi
  if [ ! -s "$_f" ]; then
    curl -fsSL --max-time 25 https://api.bringyour.com/network/provider-locations -o "$_f" 2>/dev/null || rm -f "$_f"
  fi
  if [ -s "$_f" ]; then
    jq -c '[.locations[]? | select(.location_type=="country")
      | select((.provider_count//0)>0)
      | {id:.location_id, code:(.country_code|ascii_downcase),
         name:(.name//(.country_code|ascii_upcase)), providers:.provider_count}
      | select(.id!=null and (.code|length)==2)]
      | unique_by(.id) | sort_by(-.providers)' "$_f" >"$_cache.tmp" 2>/dev/null \
      && [ -s "$_cache.tmp" ] && mv "$_cache.tmp" "$_cache" && chmod 600 "$_cache"
    rm -f "$_f" "$_cache.tmp"
  fi
  if [ -s "$_cache" ]; then cat "$_cache"; echo; else echo '[]'; fi
}
ur_providers(){
  _log="$TMP/urnetwork.log"; [ -f "$_log" ] || { echo 0; return; }
  _n=$(grep '"t":"providers"' "$_log" 2>/dev/null | tail -1 | grep -o '"n":[0-9]*' | head -1 | cut -d: -f2)
  [ -n "$_n" ] || _n=$(grep '"t":"window"' "$_log" 2>/dev/null | tail -1 | grep -o '"added":[0-9]*' | head -1 | cut -d: -f2)
  echo "${_n:-0}"
}
ur_status(){
  ur_dirs
  _acc=0; [ -s "$(ur_jwt)" ] && _acc=1
  _seed=0; [ -s "$(ur_seed_file)" ] && _seed=1
  _run=0; [ -f "$TMP/urnetwork.pid" ] && kill -0 "$(cat "$TMP/urnetwork.pid")" 2>/dev/null && _run=1
  _country=$(ur_cfg country); [ -n "$_country" ] || _country=best
  _blocker=$(ur_cfg blocker); [ "$_blocker" = 1 ] || _blocker=0
  jq -nc --argjson account "$_acc" --argjson seed "$_seed" --argjson running "$_run" \
    --arg name "$(ur_account_name)" --arg country "$_country" \
    --argjson blocker "$_blocker" --argjson providers "$(ur_providers)" \
    '{account:$account,seed_saved:$seed,running:$running,account_name:$name,
      country:$country,blocker:$blocker,providers:$providers,socks:10930}'
}
ur_seed_show(){
  if [ -s "$(ur_seed_file)" ]; then cat "$(ur_seed_file)"; echo
  else echo "عبارت بازیابی روی مودم ذخیره نشده است"; return 1; fi
}
ur_stop(){
  [ -f "$TMP/urnetwork.pid" ] && kill "$(cat "$TMP/urnetwork.pid")" 2>/dev/null
  [ -f "$TMP/urnetwork-ctlholder.pid" ] && kill "$(cat "$TMP/urnetwork-ctlholder.pid")" 2>/dev/null
  sleep 1
  [ -f "$TMP/urnetwork.pid" ] && kill -9 "$(cat "$TMP/urnetwork.pid")" 2>/dev/null
  rm -f "$TMP/urnetwork.pid" "$TMP/urnetwork-ctlholder.pid" "$TMP/urnetwork.ctl"
}
start_urnetwork(){
  [ -x "$UR_BIN" ] || { echo "URnetwork binary missing in image" >&2; return 1; }
  [ -s "$(ur_jwt)" ] || { echo "URnetwork: اول در تنظیمات موتور حساب رایگان بسازید (قبول قوانین + ساخت حساب)" >&2; return 1; }
  ur_dirs; ur_stop
  _country=$(ur_cfg country); _lid=$(ur_cfg location_id); _lname=$(ur_cfg country_name)
  _blocker=$(ur_cfg blocker)
  _log="$TMP/urnetwork.log"; : >"$_log"
  rm -f "$TMP/urnetwork.ctl"; mkfifo "$TMP/urnetwork.ctl"
  sleep 86400 >"$TMP/urnetwork.ctl" & echo $! >"$TMP/urnetwork-ctlholder.pid"
  set -- "$UR_BIN" -state "$PROF/urnetwork/run" -account "$(ur_jwt)" \
    -socks 127.0.0.1:10930 -memory 48 -desc "NarcicGetway R2S" \
    -dns "$(ur_dns)" -country "" -control
  if [ -n "$_lid" ] && [ -n "$_country" ] && [ "$_country" != best ]; then
    _loc=$(jq -nc --arg id "$_lid" --arg cc "$(printf '%s' "$_country" | tr 'A-Z' 'a-z')" \
      --arg name "${_lname:-$_country}" \
      '{connect_location_id:{location_id:$id},location_type:"country",
        country_code:$cc,country_location_id:$id,name:$name}')
    set -- "$@" -location "$_loc"
  fi
  [ "$_blocker" = 1 ] && set -- "$@" -blocker
  ( cd "$PROF/urnetwork/run" && export HOME="$PROF/urnetwork/run" TMPDIR="$TMP" && \
      exec "$@" <"$TMP/urnetwork.ctl" >>"$_log" 2>&1 ) &
  echo $! >"$TMP/urnetwork.pid"
  _pid=$(cat "$TMP/urnetwork.pid")
  log_e INFO "urnetwork core started socks=10930 country=${_country:-best} blocker=${_blocker:-0}"
  wait_port 10930 25 || { echo "URnetwork SOCKS 10930 بالا نیامد؛ لاگ را ببینید" >&2; ur_stop; return 1; }
  kill -0 "$_pid" 2>/dev/null || { echo "URnetwork core exited early; see log" >&2; ur_stop; return 1; }
  # Provider window first (Valid: 45s + probe at 15s; router/Iran: 90s).
  _i=0; _prov=0
  while [ $_i -lt 90 ]; do
    kill -0 "$_pid" 2>/dev/null || break
    grep -q '"insufficient":true\|"noPermission":true' "$_log" 2>/dev/null && break
    grep -q '"t":"refused"\|"t":"logout"' "$_log" 2>/dev/null && break
    _prov=$(ur_providers); [ "${_prov:-0}" -gt 0 ] 2>/dev/null && break
    [ $_i -eq 15 ] && echo probe >"$TMP/urnetwork.ctl" 2>/dev/null
    sleep 1; _i=$((_i+1))
  done
  if [ "${_prov:-0}" -le 0 ] 2>/dev/null; then
    _why="provider join نشد"
    grep -q '"insufficient":true\|"noPermission":true' "$_log" 2>/dev/null && _why="موجودی داده حساب تمام شده است"
    grep -q '"t":"limit"' "$_log" 2>/dev/null && _why="سقف دستگاه‌های هم‌زمان حساب پر است"
    grep -q '"t":"refused"' "$_log" 2>/dev/null && _why="حساب رد شد؛ با عبارت بازیابی دوباره وارد شوید"
    echo "URnetwork: $_why" >&2; log_e ERROR "urnetwork no provider after ${_i}s"
    ur_stop; return 1
  fi
  log_e INFO "urnetwork provider joined providers=$_prov after ${_i}s; verifying real SOCKS traffic"
  # Real data path through SOCKS5 before any Connected claim.
  _i=0; _yt=""; _ex=""
  while [ $_i -lt 12 ]; do
    kill -0 "$_pid" 2>/dev/null || break
    _yt=$(curl -s -o /dev/null --max-time 10 --socks5-hostname 127.0.0.1:10930 \
      -w '%{http_code}' https://www.youtube.com/generate_204 2>/dev/null)
    _ex=$(curl -4 -s --max-time 10 --socks5-hostname 127.0.0.1:10930 https://api4.ipify.org 2>/dev/null)
    case "$_ex" in *.*) ;; *) _ex=$(curl -4 -s --max-time 10 --socks5-hostname 127.0.0.1:10930 https://www.cloudflare.com/cdn-cgi/trace 2>/dev/null | sed -n 's/^ip=//p');; esac
    case "$_ex" in *.*) ;; *) _ex=$(curl -4 -s --max-time 10 --socks5-hostname 127.0.0.1:10930 https://ipinfo.io/ip 2>/dev/null);; esac
    case "$_yt" in 200|204|301|302) [ -n "$_ex" ] && break;; esac
    [ $_i -eq 5 ] && echo probe >"$TMP/urnetwork.ctl" 2>/dev/null
    sleep 4; _i=$((_i+1))
  done
  case "$_yt" in 200|204|301|302) ;; *) _yt="";; esac
  if [ -z "$_yt" ] || [ -z "$_ex" ]; then
    echo "URnetwork: provider وصل شد ولی ترافیک واقعی رد نشد (YouTube=${_yt:-none})" >&2
    log_e ERROR "urnetwork data path failed youtube=${_yt:-none} providers=$_prov"
    ur_stop; return 1
  fi
  log_e INFO "urnetwork data path OK providers=$_prov youtube=$_yt socks=10930"
  echo 10930
}
