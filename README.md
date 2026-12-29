# Lanvyr

**Infrastructure. On your terms.**

Lanvyr is a networking platform for homelabbers, self-hosters, and power users, powered by OpenWrt 25.12. You install it
on a router you choose, and manage your network from a web interface that the router itself serves. There's no cloud account
and no separate controller.

> **Status:** early development. Lanvyr shows whether the internet works, what's wrong when it doesn't, and which devices
> are connected. The one setting it can change is the router's first password. Nobody has tried it on a real router yet.

## What it checks

Every 10 seconds, the router checks each step between your home and the internet, and remembers the last 24 hours. When
something fails, Lanvyr shows where, since when, and what to try.

To know whether the internet works, your router contacts Cloudflare: it pings `1.1.1.1`, or
`2606:4700:4700::1111` on a connection with only IPv6, and looks up a name under `one.one.one.one`. Cloudflare sees your public address when it does. Nothing about your network leaves the router.

The sign-in page only says whether the internet works. During an outage, it also says when that started.

## Requirements

| | Full support |
|---|---|
| OpenWrt | 25.12 |
| RAM | 512 MB |
| Flash | 128 MB |
| Architecture | ARM64 or x86-64 |

## Develop

```sh
mise run setup   # tools, dependencies, and OpenWrt's SDK and root filesystem
mise run dev     # the web interface at http://localhost:5173, with hot reload
```

In development, a made-up network answers. The password is `correct horse battery staple`. To see another situation, add
its name to the address, such as `http://localhost:5173/?scenario=outage`. The names are in
`apps/frontend/dev/product-api.ts`. To use your own router's answers, run
`LANVYR_ROUTER=http://192.168.1.1 mise run dev`.

`scripts/setup.sh` installs mise first where it's missing.

| Command | Result |
|---|---|
| `mise run build` | The web interface, in `apps/frontend/build/` |
| `mise run package` | The OpenWrt packages, in `dist/` |
| `mise run test` | The packages used on a stock OpenWrt root filesystem, and the web interface used in a browser |
| `mise run ci` | Every check |

## Install a development build

1. Run `mise run package`.
2. Copy both packages to the router:

   ```sh
   scp -O dist/*.apk root@192.168.1.1:/tmp/
   ```

3. Install them on the router. `--allow-untrusted` is there because development builds aren't signed:

   ```sh
   apk add --allow-untrusted /tmp/lanvyr-*.apk
   ```

Lanvyr then opens at the router's address, and LuCI stays at `/cgi-bin/luci`. To go back, run
`apk del lanvyr-web lanvyr-core`. LuCI then opens at the router's address again.

## Where things are

| Folder | Holds |
|---|---|
| `apps/frontend/` | The web interface, a SvelteKit single-page app |
| `packages/ui/` | Design tokens, and later the shared components |
| `packages/api-client/` | The client of the product API, and the schemas of its answers |
| `openwrt/lanvyr-core/` | The product API on the router, the monitor, and their access control list |
| `openwrt/lanvyr-web/` | The package that installs the web interface |
| `tests/router/` | Tests on a stock OpenWrt root filesystem |
| `tests/vm/` | Tests on a virtual OpenWrt router, with simulated radios |
| `tests/e2e/` | Tests of the web interface in a browser |
| `docs/` | [The foundation](docs/foundation.md), decisions, and research |

## License

[Apache-2.0](LICENSE).

Lanvyr isn't affiliated with or endorsed by the OpenWrt project. *OpenWrt* is a registered trademark owned by Software
Freedom Conservancy. See [openwrt.org](https://openwrt.org).
