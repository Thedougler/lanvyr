# Lanvyr opens at the router address

Lanvyr opens at the router's address, because it's the product people came for. LuCI stays at `/cgi-bin/luci` for recovery.
The package adds `lanvyr.html` to uhttpd's `index_page` setting, which uhttpd tries before `index.html`.

## Considered options

- **Lanvyr at `/lanvyr`:** leaves the index page alone, but makes Lanvyr look like an add-on to LuCI.
- **Replacing LuCI's `index.html`:** `apk` refuses to install two packages that contain the same file. Removing Lanvyr would leave the
  router without an index page.

## Consequences

- When Lanvyr's files are missing, uhttpd falls back to LuCI's page.
- The frontend build also writes an `index.html`. `scripts/package.sh` leaves it out.
