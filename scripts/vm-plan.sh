#!/usr/bin/env bash
# The plan of .forgejo/workflows/vm.yml: `run=false` in GITHUB_OUTPUT when a commit with a green job `vm` has the same files as
# this one, of those that `vm:router` names in `sources`. The commits that count:
#   pull request   its own earlier ones.
#   push           main's earlier ones, and the head of the pull request that it merges.
# Any other event, and an error of Forgejo's API, runs the tests. Another release of OpenWrt or of a tool is a changed file. A
# rebuilt package in OpenWrt's feed or in Ubuntu's isn't.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

finish() { # run, why
	echo "$2"
	echo "run=$1" >>"$GITHUB_OUTPUT"
	exit 0
}

mapfile -t sources < <(mise tasks info vm:router --json | jq -r '.sources[] | ":(glob)\(.)"')
[ ${#sources[@]} -gt 0 ] || finish true "The tests run: vm:router names no sources."

try() { # commit, the event of its run
	local statuses
	git diff --quiet "$1" HEAD -- "${sources[@]}" || return 0
	statuses=$(curl -fsS -H "Authorization: token $GITHUB_TOKEN" \
		"$GITHUB_SERVER_URL/api/v1/repos/$GITHUB_REPOSITORY/commits/$1/status?limit=50") ||
		finish true "The tests run: Forgejo's API gave no commit status."
	if jq -e --arg context "ci / vm ($2)" 'any(.statuses[]?; .context == $context and .status == "success")' <<<"$statuses" >/dev/null; then
		finish false "Nothing to test: ${1:0:12} is green ($2), with the same files."
	fi
}

case $GITHUB_EVENT_NAME in
	pull_request)
		while read -r commit; do try "$commit" pull_request; done \
			< <(git rev-list --max-count=20 HEAD^ --not "origin/$GITHUB_BASE_REF")
		;;
	push)
		if [[ $(git log -1 --format=%s) =~ \(#([0-9]+)\)$ ]]; then
			# The checkout keeps no login. The number can also be an issue's, which has no such ref.
			# shellcheck disable=SC2016 # git's shell reads the token
			if git -c credential.helper= -c credential.helper='!f() { echo username=x-access-token; echo "password=$GITHUB_TOKEN"; }; f' \
				fetch -q origin "refs/pull/${BASH_REMATCH[1]}/head"; then
				try "$(git rev-parse FETCH_HEAD)" pull_request
			fi
		fi
		while read -r commit; do try "$commit" push; done < <(git rev-list --first-parent --skip=1 --max-count=20 HEAD)
		;;
esac
finish true "The tests run: no green commit has the same files."
