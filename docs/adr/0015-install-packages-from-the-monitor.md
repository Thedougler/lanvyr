# The monitor installs the packages of a feature

The monitor turns features on and off, as the ubus object `lanvyr.features`. A child process of it runs `apk` with the
router's own package feeds. The web interface sends the name of a feature, and `openwrt/lanvyr-core/files/features.uc` has
the list of its packages. Add later features that need a package to that list.
[ADR 0005](0005-install-packages-with-their-feature.md) says when packages are installed.

## Considered options

- **Installing from rpcd:** the product API is there already. But some packages reload rpcd, which would end the process
  that installs them, and forget how it went.
- **Calling LuCI's `package-manager-call`:** no code of our own. It takes any package name, and a router can be without
  LuCI.

## Consequences

- Lanvyr checks, downloads, and then installs. The router has all the files before the first package changes. The installed
  packages stay as they were when the connection drops.
- `apk` itself says what an installation would do, before it happens. Lanvyr refuses one that would remove, replace, or
  upgrade another package, because it couldn't undo that. It also refuses one that would leave less than 1 MB of free flash.
- `apk` keeps a package whose files or script failed. Lanvyr then removes what it added.
- `/etc/config/lanvyr` has what Lanvyr installed for each feature. Turning a feature off removes only that. Lanvyr writes it
  before the installation, and the monitor uses it to undo one that ended early, such as in a power cut.
- rpcd forgets to undo a change when it reloads ([ADR 0013](0013-use-openwrts-own-rollback.md)). For that reason, Lanvyr
  doesn't install while a change waits for its confirmation, and refuses a change while packages change. LuCI doesn't know
  about that: a change that somebody applies in LuCI in the seconds after the download can still lose its rollback.
- While Wake-on-LAN is on, the monitor keeps the wired devices it knows in `/etc/lanvyr/devices.json`. After a power cut,
  the router starts before the devices that have to be woken, and has never seen them.
