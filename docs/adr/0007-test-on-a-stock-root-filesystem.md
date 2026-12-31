# Router tests run on a stock root filesystem under proot

The check `test:router` installs the real packages on OpenWrt's own root filesystem, and uses them through its real ubusd,
rpcd, and uhttpd. `proot` runs them without root. An ordinary job on the homelab's runners has no Docker or
user namespaces. `proot` works without them, in CI, in the dev container, and on a Linux laptop.

## Considered options

- **Docker containers:** a fuller system, on a separate and slower runner.
- **Virtual machines:** they include the kernel, and need KVM.
- **Mocks alone:** fast, and blind to packaging, access control lists, and uhttpd's behavior.

## Consequences

- procd, the firewall, radios, and network interfaces aren't covered. Features that use them need a virtual or
  spare router as well.
- A change to the web interface or the packages builds with the SDK, a download of about 290 MB in a job without
  `.openwrt/`.
