#!/usr/bin/env bash
# Builds the OpenWrt packages in openwrt/ with the official SDK, into dist/. `mise run package` calls it, with the
# frontend already built and the SDK in place (scripts/setup-openwrt.sh).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f apps/frontend/build/lanvyr.html ] || { echo "Build the frontend first: mise run build" >&2; exit 1; }

sdk=$PWD/.openwrt/current/sdk

LANVYR_VERSION=$(jq -r '."." // "0.0.0"' .release-please-manifest.json)
export LANVYR_VERSION
rm -rf "$sdk/package/lanvyr" "$sdk"/bin/packages dist
mkdir -p "$sdk/package/lanvyr" dist
cp -R openwrt/. "$sdk/package/lanvyr/"
# The build has an index.html too. That path belongs to LuCI's package.
mkdir "$sdk/package/lanvyr/lanvyr-web/www"
cp -R apps/frontend/build/lanvyr.html apps/frontend/build/lanvyr "$sdk/package/lanvyr/lanvyr-web/www/"
# uhttpd can't compress. The files keep their names, because it takes the media type from them, and uhttpd.json tells the
# browser. Fonts are compressed already. Only the compressed copy is there: every browser accepts gzip.
find "$sdk/package/lanvyr/lanvyr-web/www/lanvyr/immutable" -type f \( -name '*.js' -o -name '*.css' \) \
	-exec sh -c 'for file; do gzip -9n "$file" && mv "$file.gz" "$file"; done' sh {} +
goals=()
for package in openwrt/*/; do
	name=$(basename "$package")
	cp LICENSE "$sdk/package/lanvyr/$name/"
	# What `make package/<name>/clean` removes.
	rm -rf "$sdk"/build_dir/target-*/"$name"-* "$sdk"/staging_dir/target-*/stamp/."$name"_installed "$sdk"/staging_dir/target-*/packages/"$name".list
	goals+=("package/$name/compile")
done
# In one run, because each reads every package of the SDK first.
make -C "$sdk" "${goals[@]}" V=s </dev/null
find "$sdk/bin/packages" -name 'lanvyr-*.apk' -exec cp {} dist/ \;
ls -l dist
