#!/bin/bash
set -euo pipefail
out=$(realpath -m "${1:?Output path required}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
ref=c4a6d02cc7113120b6b297552f4464cb2c711bee
base="https://raw.githubusercontent.com/openwrt/luci/$ref/modules/luci-base/src"
mkdir -p "$work/lib" "$work/contrib"
for f in Makefile po2lmo.c lib/lmo.c lib/lmo.h lib/plural_formula.y contrib/lemon.c contrib/lempar.c; do
    curl -fsSL --retry 3 "$base/$f" -o "$work/$f"
done
make -C "$work" po2lmo
install -m 755 "$work/po2lmo" "$out"
