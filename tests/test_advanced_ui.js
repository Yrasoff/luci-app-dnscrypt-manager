'use strict';
// Local UI regression smoke test; requires Playwright/Chromium, no real router.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const resources=path.join(__dirname,'../luci-app-dnscrypt-manager/htdocs/luci-static/resources');
const source=file=>fs.readFileSync(path.join(resources,file),'utf8');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});
    try{
        const page=await browser.newPage({viewport:{width:1440,height:1000}});
        page.on('pageerror',e=>{throw e;});
        await page.setContent('<!doctype html><meta charset="UTF-8"><style>body{font:14px Arial,sans-serif;margin:24px;color:#ddd;background:#101112}input,select,button{font:inherit;background:#202124;color:inherit;border:1px solid #444;border-radius:4px;padding:8px}button:disabled{opacity:.5}label,span,strong{line-height:20px}h3{font-size:15px}</style>');
        await page.evaluate(({sourceCore,sourceToml,sourceStructured,sourceAdvanced,sourceView})=>{
            const _=x=>x, E=(tag,attrs={},children=[])=>{
                const el=document.createElement(tag);
                for(const [k,v] of Object.entries(attrs)){if(typeof v==='function')el.addEventListener(k,v);else el.setAttribute(k,v);}
                el.append(...children);return el;
            };
            const baseclass={extend:x=>x}, view=baseclass,dom={content:(el,children)=>el.replaceChildren(...children)},poll={add:()=>{}};
            const ui={showModal:(title,nodes)=>{const modal=E('div',{id:'modal'},[E('h3',{},[title]),...nodes]);document.body.append(modal);},hideModal:()=>document.querySelector('#modal')?.remove(),addNotification:(_,node)=>document.body.append(node)};
            const rpc={declare:opts=>()=>Promise.resolve(opts.method==='catalog'?{code:0,names:'catalog-resolver\ncatalog-relay',protos:'DNSCrypt\nDNSCrypt relay'}:{})};
            const core=new Function('baseclass','rpc','ui','L','E','_',sourceCore)(baseclass,rpc,ui,{hasViewPermission:()=>true},E,_);
            const toml=new Function('baseclass',sourceToml)(baseclass);
            const structured=new Function('baseclass',sourceStructured)(baseclass);
            const advanced=new Function('baseclass','dom','core','structured','E','_',sourceAdvanced)(baseclass,dom,core,structured,E,_);
            const app=new Function('view','dom','poll','core','toml','advanced','E','_',sourceView)(view,dom,poll,core,toml,advanced,E,_);
            const names=Array.from({length:245},(_,i)=>'resolver-'+i);
            const routes=Array.from({length:180},(_,i)=>"{server_name='resolver-"+i+"',via=['relay-"+i+"']}");
            const config='server_names = '+JSON.stringify(names)+'\n[anonymized_dns]\nroutes = ['+routes.join(',\n')+']\n[sources.test]\nurls=["https://example.test/one"]\ncache_file="test.md"\nminisign_key="TESTKEY"\n[static.test]\nstamp="sdns://ABC"\n';
            document.body.append(app.render([{current_state:'ok',current:config,incoming_state:'missing'}, {stage:'idle'}, {items:[]}]));
        },Object.fromEntries([['sourceCore','dnscrypt-manager/core.js'],['sourceToml','dnscrypt-manager/toml.js'],['sourceStructured','dnscrypt-manager/structured.js'],['sourceAdvanced','dnscrypt-manager/advanced.js'],['sourceView','view/dnscrypt-manager/configuration.js']].map(([k,v])=>[k,source(v)])));
        const button=name=>page.getByRole('button',{name,exact:true});
        await button('DNS servers').click();
        assert.equal(await page.locator('.dcm-list-row').count(),15);
        const selected=page.locator('.dcm-pairs > .dcm-tile').first();
        await selected.getByRole('searchbox').fill('resolver-244');
        assert.equal(await selected.locator('.dcm-list-row').count(),1);
        await selected.getByRole('searchbox').fill('');
        await selected.getByRole('button',{name:'Next',exact:true}).click();
        assert(await selected.getByText('resolver-15',{exact:true}).isVisible());
        await button('Load catalog from DNSCrypt').click();
        await button('Select resolver').click();
        assert(await page.getByText('Selected resolvers (246)',{exact:true}).isVisible());
        await button('Anonymization').click();
        await page.getByRole('searchbox').first().fill('resolver-179');
        assert.equal(await page.locator('.dcm-list-row').count(),1);
        await button('Edit').click();
        const relay=page.locator('input[aria-label="Relay name, stamp or *"]').last();
        await relay.fill('catalog-relay');
        await button('Add to draft').click();
        assert(await page.getByText('Relays (2)',{exact:true}).isVisible());
        await button('Sources').click();
        await button('Edit').first().click();
        await page.getByRole('textbox',{name:'Cache file',exact:true}).last().fill('new.md');
        await button('Update draft fields').click();
        await button('TOML editor').click();
        const draft=await page.locator('textarea').inputValue();
        assert(draft.includes('catalog-resolver'));
        assert(draft.includes('catalog-relay'));
        assert(draft.includes('cache_file="new.md"'));
        assert(draft.includes('stamp="sdns://ABC"'));
        assert(await button('Save without restart').isEnabled());
        await page.setViewportSize({width:390,height:844});
        await button('DNS servers').click();
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
        assert.equal(overflow,false,'Mobile layout overflows horizontally');
        console.log('Advanced UI OK: search, pagination, native catalog selection, route editing, source editing, shared TOML draft, mobile width.');
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
