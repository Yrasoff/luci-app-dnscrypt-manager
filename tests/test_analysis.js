'use strict';
const fs=require('fs'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/../luci-app-dnscrypt-manager/htdocs/luci-static/resources/dnscrypt-manager/advanced.js','utf8');
const {analyzeLog}=new Function('baseclass',src)({extend:x=>x});
const scan=analyzeLog(`1: [previous] TIMEOUT
2: [old] TIMEOUT
2: Server with the lowest initial latency: old, live servers: 1
2: Anonymizing queries for [slow] via [relay]
2: [slow] TIMEOUT
2: [slow] TIMEOUT
2: [bad] Incorrect signature for provider name
2: Sorted latencies:
2: -   12ms fast
2: -  320ms far
2: Server with the lowest initial latency: fast, live servers: 2`);
assert.deepEqual(scan.totals,{live:2,measured:2,over300:1,timeouts:1,signatures:1});
assert.deepEqual(scan.relays,[{name:'relay',timeouts:1,n:1}]);
assert.deepEqual(scan.items.map(x=>x.name),['bad','slow','fast','far']);
assert.equal(analyzeLog('').totals.live,null);
assert.equal(analyzeLog('1: [old] TIMEOUT\n2: - 7ms new').totals.timeouts,0);
