include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-karun
PKG_VERSION:=1.0.1
PKG_RELEASE:=1
PKG_MAINTAINER:=Samdsr0971

LUCI_TITLE:=Karun carrier engine (TUN+SOCKS5 TCP/UDP, WARP/Xray/Psiphon)
LUCI_DEPENDS:=+luci-base +ca-bundle +ip-full
LUCI_PKGARCH:=aarch64_generic

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
