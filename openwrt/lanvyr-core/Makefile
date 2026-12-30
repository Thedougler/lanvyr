# Lanvyr's product API: an rpcd plugin, the monitor's service, and their access control list.
include $(TOPDIR)/rules.mk

PKG_NAME:=lanvyr-core
PKG_VERSION:=$(LANVYR_VERSION)
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
PKG_LICENSE_FILES:=LICENSE

include $(INCLUDE_DIR)/package.mk

define Package/lanvyr-core
  SECTION:=admin
  CATEGORY:=Administration
  TITLE:=Lanvyr product API
  DEPENDS:=+rpcd +rpcd-mod-ucode +ucode-mod-digest +ucode-mod-fs +ucode-mod-ubus +ucode-mod-uci +ucode-mod-uloop
  PKGARCH:=all
endef

define Package/lanvyr-core/description
  The versioned API that Lanvyr's web interface calls over ubus, and the monitor that checks the network.
endef

Build/Compile=

define Package/lanvyr-core/install
	$(INSTALL_DIR) $(1)/usr/share/rpcd/ucode $(1)/usr/share/rpcd/acl.d $(1)/usr/share/lanvyr $(1)/etc/init.d $(1)/etc/config
	sed 's/@VERSION@/$(PKG_VERSION)/' ./files/lanvyr.uc > $(1)/usr/share/rpcd/ucode/lanvyr.uc
	$(INSTALL_DATA) ./files/acl.json $(1)/usr/share/rpcd/acl.d/lanvyr.json
	$(INSTALL_DATA) ./files/monitor.uc ./files/changes.uc ./files/connection.uc ./files/clients.uc ./files/dnsmasq.uc ./files/features.uc ./files/networks.uc $(1)/usr/share/lanvyr/
	$(INSTALL_BIN) ./files/lanvyr.init $(1)/etc/init.d/lanvyr
	$(INSTALL_CONF) ./files/lanvyr.config $(1)/etc/config/lanvyr
endef

define Package/lanvyr-core/conffiles
/etc/config/lanvyr
endef

# A running rpcd reads new plugins and access control lists only when it reloads.
define Package/lanvyr-core/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || /etc/init.d/rpcd reload
endef

define Package/lanvyr-core/postrm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || /etc/init.d/rpcd reload
endef

$(eval $(call BuildPackage,lanvyr-core))
