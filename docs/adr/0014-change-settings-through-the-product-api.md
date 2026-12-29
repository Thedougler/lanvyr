# Settings change through methods of the product API

The browser changes a setting with a method of the product API, such as `set_wifi`. The method checks the values, and
applies them as one change with OpenWrt's rollback. The browser then calls `uci confirm` itself.

This replaces one consequence of [ADR 0013](0013-use-openwrts-own-rollback.md): that Lanvyr's access control list has to
allow all the `uci` calls. The list allows `uci confirm`, and write access to the configurations that these methods change.
rpcd checks that access when the method applies the change.

## Considered options

- **`uci set` and `uci apply` from the browser, as LuCI does:** no code on the router for a new setting. In exchange, the
  values are checked only in the browser, and each page depends on OpenWrt's configuration format.
  [ADR 0002](0002-product-api-in-rpcd.md) decided against that.

## Consequences

- A service takes a moment to reload, and a browser on the old Wi-Fi still has its connection until then. So the web
  interface confirms only when the router says that it runs what the configuration says. For Wi-Fi, netifd knows that.
- One change can add, change, and remove sections in several configurations. rpcd applies everything that a session has
  staged. The method first discards what an earlier change left there. The access control list gives read access
  to the same configurations, because rpcd only then says what is staged. When a step fails, the method discards the rest.
- When rpcd waits for no confirmation any more, it doesn't say whether it undid the change. A restart of the router ends
  the wait too, and keeps the change. So `has_change` says whether the change is still in the configuration. It compares a
  salted digest, because the browser stores what it compares with, and a password doesn't belong there.
