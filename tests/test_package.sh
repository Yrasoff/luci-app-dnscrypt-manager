#!/bin/bash
set -euo pipefail
ib=$(realpath "${1:?ImageBuilder path}")
apk="$ib/staging_dir/host/bin/apk"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
pkg="$PWD/luci-app-dnscrypt-manager"
version=$(sed -n 's/^PKG_VERSION:=//p' "$pkg/Makefile")
revision=$(sed -n 's/^PKG_RELEASE:=//p' "$pkg/Makefile")
mkdir -p "$tmp/root"
for dep in luci-base dnscrypt-proxy2 rpcd jshn jsonfilter coreutils-timeout; do
  "$apk" mkpkg --info "name:$dep" --info 'version:1.0-r1' --info 'arch:noarch' --output "$tmp/$dep.apk"
done
"$apk" --allow-untrusted --root "$tmp/root" --initdb --no-network --no-scripts --usermode --force-non-repository add "$tmp"/*.apk "$PWD/dist/luci-app-dnscrypt-manager-$version-r$revision.apk"
diff -r "$pkg/htdocs" "$tmp/root/www"
diff -r "$pkg/root/usr/libexec" "$tmp/root/usr/libexec"
diff -r "$pkg/root/usr/share" "$tmp/root/usr/share"
test -x "$tmp/root/usr/libexec/rpcd/dnscrypt-manager"
test -x "$tmp/root/usr/libexec/rpcd/dnscrypt-manager-update"
test -s "$tmp/root/usr/lib/lua/luci/i18n/dnscrypt-manager.ru.lmo"
test -x "$tmp/root/etc/init.d/dnscrypt-manager-recovery"
test -x "$tmp/root/etc/init.d/dnscrypt-manager-stats"
test -x "$tmp/root/usr/libexec/dnscrypt-manager/collect"
test -x "$tmp/root/usr/libexec/dnscrypt-manager/worker"
test ! -e "$tmp/root/etc/init.d/dnscrypt-proxy"
test ! -e "$tmp/root/etc/dnscrypt-proxy2"
test ! -e "$tmp/root/etc/config/firewall"
echo "APK contents and isolated installation OK"
