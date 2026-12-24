#!/bin/sh
# Build a ready-to-flash OpenWrt SD image for NanoPi R2S with
# luci-app-narcic baked in. Reza only writes the .img.gz to the SD
# card (balenaEtcher / Rufus) and boots; no manual package install.
set -eu
umask 022

OPENWRT_VERSION="${OPENWRT_VERSION:-25.12.7}"
TARGET="rockchip/armv8"
PROFILE="friendlyarm_nanopi-r2s"
BASE="https://downloads.openwrt.org/releases/${OPENWRT_VERSION}/targets/${TARGET}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${WORK:-$ROOT/.build}"
mkdir -p "$WORK" "$ROOT/dist"
cd "$WORK"

fetch() { # fetch <file>
	[ -f "$1" ] || wget -q "$BASE/$1"
}

# 1) Build luci-app-narcic (.apk on 25.12, noarch) with the official SDK.
SDK="openwrt-sdk-${OPENWRT_VERSION}-rockchip-armv8_gcc-14.3.0_musl.Linux-x86_64.tar.zst"
fetch "$SDK"
[ -d sdk ] || { mkdir sdk && tar --no-same-owner --zstd -xf "$SDK" -C sdk --strip-components=1; }
cd sdk
./scripts/feeds update luci >/dev/null
./scripts/feeds install luci-base >/dev/null
rm -rf package/luci-app-narcic
chmod 0755 "$ROOT"/luci-app-narcic/root/etc/init.d/narcic "$ROOT"/luci-app-narcic/root/usr/sbin/* \
	"$ROOT"/files/etc/init.d/* "$ROOT"/files/etc/uci-defaults/* "$ROOT"/files/etc/hotplug.d/ieee80211/* 2>/dev/null || true
cp -r "$ROOT/luci-app-narcic" package/
# Eagle artwork travels as base64 text in git; restore the real PNG.
EAGLE="package/luci-app-narcic/htdocs/luci-static/resources/narcic/eagle.png"
[ -f "$EAGLE" ] || base64 -d "$ROOT/assets/eagle.png.b64" > "$EAGLE"
mkdir -p staging_dir/host && touch staging_dir/host/.prereq-build
make defconfig FORCE=1 >/dev/null
make package/luci-app-narcic/compile V=s FORCE=1
PKG="$(find bin -name 'luci-app-narcic-*.apk' | head -n1)"
[ -n "$PKG" ] || { echo "package build failed"; exit 1; }
cp "$PKG" "$WORK/"
cd "$WORK"

# 1b) Aether: same official program, v2.5.0 static musl aarch64 binary
# (fork Samdsr0971/Aether == upstream CluvexStudio/Aether @ 7c37ea5).
# Pinned SHA-256 from the official release; binary goes into the image
# overlay as /usr/bin/aether. Never built from the local clone.
AETHER_VER="v2.5.0"
AETHER_TGZ="aether-linux-aarch64-musl.tar.gz"
AETHER_SHA="9641ad3fb918a67c0417ea4d64e352d348372f11027e84ebb4e17dc8e02c92f8"
AETHER_URL="https://github.com/CluvexStudio/Aether/releases/download/${AETHER_VER}/${AETHER_TGZ}"
if [ ! -f "$WORK/$AETHER_TGZ" ]; then wget -q -O "$WORK/$AETHER_TGZ" "$AETHER_URL"; fi
echo "$AETHER_SHA  $WORK/$AETHER_TGZ" | sha256sum -c -
mkdir -p "$WORK/aether-x" "$ROOT/files/usr/lib/aether"
tar --no-same-owner -xzf "$WORK/$AETHER_TGZ" -C "$WORK/aether-x"
AETHER_BIN="$(find "$WORK/aether-x" -type f -name aether | head -n1)"
[ -n "$AETHER_BIN" ] || { echo "aether binary not in archive"; exit 1; }
# Archive also carries pt/ (psiphon-tunnel-core + lyrebird carriers)
# and LICENSES; keep them beside the binary as upstream ships them.
cp -r "$WORK/aether-x/." "$ROOT/files/usr/lib/aether/"
chmod +x "$ROOT/files/usr/lib/aether/aether"
[ -d "$ROOT/files/usr/lib/aether/pt" ] && chmod +x "$ROOT/files/usr/lib/aether/pt/"* || true
ls -lh "$ROOT/files/usr/lib/aether" "$ROOT/files/usr/lib/aether/pt" 2>/dev/null || true

# 1c) Narcissus arm64 binary from the pinned full package (SHA-checked).
mkdir -p "$WORK/pkg081" "$ROOT/files/usr/bin"
tar -xzf "$ROOT/releases/narcic-openwrt-r2s-0.8.1-full.tar.gz" -C "$WORK/pkg081"
echo "c7b2831583728d1e18ee14965d8edcca97b0622032d3573525f15f73de516fc2  $WORK/pkg081/root/usr/bin/narcissus" | sha256sum -c -
cp "$WORK/pkg081/root/usr/bin/narcissus" "$ROOT/files/usr/bin/narcissus"
chmod +x "$ROOT/files/usr/bin/narcissus"

# 2) Assemble the SD image with the official Image Builder, engines inside.
IB="openwrt-imagebuilder-${OPENWRT_VERSION}-rockchip-armv8.Linux-x86_64.tar.zst"
fetch "$IB"
[ -d imagebuilder ] || { mkdir imagebuilder && tar --no-same-owner --zstd -xf "$IB" -C imagebuilder --strip-components=1; }
cp luci-app-narcic-*.apk imagebuilder/packages/
# Vantage theme/dashboard (Kwrt default look), official release v1.4.1, pinned.
for f in luci-theme-vantage-1.4.1-r1.apk luci-app-vantage-1.4.1-r1.apk luci-i18n-vantage-fa-1.4.1-r1.apk; do
	[ -f "$WORK/$f" ] || wget -q -O "$WORK/$f" "https://github.com/anothaDev/luci-theme-vantage/releases/download/v1.4.1/$f"
	cp "$WORK/$f" imagebuilder/packages/
done
echo "e900558624a3f0beaa4c70019eabe47a66d641cd524fcb6db0165d814e704ca2  $WORK/luci-theme-vantage-1.4.1-r1.apk" | sha256sum -c -
echo "43ed6fa82a251f1cd3df9ba654e5f4a5b303831b9304b1fe5cf8fe219413595b  $WORK/luci-app-vantage-1.4.1-r1.apk" | sha256sum -c -
echo "b6c3068114e3a6e27946a82b05186845a5bd8cc5635618289968f476fcc68ce3  $WORK/luci-i18n-vantage-fa-1.4.1-r1.apk" | sha256sum -c -
cd imagebuilder
# Engines inside the image (not menu-only): Xray, sing-box (Hysteria2
# outbound included), WireGuard + LuCI proto, Tor, plus jq/curl/ca-bundle
# for chaining/config generation. Psiphon has no OpenWrt aarch64 build.
ENGINES="-dnsmasq xray-core sing-box wireguard-tools luci-proto-wireguard tor jq curl ca-bundle dnsmasq-full ip-full openssl-util openvpn-openssl nftables-nojson"
# TP-Link TL-WN821N: every hardware revision (v1/v2 carl9170, v3 ath9k_htc,
# v4 rtl8192cu, v5/v6 rtl8xxxu/RTL8192EU) + firmware + AP stack.
WIFI="wpad-basic-mbedtls iw wireless-regdb usbutils kmod-ath9k-htc ath9k-htc-firmware kmod-carl9170 carl9170-firmware kmod-rtl8192cu rtl8192cu-firmware kmod-rtl8xxxu rtl8192eu-firmware"
make image PROFILE="$PROFILE" \
	PACKAGES="luci luci-ssl luci-app-narcic luci-theme-vantage luci-app-vantage luci-i18n-vantage-fa $ENGINES $WIFI" \
	FILES="$ROOT/files" ROOTFS_PARTSIZE=512

# 3) Collect the flashable image.
IMG="$(find bin -name "*${PROFILE}*squashfs-sysupgrade.img.gz" | head -n1)"
[ -n "$IMG" ] || { echo "image build failed"; exit 1; }
cp "$IMG" "$ROOT/dist/narcic-openwrt-r2s-${OPENWRT_VERSION}.img.gz"
# Verify engines are really in the image manifest.
MANIFEST="$(find bin -name "*${PROFILE}*.manifest" | head -n1)"
[ -n "$MANIFEST" ] && cp "$MANIFEST" "$ROOT/dist/manifest.txt"
for pkg in xray-core sing-box wireguard-tools tor luci-app-narcic luci-theme-vantage kmod-ath9k-htc ath9k-htc-firmware kmod-carl9170 carl9170-firmware kmod-rtl8192cu rtl8192cu-firmware kmod-rtl8xxxu rtl8192eu-firmware wpad-basic-mbedtls; do
	grep -q "^$pkg - " "$ROOT/dist/manifest.txt" || { echo "MISSING in image: $pkg"; exit 1; }
	echo "in image: $pkg $(grep "^$pkg - " "$ROOT/dist/manifest.txt")"
done
echo "in image: aether $AETHER_VER (overlay /usr/lib/aether/aether + pt/psiphon-tunnel-core, sha256-verified archive)"
cp "$WORK"/luci-app-narcic-*.apk "$ROOT/dist/"
cd "$ROOT/dist"
sha256sum "narcic-openwrt-r2s-${OPENWRT_VERSION}.img.gz" luci-app-narcic-*.apk \
	> SHA256SUMS.txt
cp SHA256SUMS.txt "narcic-openwrt-r2s-${OPENWRT_VERSION}.img.gz.sha256"
ls -lh
