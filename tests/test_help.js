'use strict';
// The existing view helpers and actual advanced renderer, without a router or browser.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const pkg=path.join(__dirname,'../luci-app-dnscrypt-manager');
const source=name=>fs.readFileSync(path.join(pkg,'htdocs/luci-static/resources',name),'utf8');
const translations=Object.fromEntries([...fs.readFileSync(path.join(pkg,'po/ru/dnscrypt-manager.po'),'utf8')
    .matchAll(/^msgid ("[^"\n]*")\nmsgstr ("[^"\n]*")$/gm)].map(m=>[JSON.parse(m[1]),JSON.parse(m[2])]));
const baseclass={extend:x=>x};
const E=(tag,attrs={},children=[])=>({tag,attrs,children,value:attrs.value||'',id:attrs.id||'',
    appendChild(n){this.children.push(n);},setAttribute(k,v){this.attrs[k]=v;},
    getAttribute(k){return this.attrs[k];},addEventListener(){}});
const walk=node=>!node||typeof node!=='object'?[]:Array.isArray(node)?node.flatMap(walk):[node,...walk(node.children)];
let modal=null,draft='server_names=["resolver"]\n[anonymized_dns]\nroutes=[{server_name="resolver",via=["relay"]}]\n[sources.test]\nurls=["https://example.test/list"]\ncache_file="cache.md"\nminisign_key="key"\n[static.test]\nstamp="sdns://ABC"\n';
let changes=0;
const original=draft;
const toml=new Function('baseclass',source('dnscrypt-manager/toml.js'))(baseclass);
const structured=new Function('baseclass',source('dnscrypt-manager/structured.js'))(baseclass);
const monitor=new Function('baseclass','structured',source('dnscrypt-manager/monitor.js'))(baseclass,structured);
for(const lang of ['en','ru']){
    const _=s=>lang==='ru'?(translations[s]||s):s;
    const ui={showModal:(title,nodes)=>modal={title,nodes},hideModal:()=>modal=null};
    const core=new Function('baseclass','rpc','ui','L','E','_',source('dnscrypt-manager/core.js'))(baseclass,{declare:()=>{}},ui,{hasViewPermission:()=>true},E,_);
    const advanced=new Function('baseclass','dom','core','structured','monitor','E','_',source('dnscrypt-manager/advanced.js'))(baseclass,{content:(el,children)=>el.children=children},core,structured,monitor,E,_);
    const ctx={draft:()=>draft,state:{sources:'test',static:'test',routeIndex:0},register(){},change(){changes++;},repaint(){},refreshControls(){},catalog:()=>null,catalogError:()=>'',loading:()=>false};
    const translationsMissing=[...Object.values(core.helpText)].filter(t=>lang==='ru'&&!Object.values(translations).includes(t));
    assert.deepEqual(translationsMissing,[]);
    const checkHints=(tree)=>{
        const hints=walk(tree).filter(x=>x.attrs?.class==='dcm-help');
        assert(hints.length>0);
        for(const hint of hints){
            assert(hint.attrs.title.length>20);
            assert(hint.attrs['aria-label'].length>5);
            let prevented=false;
            hint.attrs.click({preventDefault:()=>prevented=true,stopPropagation(){}});
            assert(prevented&&modal);
            assert(walk(modal.nodes).some(n=>n.children?.includes(hint.attrs.title)));
            walk(modal.nodes).find(n=>n.tag==='button').attrs.click();
            assert.equal(modal,null);
        }
        for(const field of walk(tree).filter(x=>x.attrs?.class==='dcm-field')){
            assert.equal(walk(field).filter(x=>x.attrs?.class==='dcm-help').length,1);
            assert.equal(walk(field).find(x=>x.tag==='label').attrs.for,walk(field).find(x=>x.tag==='input'||x.tag==='select').id);
        }
        return hints.length;
    };
    const keys=[...source('view/dnscrypt-manager/configuration.js').split('var groups=')[1].split('];')[0].matchAll(/\['([a-z0-9_]+)',/g)].map(m=>m[1]);
    assert.equal(keys.length,26);
    for(const key of keys)assert(core.helpText[key],key);
    checkHints(keys.map(key=>core.field(key,key,E('input'))));
    const minimum={balance:2,servers:2,sources:13,routes:5,filtering:19,privacy:13,monitoring:1};
    for(const [tab,min] of Object.entries(minimum)){
        const tree=advanced.render(tab,ctx);
        const count=checkHints(tree);
        assert(count>=min,tab+': '+count+' hints');
        console.log(lang+' '+tab+': '+count+' hints');
    }
}
assert.equal(changes,0);
assert.equal(draft,original);
console.log('Help descriptions, translations, label association and non-mutating help interactions OK');
