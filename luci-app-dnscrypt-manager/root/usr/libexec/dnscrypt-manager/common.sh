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

# Rule revisions are immutable, content-addressed, and never written over a
# user-supplied path. The TOML points to a new file only after explicit apply.
MAX_RULES=65536
MAX_RULE_REVISIONS=96
RULEDIR="$DIR/dcm-rules"
rule_kind() {
    case "$1" in blocked_names|allowed_names|blocked_ips|allowed_ips|forwarding_rules|cloaking_rules) return 0;; *) return 1;; esac
}
rule_path() {
    local relative
    RULE_PATH=
    [ -n "$1" ] || return 0
    case "$1" in "$DIR/"*) relative=${1#"$DIR/"};; /*) return 1;; *) relative="$1";; esac
    [ "${#relative}" -le 240 ] || return 1
    printf '%s\n' "$relative" | grep -Eq '^([A-Za-z0-9][A-Za-z0-9._-]*/)*[A-Za-z0-9][A-Za-z0-9._-]*\.(txt|list|rules)$' || return 1
    # Reject embedded newlines (grep matches lines separately).
    [ "$(printf '%s' "$relative" | wc -l)" -eq 0 ] || return 1
    RULE_PATH="$DIR/$relative"
    [ "$(readlink -f "$DIR")" = "$DIR" ] &&
        [ "$(readlink -f "${RULE_PATH%/*}")" = "${RULE_PATH%/*}" ] &&
        [ -d "${RULE_PATH%/*}" ] && [ ! -L "$RULE_PATH" ] || return 1
    if [ -e "$RULE_PATH" ]; then
        [ -f "$RULE_PATH" ] && [ "$(readlink -f "$RULE_PATH")" = "$RULE_PATH" ] &&
            [ "$(ls -ldn "$RULE_PATH" 2>/dev/null | awk 'NR==1 {print $2}')" = 1 ] || return 1
    fi
}
rule_text() {
    # Text only: allow tabs, LF, CR, printable ASCII and UTF-8 bytes.
    [ "$(printf '%s' "$1" | tr -d '\011\012\015\040-\176\200-\377' | wc -c)" -eq 0 ]
}
rule_snapshot() {
    RULE_ERROR=rule_path
    rule_path "$1" || return 1
    RULE_CONTENT= RULE_HASH=missing RULE_STATE=missing
    [ -n "$RULE_PATH" ] && [ -e "$RULE_PATH" ] || return 0
    RULE_ERROR=rule_size
    local bytes
    bytes=$(wc -c < "$RULE_PATH") || return 1
    [ "$bytes" -le "$MAX_RULES" ] || return 1
    RULE_ERROR=rule_text
    # A sentinel preserves trailing line breaks; compare length and digest to
    # detect binary NUL bytes or changes during read. Never read a device.
    RULE_CONTENT=$(head -c "$((MAX_RULES + 1))" "$RULE_PATH" && printf .) || return 1
    RULE_CONTENT=${RULE_CONTENT%.}
    [ "$(printf '%s' "$RULE_CONTENT" | wc -c)" = "$bytes" ] && rule_text "$RULE_CONTENT" || return 1
    RULE_HASH=$(printf '%s' "$RULE_CONTENT" | sha256sum | awk '{print $1}')
    RULE_ERROR=conflict
    valid_hash "$RULE_HASH" && [ "$(hash_file "$RULE_PATH")" = "$RULE_HASH" ] || return 1
    RULE_STATE=ok
}
rule_store() {
    local kind="$1" content="$2" digest destination count tmp
    RULE_ERROR=storage
    [ ! -L "$RULEDIR" ] && [ "$(readlink -f "$DIR")" = "$DIR" ] || return 1
    if [ ! -e "$RULEDIR" ]; then mkdir -m 700 "$RULEDIR" || return 1; fi
    [ -d "$RULEDIR" ] && [ "$(readlink -f "$RULEDIR")" = "$RULEDIR" ] &&
        [ "$(ls -ldn "$RULEDIR" 2>/dev/null | awk 'NR==1 {print $1 " " $3}')" = "drwx------ $(id -u)" ] || return 1
    digest=$(printf '%s' "$content" | sha256sum | awk '{print $1}')
    valid_hash "$digest" || return 1
    RULE_REVISION="dcm-rules/$kind-$digest.txt"
    destination="$DIR/$RULE_REVISION"
    if [ -e "$destination" ] || [ -L "$destination" ]; then
        RULE_ERROR=conflict
        # Identical content is reused. A collision, link or external mutation
        # is never overwritten.
        rule_path "$RULE_REVISION" && [ -f "$destination" ] &&
            [ "$(hash_file "$destination")" = "$digest" ] || return 1
        return 0
    fi
    RULE_ERROR=rule_limit
    count=$(find "$RULEDIR" -maxdepth 1 -type f -name '*.txt' | wc -l)
    [ "$count" -lt "$MAX_RULE_REVISIONS" ] || return 1
    RULE_ERROR=storage
    tmp=$(mktemp "$RULEDIR/.revision.XXXXXX") || return 1
    # Publish using a hard link with exclusive destination creation, then
    # unlink the private temporary name. This cannot replace an existing file.
    if ! printf '%s' "$content" > "$tmp" || ! chmod 600 "$tmp" ||
        ! ln "$tmp" "$destination"; then
        rm -f "$tmp"; return 1
    fi
    rm -f "$tmp" || return 1
    sync
}
