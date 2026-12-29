'use strict';
const fs=require('fs'),assert=require('assert'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'../luci-app-dnscrypt-manager/htdocs/luci-static/resources/dnscrypt-manager/toml.js'),'utf8');
const t=new Function('baseclass',src)({extend:x=>x});
const source=`# custom preset
server_names = [
  'one',
  "foo#bar",
]
# timeout info
timeout = 5_000 # milliseconds
cache = true
text = """multi
[fake]
# still text
"""
[static.one]
stamp = "sdns://ABC"
[monitoring_ui]
enabled = false
`;
assert(t.scan(source).safe);
assert.strictEqual(t.set(source,'timeout','6000'),source.replace('5_000 #','6000 #'));
assert.strictEqual(t.set(source,'cache','false'),source.replace('cache = true','cache = false'));
const actual=t.set(source,'http3','true');
assert.strictEqual(actual,source.replace('[static.one]','http3 = true\n[static.one]'));
assert.strictEqual(t.set('cache = true\r\n[static.x]\r\nstamp="x"\r\n','cache','false'),'cache = false\r\n[static.x]\r\nstamp="x"\r\n');
assert.strictEqual(t.set('cache = true','cache','false'),'cache = false');
assert.throws(()=>t.set('cache = "str"','cache','false'));
assert.throws(()=>t.set('cache = true\ncache = false','cache','false'));
assert.throws(()=>t.set('cache = [\n','cache','false'));
assert.strictEqual(t.set('"cache" = true # quoted key\n','cache','false'),'"cache" = false # quoted key\n');
assert.strictEqual(t.set('# cache = true\n[static]\n','cache','false'),'# cache = true\ncache = false\n[static]\n');
assert.strictEqual(t.set("text = '''\n# cache = true\n[zzz]\n'''\n[real]\n",'cache','false'),"text = '''\n# cache = true\n[zzz]\n'''\ncache = false\n[real]\n");
console.log('TOML structured edits: 11 cases OK (complex sections, CRLF, comments, unsafe values)');
