# Lanvyr's web interface: static files, and the setting that opens it at the router's address.
include $(TOPDIR)/rules.mk

PKG_NAME:=lanvyr-web
PKG_VERSION:=$(LANVYR_VERSION)
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
PKG_LICENSE_FILES:=LICENSE

include $(INCLUDE_DIR)/package.mk

define Package/lanvyr-web
  SECTION:=admin
  CATEGORY:=Administration
  TITLE:=Lanvyr web interface
  DEPENDS:=+lanvyr-core +uhttpd +uhttpd-mod-ubus
  PKGARCH:=all
endef

define Package/lanvyr-web/description
  Lanvyr's web interface, at the router's address. LuCI stays at /cgi-bin/luci.
endef

Build/Compile=

# scripts/package.sh puts the frontend's build in www/.
define Package/lanvyr-web/install
	$(INSTALL_DIR) $(1)/www $(1)/etc/uci-defaults $(1)/usr/share/lanvyr
	$(CP) ./www/* $(1)/www/
	$(INSTALL_BIN) ./files/uci-defaults $(1)/etc/uci-defaults/60_lanvyr-web
	$(INSTALL_DATA) ./files/uhttpd.json $(1)/usr/share/lanvyr/
endef

define Package/lanvyr-web/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	[ ! -f /etc/uci-defaults/60_lanvyr-web ] || { sh /etc/uci-defaults/60_lanvyr-web && rm -f /etc/uci-defaults/60_lanvyr-web; }
	/etc/init.d/uhttpd reload
}
endef

define Package/lanvyr-web/prerm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	uci -q del_list uhttpd.main.index_page=lanvyr.html
	uci -q del_list uhttpd.main.json_script=/usr/share/lanvyr/uhttpd.json
	uci commit uhttpd
	/etc/init.d/uhttpd reload
}
endef

$(eval $(call BuildPackage,lanvyr-web))
