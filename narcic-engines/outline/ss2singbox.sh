#!/bin/sh
# Outline / Shadowsocks access key (ss:// SIP002) -> sing-box outbound JSON.
# Usage: ss2singbox.sh 'ss://...' [tag] [singbox|xray] > outbound.json
# Valid NarcicGateway: OutlineRuntime -> ConfigParser.parse(ss) -> XrayJsonBuilder
# shadowsocks outbound (xray format); SingBoxConvert gives the sing-box form.
# POSIX sh + busybox base64 only (runs on the router). No network, no writes.
set -eu
key=${1:?usage: ss2singbox.sh ss://... [tag]}
tag=${2:-outline}
format=${3:-singbox}
case "$key" in
  ssconf://*) echo "dynamic ssconf:// key: resolve it in the panel first, sing-box cannot fetch it" >&2; exit 2 ;;
  ss://*) ;;
  *) echo "not an ss:// key" >&2; exit 2 ;;
esac
rest=${key#ss://}
rest=${rest%%#*}          # drop fragment (name)
rest=${rest%%'?'*}        # drop query (e.g. ?outline=1); plugin= not supported
rest=${rest%/}            # drop trailing slash
b64d() { printf '%s' "$1" | tr '_-' '/+' | awk '{s=$0; while(length(s)%4) s=s"="; print s}' | base64 -d 2>/dev/null; }
case "$rest" in
  *@*)
    userinfo=${rest%@*}; hostport=${rest##*@}
    case "$userinfo" in
      *:*)
        method=${userinfo%%:*}; password=${userinfo#*:}
        # percent-decode password (busybox printf %b style, minimal)
        password=$(printf '%s' "$password" | sed 's/%\([0-9A-Fa-f][0-9A-Fa-f]\)/\\x\1/g' | xargs -0 printf '%b' 2>/dev/null || printf '%s' "$password")
        ;;
      *)
        decoded=$(b64d "$userinfo") || { echo "bad base64 userinfo" >&2; exit 2; }
        method=${decoded%%:*}; password=${decoded#*:}
        ;;
    esac
    ;;
  *)
    decoded=$(b64d "$rest") || { echo "bad base64 key" >&2; exit 2; }
    case "$decoded" in *@*) ;; *) echo "malformed ss key" >&2; exit 2 ;; esac
    cred=${decoded%@*}; hostport=${decoded##*@}
    method=${cred%%:*}; password=${cred#*:}
    ;;
esac
case "$hostport" in
  \[*\]:*) server=${hostport%%\]:*}; server=${server#\[}; port=${hostport##*:} ;;
  *:*)     server=${hostport%:*}; port=${hostport##*:} ;;
  *) echo "missing host:port" >&2; exit 2 ;;
esac
case "$port" in ''|*[!0-9]*) echo "bad port" >&2; exit 2 ;; esac
[ -n "$method" ] && [ -n "$password" ] && [ -n "$server" ] || { echo "empty field in ss key" >&2; exit 2; }
json_escape() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
case "$method" in
  aes-128-gcm|aes-256-gcm|chacha20-ietf-poly1305|chacha20-poly1305|xchacha20-ietf-poly1305|xchacha20-poly1305|2022-blake3-aes-128-gcm|2022-blake3-aes-256-gcm) ;;
  *) echo "unsupported shadowsocks cipher: $method" >&2; exit 2 ;;
esac
if [ "$format" = xray ]; then
  printf '{"tag":"%s","protocol":"shadowsocks","settings":{"servers":[{"address":"%s","method":"%s","password":"%s","port":%s,"level":8}]}}\n' \
    "$(json_escape "$tag")" "$(json_escape "$server")" "$(json_escape "$method")" \
    "$(json_escape "$password")" "$port"
  exit 0
fi
printf '{"type":"shadowsocks","tag":"%s","server":"%s","server_port":%s,"method":"%s","password":"%s"}\n' \
  "$(json_escape "$tag")" "$(json_escape "$server")" "$port" \
  "$(json_escape "$method")" "$(json_escape "$password")"
