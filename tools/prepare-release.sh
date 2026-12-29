#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
name=luci-app-dnscrypt-manager
version=$(sed -n 's/^PKG_VERSION:=//p' "$name/Makefile")
revision=$(sed -n 's/^PKG_RELEASE:=//p' "$name/Makefile")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(_beta[0-9]+)?$ && "$revision" =~ ^[0-9]+$ ]]
versioned="$name-$version-r$revision.apk"
cd dist
sha256sum -c SHA256SUMS
test -s "$versioned"
cp "$versioned" "$name.apk"
sha256sum "$name.apk" > "$name.apk.sha256"
sha256sum -c "$name.apk.sha256"
cmp "$versioned" "$name.apk"
