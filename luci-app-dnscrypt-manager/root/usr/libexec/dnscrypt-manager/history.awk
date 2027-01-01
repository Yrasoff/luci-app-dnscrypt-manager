# SPDX-License-Identifier: GPL-3.0-only
# Run in a private tmpfs directory. No message text is passed to the shell.
BEGIN { OFS="\t"; cycles=0; limited=0; first=""; last="" }
function clear_batch() {
    delete result; delete via; count=0; links=0; sorted=0
}
function valid(s) { return length(s)<=96 && s ~ /^[a-zA-Z0-9_.:+-]+$/ }
function add(k,r) {
    if (!(k in ok)) {
        if (total>=512) { limited=1; return }
        total++; ok[k]=timeout[k]=bad[k]=sum[k]=0
    }
    if (r=="T") timeout[k]++
    else if (r=="S") bad[k]++
    else { ok[k]++; sum[k]+=r }
}
function finish(   name,k,token,slot) {
    if (!count) { clear_batch(); return }
    # Ignore recent cycles replayed by logread after reconnecting to logd.
    if (stamp!="-") {
        token=pid SUBSEP stamp
        if (token in seen) { clear_batch(); return }
        slot=cycles%128
        if (slot in recent) delete seen[recent[slot]]
        seen[token]=1
        recent[slot]=token
    }
    for (name in result) {
        add("S:" name,result[name])
        if (name in via) add("R:" via[name],result[name])
    }
    cycles++
    if (first=="") first=stamp
    last=stamp
    print cycles,limited,first,last > "pending"
    for (k in ok) printf "%s\t%d\t%d\t%d\t%.0f\n",k,ok[k],timeout[k],bad[k],sum[k] > "pending"
    close("pending")
    if (system("mv -f pending summary")!=0) exit 1
    clear_batch()
}
function record(n,r) {
    if (!valid(n)) return
    if (!(n in result)) {
        if (count>=512) {limited=1;return}
        count++
    }
    # A previous RTT may remain in the sorted list after a failed refresh.
    if (result[n]=="S" || (result[n]=="T" && r!="S")) return
    result[n]=r
}
match($0,/dnscrypt-proxy\[[0-9]+\]: /) {
    # Check the private reset marker without forking on ordinary events.
    if ((getline flag < "reset") > 0) {
        clear_batch()
        delete ok; delete timeout; delete bad; delete sum
        cycles=0; total=0; limited=0; first=""; last=""
        if (system("rm -f summary pending reset")!=0) exit 1
    }
    close("reset")
    prefix=substr($0,1,RSTART-1)
    id=substr($0,RSTART,RLENGTH)
    msg=substr($0,RSTART+RLENGTH)
    if (pid!=id) {clear_batch();pid=id}
    stamp="-"
    if (match(prefix,/^[A-Za-z]+ [A-Za-z]+ +[0-9]+ [0-9:]+ [0-9]+/)) stamp=substr(prefix,1,RLENGTH)
    if (msg ~ /^Anonymizing queries for \[/) {
        split(msg,a,/[][]/)
        if (valid(a[2]) && valid(a[4]) && !(a[2] in via)) {
            if (links<512) { via[a[2]]=a[4]; links++ } else limited=1
        }
    } else if (msg ~ /^\[[^]]+\] (TIMEOUT|Incorrect signature)/) {
        split(msg,a,/[][]/); record(a[2],a[3]~/^ TIMEOUT/?"T":"S")
    } else if (msg ~ /^\[[^]]+\] OK .* - rtt: [0-9]+ms/) {
        split(msg,a,/[][]/); sub(/^.* - rtt: /,"",msg); record(a[2],msg+0)
    } else if (msg ~ /^Sorted latencies:/) sorted=1
    else if (sorted && msg ~ /^- +[0-9]+ms /) {
        split(msg,a," "); record(a[3],a[2]+0)
    } else if (msg ~ /^Server with the lowest initial latency: .*live servers: [0-9]+/) {
        if (msg ~ /live servers: 1$/) {
            sub(/^Server with the lowest initial latency: /,"",msg)
            split(msg,a," ");record(a[1],a[3]+0)
        }
        finish()
    } else if (msg ~ /^dnscrypt-proxy is waiting for at least one server to be reachable/) finish()
}
