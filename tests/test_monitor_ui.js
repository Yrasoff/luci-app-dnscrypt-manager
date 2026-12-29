'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const resources=path.join(__dirname,'../luci-app-dnscrypt-manager/htdocs/luci-static/resources');
const source=file=>fs.readFileSync(path.join(resources,file),'utf8');
(async()=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});
    try{
        const page=await browser.newPage({viewport:{width:1440,height:1000}});
        page.on('pageerror',e=>{throw e;});
        await page.setContent('<!doctype html><meta charset="UTF-8"><style>body{font:14px Arial,sans-serif;margin:24px;color:#ddd;background:#101112}input,select,button{font:inherit;background:#202124;color:inherit;border:1px solid #444;border-radius:4px;padding:8px}button:disabled{opacity:.5}</style>');
        await page.evaluate(({sourceCore,sourceStructured,sourceMonitor,sourceView})=>{
            const _=x=>x,E=(tag,attrs={},children=[])=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs)){if(typeof v==='function')el.addEventListener(k,v);else el.setAttribute(k,v);}el.append(...children);return el;};
            const baseclass={extend:x=>x},view=baseclass,dom={content:(el,children)=>el.replaceChildren(...children)},poll={add:fn=>window.refreshMetrics=fn};
            const structured=new Function('baseclass',sourceStructured)(baseclass);
            const monitor=new Function('baseclass','structured',sourceMonitor)(baseclass,structured);
            const config=monitor.prepare('server_names=["example"]\n','0'.repeat(32));
            const records=Array.from({length:245},(_,i)=>({name:'resolver-'+i,proto:'DNSCrypt',status:i<20?'failing':'healthy',success_rate:i<20?0.3:0.99,total_queries:100,failed_queries:i<20?70:1,avg_response_ms:i+1}));
            const rpc={declare:opts=>(arg)=>{
                if(opts.method==='configuration')return Promise.resolve({current_state:'ok',current:config});
                if(opts.method==='metrics'){
                    if(arg!==btoa('dnscrypt-manager:'+'0'.repeat(32)))throw Error('Incorrect auth');
                    return Promise.resolve({total_queries:'1234',queries_per_second:'2.5',uptime_seconds:'3000',cache_hit_ratio:'0.75',cache_hits:'100',cache_misses:'33',avg_response_time:'15.5',blocked_queries:'12',resolver_health:JSON.stringify(records),query_types:'[{"type":"A","count":20}]'});
                }
                if(opts.method==='diagnose')return Promise.resolve({resolved:arg==='example.org',output:'IPv4 addresses: 192.0.2.1'});
                return Promise.resolve({});
            }};
            const core=new Function('baseclass','rpc','ui','L','E','_',sourceCore)(baseclass,rpc,{}, {hasViewPermission:()=>true},E,_);
            const app=new Function('view','dom','poll','core','monitor','E','_',sourceView)(view,dom,poll,core,monitor,E,_);
            document.body.append(app.render({current_state:'ok',current:config}));
        },Object.fromEntries([['sourceCore','dnscrypt-manager/core.js'],['sourceStructured','dnscrypt-manager/structured.js'],['sourceMonitor','dnscrypt-manager/monitor.js'],['sourceView','view/dnscrypt-manager/monitoring.js']].map(([k,v])=>[k,source(v)])));
        await page.getByText('75.0%',{exact:true}).waitFor();
        const rows=page.locator('.dcm-metrics-table tbody tr');
        assert.equal(await rows.count(),245);
        await page.getByRole('searchbox').fill('resolver-244');assert.equal(await rows.count(),1);
        await page.getByRole('searchbox').fill('');
        await page.getByRole('combobox',{name:'Resolver status'}).selectOption('failing');assert.equal(await rows.count(),20);
        await page.getByRole('combobox',{name:'Resolver status'}).selectOption('all');
        await page.getByRole('combobox',{name:'Sort resolvers'}).selectOption('latency');
        assert((await rows.first().innerText()).includes('resolver-0'));
        await page.evaluate(()=>window.refreshMetrics());assert.equal(await rows.count(),245);
        await page.getByRole('button',{name:'Test DNS resolution'}).click();
        await page.getByText('DNS address received').waitFor();
        assert(await page.getByText('IPv4 addresses: 192.0.2.1').isVisible());
        await page.setViewportSize({width:390,height:844});
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false);
        console.log('Monitoring UI: metrics, 245 resolver rows, filtering, sorting, refresh, DNS test, mobile width OK.');
    }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
