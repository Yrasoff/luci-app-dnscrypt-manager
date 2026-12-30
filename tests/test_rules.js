'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'../luci-app-dnscrypt-manager/htdocs/luci-static/resources/dnscrypt-manager');
const code=name=>fs.readFileSync(path.join(root,name+'.js'),'utf8');
const bc={extend:x=>x}, structured=new Function('baseclass',code('structured'))(bc);
const m=new Function('baseclass','structured','_',code('rule-model'))(bc,structured,x=>x);
const original='\ufeff# header\r\n  ads.* @play  # inline\r\n\r\n=example.org\n# tail';
const rows=m.rows('blocked_names',original);
assert.equal(rows.length,2);
assert.equal(rows[0].target,'play');
assert(rows.every(r=>r.valid));
assert.equal(m.replace('blocked_names',original,rows[0],'tracker.*','work'),'\ufeff# header\r\n  tracker.* @work  # inline\r\n\r\n=example.org\n# tail');
assert.equal(m.remove(original,rows[1]),'\ufeff# header\r\n  ads.* @play  # inline\r\n\r\n# tail');
assert.equal(m.add('blocked_names',original,'example.net',''),original+'\r\nexample.net\r\n');
for(const [id,p,t] of [
 ['blocked_names','[a-z0-9\\-_]*.example.org','time-to-play'],
 ['allowed_names','=example.org',''],['blocked_ips','192.0.2.*',''],['allowed_ips','fe80:53:*',''],
 ['allowed_ips','2001:db8::1',''],['forwarding_rules','*.home.arpa','192.168.1.1:5353, $DHCP, [2001:db8::1]:53'],
 ['forwarding_rules','internal','$BOOTSTRAP'],['cloaking_rules','www.google.*','forcesafesearch.google.com'],
 ['cloaking_rules','nas.home.arpa','192.168.1.10'],['cloaking_rules','localhost','::1']
])assert(m.valid(id,p,t),[id,p,t].join(' '));
for(const [id,p,t] of [
 ['blocked_names','two domains',''],['blocked_names','a','two schedules'],['blocked_ips','192.0.2.0/24',''],
 ['blocked_ips','192.*.2.1',''],['allowed_ips','999.0.2.1',''],['forwarding_rules','ads.*','192.0.2.1'],
 ['forwarding_rules','example.org','192.0.2.1:99999'],['forwarding_rules','example.org','192.0.2.1,'],
 ['cloaking_rules','example.org',''],['cloaking_rules','example.org','bad target']
])assert(!m.valid(id,p,t),[id,p,t].join(' '));
assert(!m.rows('blocked_names','domain @\n')[0].valid);
assert.equal(m.remove('\ufeffdomain\n',m.rows('blocked_names','\ufeffdomain\n')[0]),'\ufeff');
const config='# keep\r\nforwarding_rules = "old.txt" # path\r\n[blocked_names]\r\nblocked_names_file="original.txt"\r\n';
for(const d of m.definitions){
    const file='dcm-rules/'+d.id+'-'+'a'.repeat(64)+'.txt',changed=m.setPath(config,d.id,file);
    assert.equal(m.filePath(changed,d.id),file);
    assert(changed.includes('# keep\r\n'));
    assert(changed.includes('# path\r\n'));
}
assert(m.dirty({entry:{text:'new',original:'old'}}));
assert(!m.dirty({entry:{text:'old',original:'old'}}));
console.log('Rules model: all six types, syntax checks, comments, BOM, mixed newlines, TOML path edits OK');
