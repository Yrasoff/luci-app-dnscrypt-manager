'use strict';
'require view';
'require dom';
'require poll';
'require dnscrypt-manager.core as core';
'require dnscrypt-manager.monitor as monitor';

function num(x){var n=Number(x);return x==null||x===''||!Number.isFinite(n)||n<0?null:n;}
function count(x){var n=num(x);return n===null?'—':Math.round(n).toLocaleString();}
function decimal(x,unit){var n=num(x);return n===null?'—':n.toFixed(1)+(unit||'');}
function ratio(x){var n=num(x);return n===null||n>1?'—':(100*n).toFixed(1)+'%';}
function duration(x){var n=num(x);if(n===null)return '—';n=Math.floor(n);return Math.floor(n/86400)+' '+_('d')+' '+Math.floor(n/3600)%24+' '+_('h')+' '+Math.floor(n/60)%60+' '+_('min');}
var statuses={healthy:_('Healthy'),degraded:_('Degraded'),failing:_('Failing'),stale:_('Stale'),warming:_('Warming up'),idle:_('Idle')};
var ranks={failing:0,degraded:1,stale:2,warming:3,healthy:4,idle:5};
function statusClass(s){return s==='healthy'?'dcm-good':s==='failing'?'dcm-bad':s==='idle'?'':'dcm-warn';}
return view.extend({
    load:function(){return core.configuration().then(core.checkResponse).catch(function(e){return {failure:String(e.message||e)};});},
    render:function(initial){
        var config=initial,profile=null,requesting=false,diagnosing=false,metrics=null,
            root=E('div'), state=E('p',{'aria-live':'polite'}), cards=E('div'), types=E('div'),
            table=E('div',{class:'dcm-scroll',tabindex:'0'}), tally=E('span',{class:'dcm-note','aria-live':'polite'}),
            result=E('div',{'aria-live':'polite'}), search=E('input',{class:'cbi-input-text',type:'search',placeholder:_('Search'),'aria-label':_('Search')}),
            filter=E('select',{class:'cbi-input-select','aria-label':_('Resolver status')},
                [E('option',{value:'all'},[_('All entries')])].concat(Object.keys(statuses).map(function(k){return E('option',{value:k},[statuses[k]]);}))),
            sort=E('select',{class:'cbi-input-select','aria-label':_('Sort resolvers')},[
                E('option',{value:'status'},[_('By status')]),E('option',{value:'name'},[_('By name')]),E('option',{value:'latency'},[_('By response time')])]),
            auto=E('input',{type:'checkbox',checked:'checked'}), domain=E('input',{class:'cbi-input-text',type:'text',value:'example.org','aria-label':_('DNS hostname'),maxlength:253}),
            records=[],writable=core.writeable();
        function message(s,cls){state.textContent=s;state.className=cls||'dcm-note';}
        function clear(){metrics=null;records=[];dom.content(cards,[]);dom.content(types,[]);renderRows();}
        function readProfile(){
            profile=null;
            if(config.failure||config.current_state!=='ok'){message(config.failure||_('Configuration cannot be read or does not exist.'),'dcm-warn');return false;}
            try{profile=monitor.settings(config.current||'');}
            catch(e){message(_('This section uses an unsupported TOML layout. Edit it in the TOML editor instead.'),'dcm-warn');return false;}
            if(!profile.enabled){message(_('Monitoring is disabled. Open Configuration → Monitoring setup, prepare the local profile and safely apply it.'));return false;}
            if(!profile.compatible){message(_('Monitoring uses a different profile. Existing settings have been preserved.'),'dcm-warn');return false;}
            return true;
        }
        function renderRows(){
            var q=search.value.toLowerCase(), f=filter.value, order=sort.value;
            var rows=records.filter(function(r){return (f==='all'||r.status===f)&&(!q||(r.name+' '+r.proto).toLowerCase().indexOf(q)>=0);});
            function rank(s){return ranks[s]===undefined?99:ranks[s];}
            function latency(x){var n=num(x.avg_response_ms);return n===null?Infinity:n;}
            rows.sort(function(a,b){
                var cmp=order==='latency'?latency(a)-latency(b):order==='status'?rank(a.status)-rank(b.status):0;
                return cmp||a.name.localeCompare(b.name);
            });
            var top=table.scrollTop;
            var head=E('tr',{class:'tr table-titles'},[_('Resolver name'),_('Protocol'),_('Status'),_('Success rate'),_('Queries'),_('Failed queries'),_('Average response (ms)')].map(function(x){return E('th',{class:'th'},[x]);}));
            var body=rows.map(function(r){
                var values=[r.name,r.proto,statuses[r.status]||r.status,num(r.total_queries)>0?ratio(r.success_rate):'—',count(r.total_queries),count(r.failed_queries),decimal(r.avg_response_ms)];
                return E('tr',{class:'tr'},values.map(function(x,i){return E('td',{class:'td '+(i===2?statusClass(r.status):'')},[String(x)]);}));
            });
            dom.content(table,rows.length?[E('table',{class:'table cbi-section-table dcm-metrics-table'},[E('thead',{},[head]),E('tbody',{},body)])]:
                [E('p',{class:'dcm-note'},[metrics?_('No matching entries.'):_('No monitoring data yet.')])]);
            table.scrollTop=top;tally.textContent=rows.length+' / '+records.length;
        }
        function paint(r){
            var rr=JSON.parse(r.resolver_health),qt=JSON.parse(r.query_types);
            if(!Array.isArray(rr)||!Array.isArray(qt)||rr.some(function(x){return !x||typeof x.name!=='string'||typeof x.proto!=='string'||typeof x.status!=='string';}))throw new Error(_('Local monitoring returned an invalid or oversized response.'));
            records=rr;metrics=r;
            dom.content(cards,[E('div',{class:'dcm-grid'},[
                core.tile(_('Total DNS queries'),count(r.total_queries)),core.tile(_('Queries per second'),decimal(r.queries_per_second)),
                core.tile(_('Cache hit rate'),ratio(r.cache_hit_ratio)),core.tile(_('Average response (ms)'),decimal(r.avg_response_time)),
                core.tile(_('Blocked queries'),count(r.blocked_queries)),core.tile(_('Cache hits'),count(r.cache_hits)),
                core.tile(_('Cache misses'),count(r.cache_misses)),core.tile(_('Monitoring uptime'),duration(r.uptime_seconds))
            ])]);
            dom.content(types,qt.length?[E('div',{class:'dcm-tile'},[E('h3',{},[_('DNS query types')]),
                E('div',{class:'dcm-grid'},qt.slice(0,10).filter(function(x){return x&&typeof x.type==='string';}).map(function(x){return core.tile(x.type,count(x.count));}))])]:[]);
            renderRows();message(_('Updated')+' · '+new Date().toLocaleTimeString(),'dcm-good');
        }
        function refresh(reload){
            if(requesting||diagnosing)return Promise.resolve();
            requesting=true;refreshButton.disabled=true;testButton.disabled=true;
            var p=reload?core.configuration().then(core.checkResponse).then(function(c){config=c;}):Promise.resolve();
            return p.then(function(){
                if(!readProfile()){clear();return;}
                message(_('Reading local monitoring…'));
                return core.metrics(monitor.token(profile)).then(core.checkResponse).then(paint);
            }).catch(function(e){clear();message(String(e.message||e),'dcm-bad');})
                .finally(function(){requesting=false;refreshButton.disabled=false;testButton.disabled=!writable;});
        }
        var refreshButton=core.button(_('Refresh'),function(){refresh(true);});
        var testButton=core.button(_('Test DNS resolution'),function(){
            if(!writable||diagnosing||requesting)return;
            var name=domain.value.trim();if(!name)return;
            diagnosing=true;testButton.disabled=true;refreshButton.disabled=true;
            dom.content(result,[E('p',{class:'dcm-note'},[_('Running DNS test…')])]);
            core.diagnose(name).then(core.checkResponse).then(function(r){
                dom.content(result,[E('p',{class:r.resolved?'dcm-good':'dcm-warn'},[r.resolved?_('DNS address received'):_('No DNS address confirmed')]),
                    E('pre',{class:'dcm-result'},[r.output||_('No command output.')])]);
            }).catch(function(e){dom.content(result,[E('p',{class:'dcm-bad'},[String(e.message||e)])]);})
                .finally(function(){diagnosing=false;testButton.disabled=!writable;refreshButton.disabled=false;});
        },'cbi-button-action');
        testButton.disabled=!writable;
        domain.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(!testButton.disabled)testButton.click();}});
        [search,filter,sort].forEach(function(e){e.addEventListener(e===search?'input':'change',function(){table.scrollTop=0;renderRows();});});
        root.appendChild(core.style());
        root.appendChild(E('style',{},['.dcm-metrics-table{min-width:800px}.dcm-metrics-table th,.dcm-metrics-table td{padding:8px;white-space:normal;overflow-wrap:anywhere}.dcm-metrics-table th{position:sticky;top:0}']));
        root.appendChild(core.heading(_('Monitoring'),'0.8.0-beta.1'));
        root.appendChild(E('div',{class:'dcm-actions'},[refreshButton,E('label',{},[auto,' ',_('Auto refresh (15 s)')])]));
        root.appendChild(state);root.appendChild(cards);root.appendChild(types);
        root.appendChild(E('h3',{},[_('Resolver health')]));
        root.appendChild(E('p',{class:'dcm-note'},[_('Native observations since service startup. Idle or stale does not necessarily mean unavailable. No individual domains or client addresses are displayed.')]));
        root.appendChild(E('div',{class:'dcm-actions'},[search,filter,sort,tally]));
        root.appendChild(table);
        root.appendChild(E('div',{class:'dcm-tile'},[E('h3',{},[_('DNS diagnostics')]),
            E('p',{class:'dcm-note'},[_('Test a DNS name through the active DNSCrypt listener. This sends a real DNS query and does not change settings.')]),
            E('div',{class:'dcm-actions'},[domain,testButton]),result]));
        if(readProfile())refresh(false);else renderRows();
        poll.add(function(){return auto.checked&&profile&&profile.enabled&&profile.compatible?refresh(false):Promise.resolve();},15);
        return root;
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
