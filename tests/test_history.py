"""Feed synthetic logread output to the same parser as the router."""
from pathlib import Path
import tempfile, subprocess, os
parser=Path(__file__).resolve().parents[1]/'luci-app-dnscrypt-manager/root/usr/libexec/dnscrypt-manager/history.awk'
def check(lines):
    with tempfile.TemporaryDirectory() as d:
        subprocess.run([*os.environ.get('AWK','awk').split(),'-f',parser],cwd=d,input=lines,text=True,check=True)
        return (Path(d)/'summary').read_text().splitlines()
def cycle(pid,time,msgs):
    return ''.join(f'Fri Jan  1 11:00:{time} 2027 daemon.notice dnscrypt-proxy[{pid}]: {s}\n' for s in msgs)
end='Server with the lowest initial latency: alpha (rtt: 12ms), live servers: 2'
first=cycle(42,'01',['[alpha] OK (DNSCrypt) - rtt: 12ms','Anonymizing queries for [beta] via [relay]',
    '[beta] TIMEOUT','[beta] TIMEOUT','[gamma] Incorrect signature for provider name: secret',
    'Sorted latencies:','- 12ms alpha','- 31ms beta',end])
second=cycle(43,'02',['Anonymizing queries for [beta] via [relay]','Sorted latencies:',
    '- 16ms alpha','- 42ms beta',end])
data=check(first+first+cycle(42,'02',['[lost] TIMEOUT'])+second+cycle(43,'03',['[partial] TIMEOUT']))
assert data[0].startswith('2\t0\tFri Jan'),data
assert set(data[1:])=={'S:alpha\t2\t0\t0\t28','S:beta\t1\t1\t0\t42','S:gamma\t0\t0\t1\t0','R:relay\t1\t1\t0\t42'},data
single='Server with the lowest initial latency: one (rtt: 18ms), live servers: 1'
assert check(cycle(1,'01',[single]))[1]=='S:one\t1\t0\t0\t18'
large=check(cycle(1,'01',['Sorted latencies:']+['- 1ms s'+str(i) for i in range(600)]+[end]))
assert len(large)==513 and large[0].startswith('1\t1')
print('History tests passed')
# A confirmed reset drops the partial batch as well as previous totals.
with tempfile.TemporaryDirectory() as d:
    code=parser.read_text().replace('    print cycles,limited,first,last', '    if (first==stamp && stamp ~ /:01 /) system("echo reset > reset")\n    print cycles,limited,first,last')
    subprocess.run([*os.environ.get('AWK','awk').split(),code],cwd=d,input=first+second,text=True,check=True)
    data=(Path(d)/'summary').read_text().splitlines()
    assert data[0].startswith('1\t0\t') and 'S:alpha\t1\t0\t0\t16' in data,data
    assert not (Path(d)/'reset').exists()
