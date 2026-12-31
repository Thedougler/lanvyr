#!/usr/bin/env bash
# Puts the OpenWrt release that Lanvyr builds for and tests on in .openwrt/<release>/: the SDK, a stock root filesystem,
# the image of a stock router, the packages that give it Wi-Fi, and a part of its package feed. `mise run setup:project` calls it, and it does nothing
# when all are there. mise can't install them as tools, because it rejects an archive with a symlink that leads out of its
# folder.
# For another release, change the version and the checksums, from the `sha256sums` file beside the archives.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

release=25.12.7
sdk=openwrt-sdk-$release-x86-64_gcc-14.3.0_musl.Linux-x86_64.tar.zst
sdk_sha256=361302a2b1b006e4391155ad604f14f394f6e2d7ce6e196a959c786158e5dde7
rootfs=openwrt-$release-x86-64-rootfs.tar.gz
rootfs_sha256=abfb7f4c6d9bd0be7da610ae4eff3918a64c8c4373e9128d653adc27535e8651
image=openwrt-$release-x86-64-generic-ext4-combined.img.gz
image_sha256=968ef1e1c9aaa312048a13f175c9fe98de758b304fffa08cb9e61e182fca4821

target=.openwrt/$release

# OpenWrt's server sends about 4 MB/s, and sometimes resets a transfer or leaves it hanging. On its own, --retry does nothing
# about either. Under 100 kB/s, the SDK would take 47 minutes, so a minute of that is a transfer that hangs.
# Source: https://curl.se/docs/manpage.html, --retry-all-errors and --speed-limit
request() { curl -fsSL --speed-limit 100000 --speed-time 60 "$@"; }
fetch() { request --retry 3 --retry-all-errors "$@"; }

# fetch_large <file> <url>
# A retry of curl starts at the first byte again, so a server that stops halfway each time never sends all of a large file.
# This goes on where the last try stopped. It gives up like fetch does: after 3 retries that brought nothing.
# Context7: /curl/curl, "--retry should resume"
fetch_large() {
	local had=0 got failed=0 status
	until status=$(request -C - -o "$1" -w '%header{x-cache-status}' "$2"); do
		got=0
		[ ! -f "$1" ] || got=$(wc -c <"$1")
		if [ "$got" -gt "$had" ]; then failed=0 had=$got; else failed=$((failed + 1)); fi
		[ "$failed" -le 3 ] || return 1
		sleep $((1 << failed))
	done
	# Only the runners' cache sends this header. Without the cache, their way to it asks OpenWrt's server, and the log says so.
	if [ -n "$status" ]; then status="cache $status"; else status="from the OpenWrt server"; fi
	echo "${1##*/}: $status"
}

# download <file> <sha256>
download() {
	# A runner names its cache of downloads in HTTP_CACHE. It asks OpenWrt's server for what it doesn't keep.
	local server=https://downloads.openwrt.org
	[ -z "${HTTP_CACHE:-}" ] || server=http://$HTTP_CACHE/downloads.openwrt.org
	fetch_large "$target/$1" "$server/releases/$release/targets/x86/64/$1"
	# The next run would go on with a wrong file.
	echo "$2  $target/$1" | sha256sum -c - >/dev/null || { rm "$target/$1"; return 1; }
}

# unpack <archive> <sha256> <folder> <tar option>...
unpack() {
	download "$1" "$2"
	tar -xf "$target/$1" -C "$target/$3" --no-same-owner "${@:4}"
	rm "$target/$1"
}

router_image() {
	[ ! -f "$target/router.img" ] || return 0
	download "$image" "$image_sha256"
	# OpenWrt appends metadata to the archive. gzip unpacks the image, warns about the rest and exits with 2.
	# Source: https://github.com/openwrt/openwrt/blob/v25.12.7/target/linux/x86/image/Makefile
	gzip -dcq "$target/$image" >"$target/router.img.new" || [ $? = 2 ]
	mv "$target/router.img.new" "$target/router.img"
	rm "$target/$image"
}

# The x86-64 image has no Wi-Fi. These are the packages a user would install for it, with simulated radios as the driver
# and all they depend on that the image lacks. apk checks them against OpenWrt's key in the root filesystem.
wifi_packages() {
	[ ! -d "$target/wifi" ] || return 0
	local work name file
	work=$(mktemp -d)
	mkdir "$work/root" "$work/cache" "$work/wifi"
	apk() {
		"$target/sdk/staging_dir/host/bin/apk" --root "$work/root" --arch x86_64 --cache-dir "$work/cache" \
			--keys-dir "$PWD/$target/rootfs/etc/apk/keys" \
			--repositories-file "$PWD/$target/rootfs/etc/apk/repositories.d/distfeeds.list" "$@"
	}
	apk add --quiet --initdb --usermode
	apk update --quiet
	apk fetch --quiet --recursive --output "$work/wifi" wpad-basic-mbedtls kmod-mac80211-hwsim iw
	while read -r name; do
		for file in "$work/wifi/$name"-[0-9]*.apk; do rm -f "$file"; done
	done < <(sed -n 's/^P://p' "$target/rootfs/lib/apk/db/installed")
	# apk exits with 0 when it can't find a package.
	ls "$work"/wifi/wpad-*.apk "$work"/wifi/kmod-mac80211-hwsim-*.apk "$work"/wifi/iw-*.apk >/dev/null
	mv "$work/wifi" "$target/wifi"
	rm -r "$work"
}

# What tests/feed.ts serves: the index of OpenWrt's feed `packages`, and the packages that Lanvyr's features install from it.
package_feed() {
	[ ! -d "$target/feed" ] || return 0
	local work url=https://downloads.openwrt.org/releases/$release/packages/x86_64/packages
	work=$(mktemp -d)
	mkdir "$work/root" "$work/feed"
	fetch -o "$work/feed/packages.adb" "$url/packages.adb"
	apk() {
		"$target/sdk/staging_dir/host/bin/apk" --root "$work/root" --arch x86_64 --no-cache \
			--keys-dir "$PWD/$target/rootfs/etc/apk/keys" --repository "$url/packages.adb" "$@"
	}
	apk add --quiet --initdb --usermode
	apk fetch --quiet --output "$work/feed" etherwake
	ls "$work"/feed/etherwake-*.apk >/dev/null
	mv "$work/feed" "$target/feed"
	rm -r "$work"
}

[ ! -f "$target/ready" ] || { router_image; wifi_packages; package_feed; exit 0; }
rm -rf .openwrt
mkdir -p "$target/sdk" "$target/rootfs"
unpack "$sdk" "$sdk_sha256" sdk --strip-components=1
unpack "$rootfs" "$rootfs_sha256" rootfs --exclude='./dev/*'
# Without a configuration, `make` opens an interactive menu.
make -C "$target/sdk" defconfig </dev/null >"$target/defconfig.log" 2>&1 || { cat "$target/defconfig.log" >&2; exit 1; }
router_image
wifi_packages
package_feed
ln -s "$release" .openwrt/current
touch "$target/ready"
