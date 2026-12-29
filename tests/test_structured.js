'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const t=new Function('baseclass',fs.readFileSync(path.join(__dirname,'../luci-app-dnscrypt-manager/htdocs/luci-static/resources/dnscrypt-manager/structured.js'),'utf8'))({extend:x=>x});
const names=Array.from({length:245},(_,i)=>'resolver-'+i);
const routes=Array.from({length:180},(_,i)=>`  { server_name = '${names[i]}', via = ['relay-${i}', 'relay-common'] }, # route ${i}`);
const fixture=`# synthetic large preset
server_names = [
${names.map((n,i)=>"  '"+n+"', # resolver "+i).join('\n')}
]
disabled_server_names = [ "disabled", ]
unknown = """opaque
[sources.fake]
multi # line
"""
[anonymized_dns]
routes = [
${routes.join('\n')}
]
skip_incompatible = true # keep
[static."private.example"]
stamp = 'sdns://ABC'
[sources]
[sources."custom.list"]
urls = [
 'https://example.test/one', # first mirror
 "https://example.test/two"
]
cache_file = 'custom.md'
minisign_key = "KEY"
refresh_delay = 72
prefix = ""
unknown = { x = 1, y = [2, 3] }
[monitoring_ui]
enabled = false
`;
assert.deepEqual(t.getList(fixture,[],'server_names'),names);
assert.equal(t.getRoutes(fixture).length,180);
assert.deepEqual(t.tables(fixture,'sources'),['custom.list']);
assert.deepEqual(t.tables(fixture,'static'),['private.example']);
assert.equal(t.readValue(fixture,['anonymized_dns'],'skip_incompatible','bool'),'true');
assert.equal(t.readValue(fixture,['sources','custom.list'],'cache_file','string'),'custom.md');
let x=t.addList(fixture,[],'server_names','extra');
assert.equal(t.getList(x,[],'server_names').length,246);
assert(x.includes(routes.join('\n')));
assert.equal(t.addList(x,[],'server_names','extra'),x);
x=t.removeList(x,[],'server_names',0);
assert.deepEqual(t.getList(x,[],'server_names'),names.slice(1).concat('extra'));
assert(x.includes('# resolver 0'));
x=t.routeChange(x,1,'addRelay','sdns://MYSAMPLE');
assert.deepEqual(t.getRoutes(x)[1].via,['relay-1','relay-common','sdns://MYSAMPLE']);
assert(x.includes(routes[0]));assert(x.includes(routes[2]));
x=t.routeChange(x,1,'rename','renamed-resolver');
assert.equal(t.getRoutes(x)[1].server,'renamed-resolver');
x=t.routeChange(x,1,'removeRelay',1);
assert.deepEqual(t.getRoutes(x)[1].via,['relay-1','sdns://MYSAMPLE']);
x=t.addRoute(x,'*','*');
assert.deepEqual(t.getRoutes(x).at(-1),{server:'*',via:['*']});
assert.throws(()=>t.addRoute(x,'*','other'));
assert.throws(()=>t.routeChange(x,180,'removeRelay',0));
x=t.routeChange(x,180,'remove');
assert.equal(t.getRoutes(x).length,180);
x=t.setValue(x,['anonymized_dns'],'direct_cert_fallback','bool','false');
assert.equal(t.readValue(x,['anonymized_dns'],'direct_cert_fallback','bool'),'false');
x=t.addList(x,['sources','custom.list'],'urls','https://example.test/three');
assert.deepEqual(t.getList(x,['sources','custom.list'],'urls'),['https://example.test/one','https://example.test/two','https://example.test/three']);
x=t.removeList(x,['sources','custom.list'],'urls',1);
assert(x.includes('# first mirror'));
x=t.setValue(x,['sources','custom.list'],'refresh_delay','int','168');
assert(x.includes('refresh_delay = 168'));
assert(x.includes('unknown = { x = 1, y = [2, 3] }'));
x=t.createTable(x,'sources','new.source',{urls:['https://example.test/source'],cache_file:'new.md',minisign_key:'TESTKEY',refresh_delay:72});
assert(t.tables(x,'sources').includes('new.source'));
x=t.createTable(x,'static','new.name',{stamp:'sdns://NEW'});
assert.equal(t.readValue(x,['static','new.name'],'stamp','string'),'sdns://NEW');
x=t.removeTable(x,'static','new.name');
assert.deepEqual(t.tables(x,'static'),['private.example']);
assert(x.includes('[monitoring_ui]\nenabled = false'));
assert(x.includes('[sources.fake]\nmulti # line'));
assert.throws(()=>t.createTable(x,'sources','custom.list',{urls:[]}));
assert.throws(()=>t.getList('server_names = 3',[],'server_names'));
assert.throws(()=>t.addList('server_names = ["ok"]\nserver_names = ["duplicate"]',[],'server_names','x'));
assert.throws(()=>t.addList('Server_Names = ["ok"]',[],'server_names','x'));
assert.throws(()=>t.getRoutes('[[anonymized_dns.routes]]\nserver_name="a"\nvia=["b"]'));
assert.throws(()=>t.getRoutes('[anonymized_dns]\nroutes=[{server_name="a",via=1}]'));
assert.throws(()=>t.tables('[sources]\nfoo.urls=["x"]','sources'));
assert.throws(()=>t.addList('server_names = [\n',[],'server_names','x'));
assert.throws(()=>t.addList('',[],'server_names','bad\nname'));
assert.equal(t.addList('[static]\n',[],'server_names','first'),'server_names = ["first"]\n[static]\n');
assert.equal(t.addList('# first\r\n[static]\r\n',[],'server_names','a'),'server_names = ["a"]\r\n# first\r\n[static]\r\n');
assert.deepEqual(t.getList(t.removeList('server_names = ["a", "b"]',[],'server_names',1),[],'server_names'),['a']);
assert.equal(t.addList('server_names = ["a"]',[],'server_names','b'),'server_names = ["a", "b"]');
assert.equal(t.getRoutes(t.addRoute('[static]\n','*','*'))[0].server,'*');
// Filtering and logging edits must preserve unrelated text, including inline comments.
const untouched=x;
let f=t.setValue(x,[],'blocked_query_response','string','refused');
f=t.setValue(f,[],'reject_ttl','int','10');
f=t.setValue(f,['blocked_names'],'blocked_names_file','string','/etc/rules.txt');
f=t.setValue(f,['blocked_names'],'log_format','string','ltsv');
f=t.setValue(f,['query_log'],'file','string','/tmp/query.log');
f=t.setValue(f,['query_log'],'format','string','tsv');
f=t.addList(f,['query_log'],'ignored_qtypes','DNSKEY');
f=t.setValue(f,[],'dnscrypt_ephemeral_keys','bool','true');
f=t.addList(f,[],'edns_client_subnet','0.0.0.0/0');
f=t.unsetValue(f,['query_log'],'file','string');
assert.equal(t.readValue(f,['query_log'],'file','string'),null);
assert.equal(t.readValue(f,['query_log'],'format','string'),'tsv');
assert.deepEqual(t.getList(f,['query_log'],'ignored_qtypes'),['DNSKEY']);
assert.deepEqual(t.getList(f,[],'edns_client_subnet'),['0.0.0.0/0']);
assert.equal(t.readValue(f,['blocked_names'],'blocked_names_file','string'),'/etc/rules.txt');
assert.equal(t.readValue(f,[],'dnscrypt_ephemeral_keys','bool'),'true');
assert.deepEqual(t.getRoutes(f),t.getRoutes(untouched));
assert.deepEqual(t.getList(f,[],'server_names'),t.getList(untouched,[],'server_names'));
assert(f.includes('unknown = { x = 1, y = [2, 3] }'));
assert.equal(t.unsetValue('x = "a" # comment\r\n[y]\r\nz = true\r\n',[],'x','string'),' # comment\r\n[y]\r\nz = true\r\n');
assert.throws(()=>t.unsetValue('query_log.file = "x"',['query_log'],'file','string'));
assert.throws(()=>t.unsetValue('[query_log]\nfile=42',['query_log'],'file','string'));
assert.throws(()=>t.unsetValue('[query_log]\nfile="x"\nfile="y"',['query_log'],'file','string'));
assert.equal(t.unsetValue('[query_log]\nformat="tsv"\n',['query_log'],'file','string'),'[query_log]\nformat="tsv"\n');
// A real TOML implementation independently validates the generated documents.
const cp=require('node:child_process');
const validated=cp.spawnSync('python3',['-c','import sys,tomllib; d=tomllib.loads(sys.stdin.read()); assert len(d["server_names"]) == 245; assert len(d["anonymized_dns"]["routes"]) == 180; assert d["monitoring_ui"]["enabled"] is False; assert d["query_log"] == {"format": "tsv", "ignored_qtypes": ["DNSKEY"]}; assert d["blocked_names"]["log_format"] == "ltsv"; assert d["dnscrypt_ephemeral_keys"]'],{input:f,encoding:'utf8'});
assert.equal(validated.status,0,validated.stderr);
console.log('Advanced TOML tests OK: 245 resolvers, 180 routes, source/static tables, comments, CRLF and unsupported layouts.');
