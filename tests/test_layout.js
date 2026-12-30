'use strict';
// Optional browser regression test: requires Playwright and Chromium.
// Tests the actual LuCI view and CSS with a minimal LuCI runtime shim.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const pkg = path.join(__dirname, '../luci-app-dnscrypt-manager');
const resources = path.join(pkg, 'htdocs/luci-static/resources');
const source = name => fs.readFileSync(path.join(resources, name), 'utf8');
const strings = Object.fromEntries([...fs.readFileSync(path.join(pkg,'po/ru/dnscrypt-manager.po'), 'utf8')
    .matchAll(/^msgid ("[^"\n]*")\nmsgstr ("[^"\n]*")$/gm)].map(m => [JSON.parse(m[1]), JSON.parse(m[2])]));

(async () => {
    const browser = await chromium.launch({executablePath:process.env.CHROMIUM || undefined, args:['--no-sandbox']});
    try {
        const page = await browser.newPage();
        for (const language of ['ru', 'en']) {
            for (const width of [2048,1440,1024,768,390]) {
                await page.setViewportSize({width,height:1050});
                await page.setContent('<!doctype html><meta charset="UTF-8"><style>body{font:13px Arial,sans-serif;margin:24px;color:#dedede;background:#101112}input,select{height:36px;font:inherit;background:#202124;color:inherit;border:1px solid #444;border-radius:4px;padding:7px;min-width:0}button{font:inherit;padding:8px}h3{font-size:14px}label,span,strong{line-height:20px}</style>');
                await page.evaluate(({sourceCore, sourceToml, sourceView, translations}) => {
                    const _ = label => translations[label] || label;
                    const E = (tag, attrs={}, children=[]) => {
                        const el=document.createElement(tag);
                        for (const [k,v] of Object.entries(attrs)) {
                            if (typeof v==='function') el.addEventListener(k,v);
                            else el.setAttribute(k,v);
                        }
                        el.append(...children);
                        return el;
                    };
                    const baseclass={extend:x=>x}, view=baseclass;
                    const dom={content:(el,children)=>el.replaceChildren(...children)};
                    const poll={add:()=>{}};
                    const core=new Function('baseclass','rpc','ui','L','E','_',sourceCore)
                        (baseclass,{declare:()=>()=>Promise.resolve({})},{},{hasViewPermission:()=>true},E,_);
                    const toml=new Function('baseclass',sourceToml)(baseclass);
                    const app=new Function('view','dom','poll','core','toml','rules','E','_',sourceView)(view,dom,poll,core,toml,{dirty:()=>false},E,_);
                    document.body.append(app.render([{current_state:'ok',current:'cache = true\nblock_unqualified = true\nmax_clients = 250\n',incoming_state:'missing'}, {stage:'idle'}, {items:[]}]));
                }, {sourceCore:source('dnscrypt-manager/core.js'),sourceToml:source('dnscrypt-manager/toml.js'),
                    sourceView:source('view/dnscrypt-manager/configuration.js'),translations:language==='ru'?strings:{}});
                const rows = await page.locator('.dcm-setting-grid').evaluateAll(grids => grids.map(grid => {
                    const rows = [];
                    for (const field of grid.children) {
                        const y=field.getBoundingClientRect().top;
                        let row=rows.find(r=>Math.abs(r.y-y)<1);
                        if (!row) { row={y,items:[]}; rows.push(row); }
                        const key=field.querySelector('.dcm-path'), control=field.querySelector('input,select');
                        row.items.push({key:key.textContent, keyTop:key.getBoundingClientRect().top,
                            top:control.getBoundingClientRect().top,bottom:control.getBoundingClientRect().bottom});
                    }
                    return rows;
                }));
                assert.equal(rows.flat().flatMap(r=>r.items).length,26);
                for (const row of rows.flat()) {
                    for (const item of row.items) {
                        for (const prop of ['keyTop','top','bottom']) {
                            assert.ok(Math.abs(item[prop]-row.items[0][prop])<1,
                                `${language}/${width}: ${item.key} ${prop} is not aligned with ${row.items[0].key}`);
                        }
                    }
                }
                console.log(`Aligned: ${language}, ${width}px`);
            }
        }
    } finally { await browser.close(); }
})().catch(err=>{console.error(err);process.exitCode=1;});
