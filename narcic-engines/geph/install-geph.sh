#!/bin/sh
# Install Geph engine files on the router WITHOUT touching existing settings:
# - binary -> /opt/narcic/geph/geph5-client (backup of previous binary kept)
# - config template -> /etc/narcic/geph/config.json ONLY if absent
#   (an existing config with the user's secret is never overwritten)
# - init script -> /etc/init.d/narcic-geph (not enabled, not started)
# Run from the extracted artifact directory on the modem.
set -eu
src=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
mkdir -p /opt/narcic/geph /etc/narcic/geph
if [ -f /opt/narcic/geph/geph5-client ]; then
	cp -p /opt/narcic/geph/geph5-client "/opt/narcic/geph/geph5-client.bak.$(date +%Y%m%d%H%M%S)"
fi
cp "$src/geph5-client" /opt/narcic/geph/geph5-client
chmod 755 /opt/narcic/geph/geph5-client
if [ -f /etc/narcic/geph/config.json ]; then
	echo "existing /etc/narcic/geph/config.json kept (not overwritten)"
else
	cp "$src/geph-config.json.template" /etc/narcic/geph/config.json
	chmod 600 /etc/narcic/geph/config.json
	echo "config template installed; put the Geph secret from the panel into it"
fi
cp "$src/narcic-geph.init" /etc/init.d/narcic-geph
chmod 755 /etc/init.d/narcic-geph
echo "installed. Start via panel, or: /etc/init.d/narcic-geph start"
echo "SOCKS for sing-box/Xray chain: 127.0.0.1:10940 (control 10941)"
