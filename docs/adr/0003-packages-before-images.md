# Packages for stock OpenWrt come before firmware images

People install Lanvyr as packages on a router that already runs OpenWrt 25.12. Firmware images come later. Packages are
architecture-independent, so one build serves every router, and trying Lanvyr doesn't mean reflashing.

## Considered options

- **Firmware images first:** an easier start for newcomers, but each supported router needs its own image and tests.
- **Both at once:** the same cost, before the packages have proven themselves.

## Consequences

- Lanvyr has to coexist with whatever is already installed and configured.
- A firmware upgrade has to include the packages. Attended Sysupgrade builds an image that does.
