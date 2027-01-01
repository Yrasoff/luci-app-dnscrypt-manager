#!/usr/bin/env python3
"""Exercise real shell logic with a fake router, service and jshn.
Runs no real DNS requests, root operations, or configuration changes."""
import base64, hashlib, json, os, pathlib, subprocess, tempfile, time, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
PACKAGE=ROOT/'luci-app-dnscrypt-manager'
SOURCE=PACKAGE/'root/usr/libexec/rpcd/dnscrypt-manager'
COMMON=PACKAGE/'root/usr/libexec/dnscrypt-manager/common.sh'
WORKER=PACKAGE/'root/usr/libexec/dnscrypt-manager/worker'

def write_executable(path, content):
    path.write_text(content)
    path.chmod(0o755)
def digest(b): return hashlib.sha256(b).hexdigest()

class RPCTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.d=pathlib.Path(self.temp.name)
        self.calllog=self.d/'calls'
        self.config=self.d/'dnscrypt-proxy.toml'
        self.original=b'# config\nserver_names = ["example"]\n[monitoring_ui]\nenabled = false\n\n'
        self.config.write_bytes(self.original)
        self.config.chmod(0o640)
        self.incoming=self.d/'dnscrypt-proxy.toml.apk-new'
        self.incoming.write_text('# new example\n')
        self.jshn=self.d/'jshn.sh'
        self.jshn.write_text("""export TEST_JSON="$TEST_ROOT/json.$$" TEST_INPUT="$TEST_ROOT/input.$$"
json_init() { printf '{}' > "$TEST_JSON"; export TEST_CONTEXT=root; }
json_add_string() { python3 "$TEST_HELPER" string "$1" "$2"; }
json_add_boolean() { python3 "$TEST_HELPER" boolean "$1" "$2"; }
json_add_int() { python3 "$TEST_HELPER" integer "$1" "$2"; }
json_add_array() { python3 "$TEST_HELPER" array "$1" ""; export TEST_CONTEXT=array; }
json_add_object() { python3 "$TEST_HELPER" object "" ""; export TEST_CONTEXT=item; }
json_close_object() { export TEST_CONTEXT=array; }
json_close_array() { export TEST_CONTEXT=root; }
json_dump() { cat "$TEST_JSON"; printf '\\n'; }
json_load() { printf '%s' "$1" > "$TEST_INPUT"; python3 -m json.tool "$TEST_INPUT" >/dev/null 2>&1; }
json_get_var() { value=$(python3 -c 'import json,sys; print(str(json.load(open(sys.argv[1])).get(sys.argv[2],"")),end=".")' "$TEST_INPUT" "$2"); export "$1=${value%.}"; }
""")
        helper=self.d/'helper.py'
        helper.write_text("""import json,sys,os
p=os.environ['TEST_JSON']
d=json.load(open(p))
t,k,v=sys.argv[1:]
context=os.environ.get('TEST_CONTEXT','root')
if t=='array':d[k]=[]
elif t=='object':d['items'].append({})
else:
 target=d['items'][-1] if context=='item' else d
 target[k]=bool(int(v)) if t=='boolean' else int(v) if t=='integer' else v
with open(p,'w') as f: json.dump(d,f)
""")
        self.prog=self.d/'dnscrypt-proxy'
        self.service=self.d/'service'
        write_executable(self.prog,'''#!/bin/sh
if [ "$1" = -version ]; then echo 2.1.15; exit; fi
printf '%s\\n' "$*" >> "$TEST_CALLS"
case "$3" in
-check)
  if grep -q INVALID_TOML "$2"; then echo "Invalid config"; exit 1; fi
  printf 'Configuration OK\\n'; exit 0 ;;
-list-all)
  if grep -q CATALOG_ERROR "$2"; then echo "catalog unavailable" >&2; exit 1; fi
  printf '%s\n' '[{"name":"example","proto":"DNSCrypt"},{"name":"anon-example","proto":"DNSCrypt relay"}]'; exit 0 ;;
-resolve)
  if grep -q BROKEN_DNS "$2"; then printf 'IPv4 addresses: -\\n'; exit 0; fi
  printf 'IPv4 addresses: 192.0.2.1\\n'; exit 0 ;;
*) exit 7;;
esac
''')
        write_executable(self.service,'''#!/bin/sh
case "$1" in
status|enabled) exit 0;;
start|stop|restart|enable|disable) printf '%s\\n' "$1" >> "$TEST_CALLS"; exit 0;;
*) exit 7;;
esac
''')
        write_executable(self.d/'logread', '''#!/bin/sh
echo "daemon.notice dnscrypt-proxy: startup"
echo "unrelated syslog message"
echo 'daemon.notice dnscrypt-proxy[42]: [resolver] TIMEOUT'
echo 'daemon.notice dnscrypt-proxy[42]: private query'
echo "daemon.err dnscrypt-proxy: query failed"
''')
        write_executable(self.d/'jsonfilter', '''#!/bin/sh
python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); q=sys.argv[2]; print("\\n".join(str(x[q[5:]]) for x in d) if q.startswith("@[*].") else (json.dumps(d.get(q[2:])) if isinstance(d.get(q[2:]), (dict,list)) else d.get(q[2:],"")))' "$2" "$4"
''')
        write_executable(self.d/'sync','#!/bin/sh\nexit 0\n')
        write_executable(self.d/'sleep','#!/bin/sh\nexit 0\n')
        write_executable(self.d/'logger','#!/bin/sh\nexit 0\n')
        self.worker=self.d/'worker'
        self.common=self.d/'common.sh'
        self.script=self.d/'rpc'
        code=COMMON.read_text().replace('/usr/sbin/dnscrypt-proxy',str(self.prog)).replace('/etc/init.d/dnscrypt-proxy',str(self.service)).replace('/etc/dnscrypt-proxy2/dnscrypt-proxy.toml',str(self.config)).replace('/tmp/dnscrypt-manager.lock',str(self.d/'lock')).replace('/tmp/dnscrypt-manager-job.json',str(self.d/'job.json')).replace('/usr/libexec/dnscrypt-manager/worker',str(self.worker))
        self.common.write_text(code)
        for src,target in [(WORKER,self.worker),(SOURCE,self.script)]:
            code=src.read_text().replace('/usr/share/libubox/jshn.sh',str(self.jshn)).replace('/usr/libexec/dnscrypt-manager/common.sh',str(self.common))
            code=code.replace('/tmp/dnscrypt-manager-stats',str(self.d/'stats')).replace('/etc/init.d/dnscrypt-manager-stats',str(self.d/'stats-service')).replace('$3==0', '$3=='+str(os.getuid()))
            write_executable(target,code)
        self.env=os.environ|{'TEST_ROOT':str(self.d),'TEST_HELPER':str(helper),'TEST_CALLS':str(self.calllog),'PATH':str(self.d)+':'+os.environ['PATH']}
        self.backups=self.d/'.dnscrypt-manager-backups'
    def tearDown(self):
        self.temp.cleanup()
    def rpc(self,*args,body='{}'):
        r=subprocess.run([str(self.script),*args],input=body,text=True,capture_output=True,env=self.env,timeout=25,check=True)
        return json.loads(r.stdout)
    def job(self,mode,content,expected=None):
        return self.rpc('call','edit',body=json.dumps({'mode':mode,'content':content,'expected':expected or digest(self.config.read_bytes())}))
    def wait(self):
        for _ in range(150):
            r=self.rpc('call','job')
            if r.get('stage') in ('checked','saved','applied','rolled_back','failed','recovery_required','unchanged'):
                # State may be written just before lock release. Wait until lock is free.
                for _ in range(30):
                    if subprocess.run(['flock','-n',str(self.d/'lock'),'true'],capture_output=True).returncode==0:break
                    time.sleep(.05)
                return r
            time.sleep(.1)
        self.fail('worker did not finish')
    def assert_original(self): self.assertEqual(self.config.read_bytes(),self.original)
    def test_list_acl(self):
        methods=self.rpc('list')
        acl=json.loads((PACKAGE/'root/usr/share/rpcd/acl.d/luci-app-dnscrypt-manager.json').read_text())['luci-app-dnscrypt-manager']
        read=set(acl['read']['ubus']['dnscrypt-manager']);write=set(acl['write']['ubus']['dnscrypt-manager'])
        self.assertEqual(read,{'status','configuration','logs','analysis','history','backups','job','metrics'})
        self.assertEqual(write,{'reset_history','catalog','check','control','edit','restore','delete_backup','recover','diagnose','rule_file','rule_stage'})
        self.assertEqual(set(methods),read|write)
    def test_status(self):
        r=self.rpc('call','status')
        for k in ['running','enabled','installed','monitoring_section','config_present','apk_new','service_present']:
            self.assertTrue(r[k],k)
        self.assertEqual(r['version'],'2.1.15');self.assertEqual(r['app_version'],'0.8.0-beta.2')
        self.incoming.unlink();self.assertFalse(self.rpc('call','status')['apk_new'])
    def test_monitoring_metrics_and_diagnostic(self):
        token=base64.b64encode(b'dnscrypt-manager:'+b'0'*32).decode()
        fixture={"total_queries":123,"queries_per_second":1.5,"uptime_seconds":100.5,
                 "cache_hit_ratio":0.5,"cache_hits":50,"cache_misses":50,"avg_response_time":8.4,
                 "blocked_queries":23,"resolver_health":[{"name":"test","proto":"DNSCrypt","status":"healthy"}],
                 "query_types":[{"type":"A","count":123}],"top_domains":[{"domain":"secret.example"}],
                 "recent_queries":[{"client_ip":"192.168.1.23","domain":"secret.example"}]}
        (self.d/'metrics.json').write_text(json.dumps(fixture))
        write_executable(self.d/'nc', """#!/bin/sh
[ "$#" = 2 ] && [ "$1" = 127.0.0.1 ] && [ "$2" = 9085 ] || exit 9
cat > "$TEST_ROOT/request"
printf 'HTTP/1.0 %s Test\r\nContent-Type: application/json\r\nConnection: close\r\n\r\n' "$(cat "$TEST_ROOT/httpstatus")"
cat "$TEST_ROOT/metrics.json"
""")
        (self.d/'httpstatus').write_text('200')
        r=self.rpc('call','metrics',body=json.dumps({'auth':token}))
        self.assertEqual(r['total_queries'],'123')
        self.assertEqual(json.loads(r['resolver_health']),fixture['resolver_health'])
        self.assertNotIn('secret.example',json.dumps(r))
        self.assertNotIn('192.168.1.23',json.dumps(r))
        self.assertIn('GET /api/metrics HTTP/1.0', (self.d/'request').read_text())
        self.assertIn('Authorization: Basic '+token, (self.d/'request').read_text())
        (self.d/'httpstatus').write_text('401')
        self.assertEqual(self.rpc('call','metrics',body=json.dumps({'auth':token}))['error'],'monitoring_auth')
        (self.d/'httpstatus').write_text('302')
        self.assertEqual(self.rpc('call','metrics',body=json.dumps({'auth':token}))['error'],'monitoring_unavailable')
        self.assertEqual(self.rpc('call','metrics',body=json.dumps({'auth':token+'\\r\\n'}))['error'],'invalid_request')
        (self.d/'httpstatus').write_text('200')
        (self.d/'metrics.json').write_text('{"total_queries":123}')
        self.assertEqual(self.rpc('call','metrics',body=json.dumps({'auth':token}))['error'],'monitoring_response')
        self.assertTrue(self.rpc('call','diagnose',body=json.dumps({'domain':'example.org'}))['resolved'])
        for bad in ['example.org,8.8.8.8','--help','x; reboot','a..b','a\\nb','x'*254]:
            self.assertEqual(self.rpc('call','diagnose',body=json.dumps({'domain':bad}))['error'],'invalid_domain')
        self.assert_original()
    def test_preview_exact(self):
        r=self.rpc('call','configuration')
        self.assertEqual(r['current'].encode(),self.original)
        self.assertEqual(r['current_hash'],digest(self.original))
        self.assertEqual(r['incoming'],'# new example\n')
        self.config.write_text('a'*65537)
        r=self.rpc('call','configuration');self.assertEqual(r['current_state'],'too_large');self.assertNotIn('current',r)
    def test_logs(self):
        self.assertEqual(self.rpc('call','analysis')['log'],'42: [resolver] TIMEOUT')
        r=self.rpc('call','logs')
        self.assertIn('query failed',r['log']);self.assertNotIn('unrelated',r['log'])
    def test_history_reset(self):
        stats=self.d/'stats'
        stats.mkdir(mode=0o700)
        (stats/'summary').write_text('old counters')
        write_executable(self.d/'stats-service','#!/bin/sh\ntest "$1" = running\n')
        self.assertEqual(self.rpc('call','history')['data'],'old counters')
        self.assertEqual(self.rpc('call','reset_history')['error'],'invalid_action')
        self.assertFalse((stats/'reset').exists())
        self.assertTrue(self.rpc('call','reset_history',body='{"confirm":"reset"}')['running'])
        self.assertTrue((stats/'fresh').exists())
        self.assertTrue((stats/'reset').exists())
        self.assertNotIn('data',self.rpc('call','history'))
        self.assertEqual(self.config.read_bytes(),self.original)
    def test_log_window(self):
        write_executable(self.d/'logread', "#!/bin/sh\nawk 'BEGIN{for(i=1;i<=1800;i++)print \"dnscrypt-manager: \" i}'\n")
        r=self.rpc('call','logs')
        self.assertEqual(r['omitted'],200)
        self.assertEqual(len(r['log'].splitlines()),1600)
        self.assertTrue(r['log'].startswith('dnscrypt-manager: 201\n'))
        self.assertTrue(r['log'].endswith('1800'))
    def test_catalog(self):
        r=self.rpc('call','catalog')
        self.assertEqual(r['code'],0)
        self.assertEqual(r['names'].splitlines(),['example','anon-example'])
        self.assertEqual(r['protos'].splitlines(),['DNSCrypt','DNSCrypt relay'])
        self.assert_original()
        self.assertIn('-list-all -include-relays -json',self.calllog.read_text())
        self.config.write_bytes(self.original+b'# CATALOG_ERROR\n')
        r=self.rpc('call','catalog')
        self.assertEqual(r['code'],1)
        self.assertIn('catalog unavailable',r['output'])
        self.assertNotIn('names',r)
    def test_service_controls(self):
        self.assertEqual(self.rpc('call','check')['code'],0)
        for action in ['start','stop','restart','enable','disable']:
            self.assertEqual(self.rpc('call','control',body=json.dumps({'action':action}))['code'],0)
        self.assert_original()
    def test_reject_arbitrary_commands_and_lock(self):
        self.assertEqual(self.rpc('call','control',body='{"action":"restart; touch BAD"}')['error'],'invalid_action')
        self.assertFalse(self.calllog.exists())
        self.assertEqual(self.rpc('call','control',body='invalid')['error'],'invalid_request')
        with open(self.d/'lock','w') as fd:
            import fcntl;fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            self.assertEqual(self.rpc('call','control',body='{"action":"restart"}')['error'],'busy')
    def test_conflict_and_size(self):
        self.assertEqual(self.job('save','cache = true\n','0'*64)['error'],'conflict')
        self.assertEqual(self.job('save','x'*65537)['error'],'size')
        self.assert_original()
    def test_check_candidate_and_invalid_save(self):
        self.assertEqual(self.job('check','cache = false\n')['stage'],'queued')
        self.assertEqual(self.wait()['stage'],'checked');self.assert_original()
        self.job('save','INVALID_TOML\n')
        self.assertEqual(self.wait()['stage'],'failed');self.assert_original()
        self.assertFalse(self.backups.exists())
    def test_save_backup_restore(self):
        changed='cache = false\n\n'
        self.assertEqual(self.job('save',changed)['stage'],'queued')
        r=self.wait();self.assertEqual(r['stage'],'saved',r)
        self.assertEqual(self.config.read_text(),changed);self.assertEqual(self.config.stat().st_mode&0o777,0o640)
        backup=self.backups/r['backup'];self.assertEqual(backup.read_bytes(),self.original)
        self.assertEqual(backup.stat().st_mode&0o777,0o600)
        self.assertNotIn('restart\n',self.calllog.read_text())
        self.assertEqual(self.rpc('call','backups')['items'][0]['name'],r['backup'])
        self.assertEqual(self.rpc('call','restore',body=json.dumps({'mode':'save','expected':digest(changed.encode()),'name':r['backup']}))['stage'],'queued')
        self.assertEqual(self.wait()['stage'],'saved');self.assert_original()
        self.assertEqual(self.rpc('call','delete_backup',body='{"name":"../../etc/passwd"}')['error'],'invalid_backup')
        self.assertTrue(self.rpc('call','delete_backup',body=json.dumps({'name':r['backup']}))['deleted'])
    def test_apply_success(self):
        self.job('apply','cache = true\n')
        r=self.wait();self.assertEqual(r['stage'],'applied',r);self.assertEqual(self.config.read_text(),'cache = true\n')
        self.assertFalse((self.backups/'pending').exists())
        self.assertIn('restart\n',self.calllog.read_text())
    def test_apply_failure_rollback(self):
        self.job('apply','cache = false\n# BROKEN_DNS\n')
        r=self.wait();self.assertEqual(r['stage'],'rolled_back',r);self.assert_original()
        self.assertFalse((self.backups/'pending').exists())
        self.assertEqual(self.calllog.read_text().splitlines().count('restart'),2)
    def rule(self, method, kind="blocked_names", path="", **extra):
        data={"kind":kind,"path":path,"expected":digest(self.config.read_bytes())}|extra
        return self.rpc("call",method,body=json.dumps(data,ensure_ascii=False))
    def test_rule_paths_and_exact_read(self):
        old=self.d/"rules.txt"; old.write_bytes(b"# header\r\nads.*\r\n\n")
        r=self.rule("rule_file",path="rules.txt")
        self.assertEqual(r["content"].encode(),old.read_bytes())
        self.assertEqual(r["hash"],digest(old.read_bytes()))
        self.assertEqual(self.rule("rule_file",path=str(old)),r)
        self.assertEqual(self.rule("rule_file",path="missing.txt")["state"],"missing")
        self.assertEqual(self.rule("rule_file",kind="etc",path="rules.txt")["error"],"invalid_request")
        (self.d/"link.txt").symlink_to(old)
        (self.d/"nested").mkdir(); (self.d/"nested"/"real.txt").write_text("foo")
        (self.d/"linked").symlink_to(self.d/"nested")
        for bad in ["../rules.txt","/etc/passwd","dnscrypt-proxy.toml","/etc/hosts.txt","link.txt","linked/real.txt","nested/../rules.txt","rules.txt\nabc.txt"]:
            self.assertEqual(self.rule("rule_file",path=bad)["error"],"rule_path",bad)
        self.assertEqual(self.rule("rule_file",path="nested/real.txt")["content"],"foo")
        os.link(old,self.d/"hard.txt")
        self.assertEqual(self.rule("rule_file",path="hard.txt")["error"],"rule_path")
        (self.d/"hard.txt").unlink()
        old.write_bytes(b'a'*65537)
        self.assertEqual(self.rule("rule_file",path="rules.txt")["error"],"rule_size")
        old.write_bytes(b"a\x00b\n")
        self.assertEqual(self.rule("rule_file",path="rules.txt")["error"],"rule_text")
        self.assert_original()
    def test_rule_stage_immutable_and_conflicts(self):
        old=self.d/"blocked.txt"; old.write_text("ads.*\n")
        h=digest(old.read_bytes())
        revision="ads.*\ntracker.*\n# комментарий\n"
        self.assertEqual(self.rule("rule_stage",path="blocked.txt",base_hash="0"*64,content=revision)["error"],"conflict")
        self.assertEqual(self.rule("rule_stage",path="blocked.txt",base_hash=h,content=revision,expected="0"*64)["error"],"conflict")
        self.assertEqual(self.rule("rule_stage",path="blocked.txt",base_hash=h,content="x"*65537)["error"],"rule_size")
        r=self.rule("rule_stage",path="blocked.txt",base_hash=h,content=revision)
        self.assertEqual(r["path"],"dcm-rules/blocked_names-"+digest(revision.encode())+".txt")
        target=self.d/r["path"]
        self.assertEqual(target.read_bytes(),revision.encode())
        self.assertEqual(target.stat().st_mode&0o777,0o600)
        self.assertEqual(target.parent.stat().st_mode&0o777,0o700)
        self.assertEqual(old.read_text(),"ads.*\n")
        self.assertEqual(r,self.rule("rule_stage",path="blocked.txt",base_hash=h,content=revision))
        self.assertEqual(len(list(target.parent.glob("*.txt"))),1)
        old.write_text("external edit\n")
        self.assertEqual(self.rule("rule_stage",path="blocked.txt",base_hash=h,content=revision)["error"],"conflict")
        self.assertEqual(self.rule("rule_file",path=r["path"])["content"],revision)
        target.write_text("external mutation")
        self.assertEqual(self.rule("rule_stage",path="",base_hash="missing",content=revision)["error"],"conflict")
        self.assertEqual(target.read_text(),"external mutation")
        self.assert_original()
        self.assertFalse(self.calllog.exists())
    def test_rule_revision_cap_and_symlink(self):
        p=self.d/"dcm-rules";p.mkdir(mode=0o700)
        for i in range(96):(p/f"old-{i}.txt").touch()
        self.assertEqual(self.rule("rule_stage",base_hash="missing",content="foo\n")["error"],"rule_limit")
        for file in p.iterdir():file.unlink()
        p.rmdir();outside=self.d/"other";outside.mkdir();p.symlink_to(outside)
        self.assertEqual(self.rule("rule_stage",base_hash="missing",content="foo\n")["error"],"storage")
        self.assertEqual(list(outside.iterdir()),[])
    def test_rule_revision_restore_and_rollback(self):
        old=self.d/"original.txt";old.write_text("ads.*\n")
        self.original=b'[blocked_names]\nblocked_names_file="original.txt"\n'
        self.config.write_bytes(self.original)
        result=self.rule("rule_stage",path="original.txt",base_hash=digest(old.read_bytes()),content="ads.*\nnew.example\n")
        newpath=result["path"];newfile=self.d/newpath
        candidate='[blocked_names]\nblocked_names_file="'+newpath+'"\n'
        self.job("apply",candidate+"# BROKEN_DNS\n")
        self.assertEqual(self.wait()["stage"],"rolled_back");self.assert_original()
        self.assertEqual(old.read_text(),"ads.*\n");self.assertEqual(newfile.read_text(),"ads.*\nnew.example\n")
        self.job("apply",candidate)
        applied=self.wait();self.assertEqual(applied["stage"],"applied")
        self.assertEqual(self.config.read_text(),candidate)
        self.assertEqual(self.rpc("call","restore",body=json.dumps({"mode":"apply","expected":digest(candidate.encode()),"name":applied["backup"]}))["stage"],"queued")
        self.assertEqual(self.wait()["stage"],"applied");self.assert_original()
        self.assertEqual(old.read_text(),"ads.*\n")
    def test_boot_recovery(self):
        self.backups.mkdir()
        name='backup-20261229-000000.ABC123'
        (self.backups/name).write_bytes(self.original)
        changed=b'cache = false\n'
        self.config.write_bytes(changed)
        (self.backups/'pending').write_text(name+'\n'+digest(self.original)+'\n'+digest(changed)+'\n')
        subprocess.run([str(self.worker),'boot-recover'],env=self.env,check=True,timeout=10)
        self.assert_original();self.assertFalse((self.backups/'pending').exists())
        self.assertFalse(self.calllog.exists())
    def test_boot_recovery_preserves_external_edit(self):
        self.backups.mkdir();name='backup-20261229-000000.ABC123'
        (self.backups/name).write_bytes(self.original)
        other=b'cache = true\n';self.config.write_bytes(other)
        (self.backups/'pending').write_text(name+'\n'+digest(self.original)+'\n'+digest(b'cache = false\n')+'\n')
        r=subprocess.run([str(self.worker),'boot-recover'],env=self.env,timeout=10)
        self.assertNotEqual(r.returncode,0);self.assertEqual(self.config.read_bytes(),other)
        self.assertTrue((self.backups/'pending').exists())

if __name__=='__main__': unittest.main(verbosity=2)
