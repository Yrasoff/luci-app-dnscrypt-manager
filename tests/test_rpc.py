#!/usr/bin/env python3
"""Exercise the actual RPC script with fake router service, binary and jshn.
No real service, DNS query or filesystem configuration is changed."""
import json, os, pathlib, subprocess, tempfile, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
PACKAGE=ROOT/'luci-app-dnscrypt-manager'
SOURCE=PACKAGE/'root/usr/libexec/rpcd/dnscrypt-manager'

def write_executable(path, content):
    path.write_text(content)
    path.chmod(0o755)

class RPCTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.d=pathlib.Path(self.temp.name)
        self.calllog=self.d/'calls'
        self.config=self.d/'dnscrypt-proxy.toml'
        self.config.write_text('server_names = ["example"]\n# Secret-looking "example" \\ !\n[monitoring_ui]\nenabled = false\n')
        self.incoming=self.d/'dnscrypt-proxy.toml.apk-new'
        self.incoming.write_text('# new example\n')
        self.jshn=self.d/'jshn.sh'
        self.jshn.write_text("""json_init() { printf '{}' > "$TEST_JSON"; }
json_add_string() { python3 "$TEST_HELPER" string "$1" "$2"; }
json_add_boolean() { python3 "$TEST_HELPER" boolean "$1" "$2"; }
json_add_int() { python3 "$TEST_HELPER" integer "$1" "$2"; }
json_dump() { cat "$TEST_JSON"; printf '\\n'; }
json_load() { printf '%s' "$1" > "$TEST_INPUT"; python3 -m json.tool "$TEST_INPUT" >/dev/null 2>&1; }
json_get_var() { action=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("action",""))' "$TEST_INPUT"); }
""")
        helper=self.d/'helper.py'
        helper.write_text("""import json,sys,os
p=os.environ['TEST_JSON']
d=json.load(open(p))
t,k,v=sys.argv[1:]
d[k]=bool(int(v)) if t=='boolean' else int(v) if t=='integer' else v
with open(p,'w') as f: json.dump(d,f)
""")
        self.prog=self.d/'dnscrypt-proxy'
        self.service=self.d/'service'
        write_executable(self.prog,'''#!/bin/sh
if [ "$1" = -version ]; then echo 2.1.15; exit; fi
printf '%s\\n' "$*" >> "$TEST_CALLS"
printf 'Configuration OK\\n'
exit 0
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
echo "daemon.err dnscrypt-proxy: query failed"
''')
        self.script=self.d/'rpc'
        code=SOURCE.read_text().replace('/usr/share/libubox/jshn.sh',str(self.jshn)).replace('/usr/sbin/dnscrypt-proxy',str(self.prog)).replace('/etc/init.d/dnscrypt-proxy',str(self.service)).replace('/etc/dnscrypt-proxy2/dnscrypt-proxy.toml',str(self.config)).replace('/tmp/dnscrypt-manager-control.lock',str(self.d/'lock'))
        write_executable(self.script,code)
        self.env=os.environ|{'TEST_JSON':str(self.d/'json'),'TEST_INPUT':str(self.d/'input'),'TEST_HELPER':str(helper),'TEST_CALLS':str(self.calllog),'PATH':str(self.d)+':'+os.environ['PATH']}
    def tearDown(self):
        self.temp.cleanup()
    def rpc(self,*args,body='{}'):
        r=subprocess.run([str(self.script),*args],input=body,text=True,capture_output=True,env=self.env,timeout=25,check=True)
        return json.loads(r.stdout)
    def test_list_acl(self):
        methods=self.rpc('list')
        self.assertEqual(set(methods),{'status','configuration','logs','check','control'})
        acl=json.loads((PACKAGE/'root/usr/share/rpcd/acl.d/luci-app-dnscrypt-manager.json').read_text())['luci-app-dnscrypt-manager']
        self.assertEqual(set(acl['read']['ubus']['dnscrypt-manager']),{'status','configuration','logs'})
        self.assertEqual(set(acl['write']['ubus']['dnscrypt-manager']),{'check','control'})
    def test_status(self):
        r=self.rpc('call','status')
        for k in ['running','enabled','installed','monitoring_section','config_present','apk_new','service_present']:
            self.assertTrue(r[k],k)
        self.assertEqual(r['version'],'2.1.15')
        self.assertEqual(r['app_version'],'0.1.0')
        self.incoming.unlink()
        self.assertFalse(self.rpc('call','status')['apk_new'])
    def test_preview(self):
        r=self.rpc('call','configuration')
        self.assertEqual(r['current'],self.config.read_text().rstrip('\n'))
        self.assertEqual(r['incoming'],'# new example')
        self.assertEqual(r['current_state'],'ok')
        self.config.write_text('a'*65537)
        r=self.rpc('call','configuration')
        self.assertEqual(r['current_state'],'too_large')
        self.assertNotIn('current',r)
    def test_logs(self):
        r=self.rpc('call','logs')
        self.assertIn('query failed',r['log'])
        self.assertNotIn('unrelated',r['log'])
    def test_check_and_controls(self):
        original=self.config.read_bytes()
        r=self.rpc('call','check')
        self.assertEqual(r['code'],0)
        self.assertIn('-check',self.calllog.read_text())
        for action in ['start','stop','restart','enable','disable']:
            self.assertEqual(self.rpc('call','control',body=json.dumps({'action':action}))['code'],0)
        self.assertEqual(original,self.config.read_bytes())
        self.assertFalse((self.d/'lock').exists())
    def test_reject_arbitrary_commands_and_lock(self):
        r=self.rpc('call','control',body=json.dumps({'action':'restart; touch BAD'}))
        self.assertEqual(r['error'],'invalid_action')
        self.assertFalse(self.calllog.exists())
        self.assertEqual(self.rpc('call','control',body='invalid')['error'],'invalid_request')
        (self.d/'lock').mkdir()
        self.assertEqual(self.rpc('call','control',body='{"action":"restart"}')['error'],'busy')
    def test_config_not_modified(self):
        before=self.config.read_bytes()
        self.rpc('call','status'); self.rpc('call','configuration'); self.rpc('call','logs')
        self.assertEqual(before,self.config.read_bytes())

if __name__=='__main__': unittest.main(verbosity=2)
