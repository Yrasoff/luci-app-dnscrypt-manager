#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
name=luci-app-dnscrypt-manager
ver="$(sed -n 's/^PKG_VERSION:=//p' "$name/Makefile")-r$(sed -n 's/^PKG_RELEASE:=//p' "$name/Makefile")"
ib=$(realpath "${1:?Usage: ./build.sh OPENWRT_IMAGEBUILDER [PO2LMO]}")
out="$PWD/dist"
mkdir -p "$out"
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
pkg="$stage/pkg"
mkdir -p "$pkg/www" "$pkg/usr/lib/lua/luci/i18n"
cp -R "$name/htdocs/." "$pkg/www/"
cp -R "$name/root/." "$pkg/"
chmod 0755 "$pkg/usr/libexec/rpcd/dnscrypt-manager-update" "$pkg/usr/libexec/rpcd/dnscrypt-manager" "$pkg/usr/libexec/dnscrypt-manager/worker" "$pkg/etc/init.d/dnscrypt-manager-recovery" "$pkg/etc/init.d/dnscrypt-manager-stats" "$pkg/usr/libexec/dnscrypt-manager/collect"
if [ "$#" -ge 2 ]; then
    po2lmo=$(realpath "$2")
else
    po2lmo="$stage/po2lmo"
    bash tools/build-po2lmo.sh "$po2lmo"
fi
mkdir -p "$pkg/usr/lib/lua/luci/i18n"
"$po2lmo" "$name/po/ru/dnscrypt-manager.po" "$pkg/usr/lib/lua/luci/i18n/dnscrypt-manager.ru.lmo"
# Only LuCI/RPC metadata is refreshed. DNSCrypt itself is never stopped or restarted.
cat > "$stage/refresh" <<'SCRIPT'
#!/bin/sh
[ -z "${IPKG_INSTROOT:-}" ] || exit 0
rm -f /tmp/luci-indexcache* /tmp/luci-modulecache* 2>/dev/null || true
if [ -x /etc/init.d/rpcd ]; then
    (sleep 3; /etc/init.d/rpcd restart) </dev/null >/dev/null 2>&1 &
fi
exit 0
SCRIPT
chmod 0755 "$stage/refresh"
# Only manager-owned services are affected.
cp "$stage/refresh" "$stage/install"
sed -i '/^exit 0$/i [ ! -x /etc/init.d/dnscrypt-manager-recovery ] || /etc/init.d/dnscrypt-manager-recovery enable >/dev/null 2>\&1' "$stage/install"
sed -i '/^exit 0$/i /etc/init.d/dnscrypt-manager-stats enable\n/etc/init.d/dnscrypt-manager-stats restart' "$stage/install"
cat > "$stage/stop" <<'SCRIPT'
#!/bin/sh
[ -z "${IPKG_INSTROOT:-}" ] || exit 0
/etc/init.d/dnscrypt-manager-stats stop
/etc/init.d/dnscrypt-manager-stats disable
[ -L /tmp/dnscrypt-manager-stats ] || rm -f /tmp/dnscrypt-manager-stats/summary 2>/dev/null || true
exit 0
SCRIPT
chmod 0755 "$stage/stop"
cp "$stage/refresh" "$stage/remove"
sed -i '/^exit 0$/i rm -f /etc/rc.d/S17dnscrypt-manager-recovery' "$stage/remove"
chmod 0755 "$stage/install" "$stage/remove"
export STAGING_DIR_HOST="$ib/staging_dir/host"
bin="$STAGING_DIR_HOST/bin"
export SOURCE_DATE_EPOCH=1798531200
d="$pkg/lib/apk/packages"
mkdir -p "$d"
(cd "$pkg"; find . -type f -printf '/%P\n' | sort) > "$stage/list"
cp "$stage/list" "$d/$name.list"
find "$pkg" -exec touch -d "@$SOURCE_DATE_EPOCH" {} +
"$bin/fakeroot" -- "$bin/apk" mkpkg \
    --info "name:$name" --info "version:$ver" --info 'arch:noarch' \
    --info 'license:GPL-3.0-only' --info 'depends:luci-base dnscrypt-proxy2 rpcd jshn jsonfilter coreutils-timeout' \
    --info 'description:Управление DNSCrypt Proxy через LuCI' \
    --script "post-install:$stage/install" --script "post-upgrade:$stage/install" --script "pre-deinstall:$stage/stop" --script "post-deinstall:$stage/remove" \
    --files "$pkg" --output "$out/$name-$ver.apk"
"$bin/apk" --allow-untrusted verify "$out/$name-$ver.apk"
(cd "$out"; sha256sum "$name-$ver.apk" > SHA256SUMS)
