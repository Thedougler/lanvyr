# What needs a kernel or procd is tested on a virtual router

The task `vm:router` boots OpenWrt's own x86-64 image in QEMU and tests the packages on it. It covers what
[ADR 0007](0007-test-on-a-stock-root-filesystem.md) leaves out: procd, netifd, the firewall, and the kernel.
`ci:router` stays, and keeps every test that doesn't need them.

QEMU runs with KVM only. Without `/dev/kvm` it fails, because an emulated router is too slow to test on.

## Considered options

- **Every router test on the virtual router:** one place to test. But `ci:router` can play any network failure, and
  works where KVM is missing.
- **Emulation where KVM is missing:** works everywhere, and hides a runner that lost its device behind a slow test.

## Consequences

- CI runs the `vm:*` tasks in a job of their own, on the homelab's runners with KVM. This project's Coder workspace
  and the general workspace have KVM too.
- `mise.toml` pins one static build of QEMU, so CI and every workspace boot the router in the same one. A distribution's
  package differs between them: on December 26, 2026, CI had 8.2.2 and the workspace had 10.2.1.
- The task isn't part of `mise run ci` or `mise run test`, which have to work on a machine without KVM.
- The router has two simulated radios, from OpenWrt's own package `kmod-mac80211-hwsim`. One is the router's. The other is
  a client's, which joins the Wi-Fi over a simulated air. They prove hostapd, netifd, and what Lanvyr makes of them, and
  not range, speed, or a driver.
