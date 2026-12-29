# Changes use OpenWrt's own rollback

A change of a setting can lock the browser out of the router. Lanvyr applies every change with rpcd's `uci apply` and
its `rollback` option, as LuCI does. The web interface then calls `uci confirm`, which only works while the browser has
a connection to the router. Without that call within the timeout, rpcd restores the configuration from before the
change, and the services reload. The timeout is LuCI's, 90 seconds.

## Considered options

- **A rollback of Lanvyr's own**, with its timer and copy of the configuration on flash: it would also work after the
  router restarts. But it's a second mechanism beside LuCI's for the same files, and the two could undo each other's changes.
- **Changes without a rollback:** simpler, and one wrong address means resetting the router.

## Consequences

`vm:router` tests that a wrong address and a firewall rule that blocks the browser are both rolled back. It also showed
how the web interface has to use the calls:

- Only the session that applied a change can confirm it. Someone who signs in with the same account while the change waits
  gets that session. So after a change of the router's address, the user signs in at the new address and confirms there.
- After a rollback, the session has the change staged again. Discard it with `uci revert`, or the next `apply` repeats it.
- LuCI's access control list doesn't allow `uci revert`, and a router can be without LuCI. Lanvyr's own list has to allow
  the `uci` calls, and write access to the configurations that a feature changes. It gets them with the first such
  feature. [ADR 0014](0014-change-settings-through-the-product-api.md) replaces this.

OpenWrt's rollback has gaps, and LuCI has the same ones. In each of these cases, rpcd doesn't undo a change that nobody
confirmed. A run on the virtual router on December 25, 2026 showed each one:

- **The router restarts.** This is the likely one, because people restart a router that doesn't answer. While a change
  waits, the web interface has to say that the router undoes it by itself, and not to restart it.
- **rpcd reloads**, which installing or removing a LuCI app or Lanvyr does. Lanvyr doesn't install a package while a change
  waits.
- **Another client calls `uci apply` without a rollback**, such as LuCI's **Apply unchecked**.
