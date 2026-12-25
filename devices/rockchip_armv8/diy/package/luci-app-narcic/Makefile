include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-narcic
PKG_VERSION:=1.0.1
PKG_RELEASE:=1
PKG_MAINTAINER:=Samdsr0971

LUCI_TITLE:=Narcic Gateway (Stage 1: Aether)
LUCI_DEPENDS:=+luci-base +uhttpd +uhttpd-mod-ubus +rpcd +curl +ca-bundle +sing-box +nftables +kmod-nft-tproxy +ip-full +jq
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
