#!/usr/bin/env bash
# Attaches the packages in dist/ and the public key they are signed with to the release with the ID $RELEASE, of version
# $VERSION. .forgejo/workflows/release.yml calls it. A second run replaces the files of the first.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

files=(openwrt/lanvyr.pem)
for package in openwrt/*/; do files+=("dist/$(basename "$package")-$VERSION"-r*.apk); done
for file in "${files[@]}"; do
	[ -f "$file" ] || { echo "$file is missing: the build isn't version $VERSION" >&2; exit 1; }
done

# Context7: /openapi/codeberg_swagger_v1_json, "repoCreateReleaseAttachment"
assets=$GITHUB_SERVER_URL/api/v1/repos/$GITHUB_REPOSITORY/releases/$RELEASE/assets
api() { curl -fsS -H "Authorization: token $GITHUB_TOKEN" "$@"; }
there=$(api "$assets")
for file in "${files[@]}"; do
	name=${file##*/}
	# Forgejo keeps two files of the same name.
	for id in $(jq --arg name "$name" '.[] | select(.name == $name) | .id' <<<"$there"); do
		api -X DELETE "$assets/$id"
	done
	api -F "attachment=@$file" "$assets?name=$name" >/dev/null
	echo "Attached $name"
done
