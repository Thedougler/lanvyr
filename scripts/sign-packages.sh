#!/usr/bin/env bash
# Signs packages in place, with the private key in LANVYR_SIGNING_KEY, and checks them against the public key:
#   scripts/sign-packages.sh <public key> <package>...
# .forgejo/workflows/release.yml calls it for each release. README.md says how to replace the key.
set -euo pipefail
apk=$(dirname "${BASH_SOURCE[0]}")/../.openwrt/current/sdk/staging_dir/host/bin/apk

work=$(mktemp -d)
trap 'rm -r "$work"' EXIT
mkdir "$work/keys"
cp "$1" "$work/keys/"
shift
(umask 077; printf '%s\n' "${LANVYR_SIGNING_KEY:?has no private key}" >"$work/private.pem")

# The SDK leaves its packages without a signature, and apk reads such a file only with --allow-untrusted.
# apk 3.0.5 signs only the first of several files. It exits with 0 when it can't sign one, so `verify` decides.
# Source: https://gitlab.alpinelinux.org/alpine/apk-tools/-/blob/v3.0.5/src/app_adbsign.c
for package; do
	"$apk" adbsign --allow-untrusted --reset-signatures --sign-key "$work/private.pem" "$package"
done
"$apk" verify --keys-dir "$work/keys" "$@"
