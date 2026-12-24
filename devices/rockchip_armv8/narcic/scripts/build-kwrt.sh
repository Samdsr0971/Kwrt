#!/bin/sh
# Build Narcic on the real Kwrt base for NanoPi R2S.
# Kwrt source (github.com/kiddin9/Kwrt) is build scripts only, not a
# full OpenWrt tree, so we use Kwrt's own ImageBuilder from
# dl.openwrt.ai: same Kwrt kernel 6.12.122, Kwrt packages/feeds,
# my-default-settings (10.0.0.1), plus Narcic menu/engines,
# Aether v2.5.0 overlay and TL-WN821N AP broadcast defaults.
set -eu
umask 022
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${WORK:-$ROOT/kwrt}"
mkdir -p "$WORK"
cd "$WORK"
IB="kwrt-imagebuilder-rockchip-armv8.Linux-x86_64.tar.zst"
[ -f "$IB" ] || wget -q "https://dl.openwrt.ai/releases/tmp/targets/rockchip/armv8/$IB"
[ -d ib ] || { mkdir ib && tar --no-same-owner --zstd -xf "$IB" -C ib --strip-components=1; }
# ImageBuilder ships file:// repository paths; point them at the site.
sed -i 's|file://www/wwwroot/dl.openwrt.ai|https://dl.openwrt.ai|g' ib/repositories.conf
# Narcic LuCI app (ipk; Kwrt uses opkg).
IPK="$(find "$ROOT/dist" -name 'luci-app-narcic_*.ipk' | head -n1)"
[ -n "$IPK" ] || { echo "luci-app-narcic ipk not found in dist"; exit 1; }
cp "$IPK" ib/packages/
chmod 0755 "$ROOT"/luci-app-narcic/root/etc/init.d/narcic "$ROOT"/luci-app-narcic/root/usr/sbin/* \
	"$ROOT"/files/etc/init.d/* "$ROOT"/files/etc/uci-defaults/* "$ROOT"/files/etc/hotplug.d/ieee80211/* 2>/dev/null || true
cd ib
make image PROFILE=friendlyarm_nanopi-r2s \
	PACKAGES="luci uhttpd curl ca-bundle iw wireless-regdb usbutils kmod-usb-core kmod-usb2 kmod-usb3 kmod-cfg80211 kmod-mac80211 wpad-basic-mbedtls luci-app-narcic jq ip-full xray-core sing-box wireguard-tools openvpn-openssl nftables-nojson openssl-util luci-proto-wireguard tor kmod-ath9k-htc ath9k-htc-firmware kmod-carl9170 carl9170-firmware kmod-rtl8192cu rtl8192cu-firmware kmod-rtl8xxxu rtl8192eu-firmware parted resize2fs" \
	FILES="$ROOT/files"
ls -lh bin/targets/rockchip/armv8/*nanopi-r2s-squashfs-sysupgrade.img.gz
