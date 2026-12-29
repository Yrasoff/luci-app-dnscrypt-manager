#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
PROG=/usr/sbin/dnscrypt-proxy
SERVICE=/etc/init.d/dnscrypt-proxy
CONFIG=/etc/dnscrypt-proxy2/dnscrypt-proxy.toml
NEWCONFIG="$CONFIG.apk-new"
DIR=${CONFIG%/*}
BACKUPS="$DIR/.dnscrypt-manager-backups"
PENDING="$BACKUPS/pending"
LOCK=/tmp/dnscrypt-manager.lock
STATE=/tmp/dnscrypt-manager-job.json
WORKER=/usr/libexec/dnscrypt-manager/worker
MAX_CONFIG=65536
MAX_LOG=32768
MAX_BACKUPS=20
export LC_ALL=C
umask 077

hash_file() { sha256sum "$1" 2>/dev/null | awk '{print $1}'; }
valid_hash() { printf '%s\n' "$1" | grep -Eq '^[0-9a-f]{64}$'; }
valid_backup() { printf '%s\n' "$1" | grep -Eq '^backup-[0-9]{8}-[0-9]{6}\.[A-Za-z0-9]{6}$'; }
safe_config() { [ -f "$CONFIG" ] && [ ! -L "$CONFIG" ] && [ -r "$CONFIG" ]; }
backup_dir() {
    [ ! -L "$BACKUPS" ] || return 1
    mkdir -p "$BACKUPS" && chmod 700 "$BACKUPS"
}
take_lock() { command -v flock >/dev/null 2>&1 || return 1; exec 9>"$LOCK"; flock -n 9; }
make_backup() {
    local count file
    backup_dir || return 1
    count=$(find "$BACKUPS" -maxdepth 1 -type f -name 'backup-*' | wc -l)
    [ "$count" -lt "$MAX_BACKUPS" ] || return 2
    file=$(mktemp "$BACKUPS/backup-$(date +%Y%m%d-%H%M%S).XXXXXX") || return 1
    if ! cp -p "$CONFIG" "$file" || ! chmod 600 "$file"; then rm -f "$file"; return 1; fi
    printf '%s\n' "${file##*/}"
}
replace_config() {
    # Preserve owner and mode of the original file; atomic rename on same filesystem.
    local source="$1" swap
    safe_config || return 1
    swap=$(mktemp "$DIR/.dcm-swap.XXXXXX") || return 1
    if ! cp -p "$CONFIG" "$swap" || ! cat "$source" > "$swap" || ! mv -f "$swap" "$CONFIG"; then
        rm -f "$swap"; return 1
    fi
}
setstate() {
    local stage="$1" code="$2" message="$3" backup="${4:-}" tmp
    tmp=$(mktemp "$STATE.XXXXXX") || return 1
    json_init; json_add_string stage "$stage"; json_add_int code "$code"
    json_add_string output "$(printf '%s' "$message" | tail -c "$MAX_LOG")"
    json_add_string backup "$backup"
    if json_dump > "$tmp"; then mv -f "$tmp" "$STATE"; else rm -f "$tmp"; return 1; fi
}
write_pending() {
    local backup="$1" oldhash="$2" newhash="$3" tmp
    tmp=$(mktemp "$BACKUPS/.pending.XXXXXX") || return 1
    printf '%s\n%s\n%s\n' "$backup" "$oldhash" "$newhash" > "$tmp" &&
        mv -f "$tmp" "$PENDING" && sync
}
recover_pending() {
    # Never overwrite unrelated external edits. Restore only our own trial candidate.
    local mode="$1" backup oldhash newhash current
    [ -e "$PENDING" ] || return 0
    [ -f "$PENDING" ] && [ ! -L "$PENDING" ] || return 1
    { IFS= read -r backup; IFS= read -r oldhash; IFS= read -r newhash; } < "$PENDING" || return 1
    valid_backup "$backup" && valid_hash "$oldhash" && valid_hash "$newhash" || return 1
    [ -f "$BACKUPS/$backup" ] && [ ! -L "$BACKUPS/$backup" ] && safe_config || return 1
    [ "$(hash_file "$BACKUPS/$backup")" = "$oldhash" ] || return 1
    current=$(hash_file "$CONFIG")
    if [ "$current" = "$newhash" ]; then
        replace_config "$BACKUPS/$backup" || return 1
        sync
        if [ "$mode" = live ]; then
            timeout -s KILL 15 "$SERVICE" restart >/dev/null 2>&1 || return 1
        fi
    elif [ "$current" != "$oldhash" ]; then
        return 1
    elif [ "$mode" = live ]; then
        # The file may already have been recovered after a failed restart.
        timeout -s KILL 15 "$SERVICE" restart >/dev/null 2>&1 || return 1
    fi
    rm -f "$PENDING" || return 1
    sync
}
