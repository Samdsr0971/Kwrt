#!/bin/sh
# WireGuard .conf (Proton / Nord manual config) -> sing-box wireguard endpoint JSON.
# Usage: wg2singbox.sh config.conf [tag] [singbox|xray] > endpoint.json
# Valid NarcicGateway Proton: parseWireGuardConf + buildWireGuardXrayJson
# (mtu 1280, keepAlive 25, dns 10.2.0.1, address 10.2.0.2/32 defaults).
# DNS from the .conf is printed to stderr as DNS=<list> for the panel to merge
# into sing-box dns section. POSIX sh only; reads the file, writes nothing.
set -eu
conf=${1:?usage: wg2singbox.sh config.conf [tag]}
tag=${2:-wireguard}
format=${3:-singbox}
get() { # section key -> first value, trimmed
  awk -v sec="[$1]" -v k="$2" '
    /^\[.*\]/ { cur=$0 }
    cur==sec {
      line=$0; sub(/#.*/, "", line)
      n=index(line, "="); if (n==0) next
      key=substr(line,1,n-1); gsub(/[ \t]/,"",key)
      if (tolower(key)==tolower(k)) {
        v=substr(line,n+1); gsub(/^[ \t]+|[ \t]+$/,"",v); print v; exit
      }
    }' "$conf"
}
priv=$(get Interface PrivateKey); addr=$(get Interface Address)
dns=$(get Interface DNS); mtu=$(get Interface MTU)
pub=$(get Peer PublicKey); psk=$(get Peer PresharedKey)
endpoint=$(get Peer Endpoint); allowed=$(get Peer AllowedIPs)
keepalive=$(get Peer PersistentKeepalive)
[ -n "$priv" ] && [ -n "$pub" ] && [ -n "$endpoint" ] || {
  echo "missing PrivateKey/PublicKey/Endpoint in $conf" >&2; exit 2; }
[ -n "$addr" ] || addr="10.2.0.2/32"
[ -n "$allowed" ] || allowed="0.0.0.0/0, ::/0"
case "$endpoint" in
  \[*\]:*) host=${endpoint%%\]:*}; host=${host#\[}; port=${endpoint##*:} ;;
  *:*)     host=${endpoint%:*}; port=${endpoint##*:} ;;
  *) echo "bad Endpoint" >&2; exit 2 ;;
esac
case "$port" in ''|*[!0-9]*) echo "bad Endpoint port" >&2; exit 2 ;; esac
json_list() { # "a, b" -> "a","b"
  printf '%s' "$1" | awk -F',' '{for(i=1;i<=NF;i++){gsub(/^[ \t]+|[ \t]+$/,"",$i);
    gsub(/\\/,"\\\\",$i); gsub(/"/,"\\\"",$i); printf "%s\"%s\"",(i>1?",":""),$i}}'
}
json_escape() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
if [ "$format" = xray ]; then
  ep_host=$host; case "$host" in *:*) ep_host="[$host]" ;; esac
  printf '{"tag":"%s","protocol":"wireguard","settings":{"secretKey":"%s","address":[%s],"mtu":%s,"peers":[{"publicKey":"%s"%s,"endpoint":"%s:%s","keepAlive":%s,"allowedIPs":[%s]}]%s}}\n' \
    "$(json_escape "$tag")" "$(json_escape "$priv")" "$(json_list "$addr")" "${mtu:-1280}" \
    "$(json_escape "$pub")" \
    "$([ -n "$psk" ] && printf ',"preSharedKey":"%s"' "$(json_escape "$psk")")" \
    "$(json_escape "$ep_host")" "$port" "${keepalive:-25}" "$(json_list "$allowed")" \
    "$([ -n "$dns" ] && printf ',"remoteDNS":[%s]' "$(json_list "$dns")")"
  exit 0
fi
printf '{"type":"wireguard","tag":"%s","mtu":%s,"address":[%s],"private_key":"%s","peers":[{"address":"%s","port":%s,"public_key":"%s","allowed_ips":[%s]%s%s}]}\n' \
  "$(json_escape "$tag")" "${mtu:-1280}" "$(json_list "$addr")" \
  "$(json_escape "$priv")" "$(json_escape "$host")" "$port" \
  "$(json_escape "$pub")" "$(json_list "$allowed")" \
  "$([ -n "$psk" ] && printf ',"pre_shared_key":"%s"' "$(json_escape "$psk")")" \
  "$([ -n "$keepalive" ] && printf ',"persistent_keepalive_interval":%s' "$keepalive")"
[ -n "$dns" ] && echo "DNS=$dns" >&2
exit 0
