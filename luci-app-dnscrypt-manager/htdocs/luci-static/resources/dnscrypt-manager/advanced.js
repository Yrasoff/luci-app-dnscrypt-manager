'use strict';
'require baseclass';
'require dom';
'require dnscrypt-manager.core as core';
'require dnscrypt-manager.structured as structured';
'require dnscrypt-manager.monitor as monitor';

// The last visible probe cycle may be incomplete on a small log ring.
function analyzeLog(log){
    var pid,rows,sorted,live;
    function reset(id){pid=id;rows=new Map();sorted=false;live=null;}
    function entry(name){
        if(!rows.has(name))rows.set(name,{name:name,rtt:null,relay:''});
        return rows.get(name);
    }
    reset('');
    log.split(/\r?\n/).forEach(function(line){
        var m=line.match(/^(\d+): (.*)$/);
        if(!m)return;
        var msg=m[2];
        if(pid!==m[1]||live!==null||(sorted&&/^(Anonymizing|Sorted)/.test(msg)))reset(m[1]);
        if((m=msg.match(/^Anonymizing queries for \[([^\]]+)\] via \[([^\]]+)\]/)))entry(m[1]).relay=m[2];
        else if((m=msg.match(/^\[([^\]]+)\] (TIMEOUT|Incorrect signature)/)))entry(m[1])[m[2]==='TIMEOUT'?'timeout':'signature']=true;
        else if(/^Sorted latencies:/.test(msg))sorted=true;
        else if((m=msg.match(/^- +(\d+)ms (\S+)/)))entry(m[2]).rtt=Number(m[1]);
        else if((m=msg.match(/^Server with the lowest initial latency: .*live servers: (\d+)/)))live=Number(m[1]);
    });
    var items=Array.from(rows.values()),relays=new Map();
    var totals={live:live,measured:0,over300:0,timeouts:0,signatures:0};
    items.forEach(function(r){
        if(r.rtt!==null)totals.measured++;
        if(r.rtt>300)totals.over300++;
        if(r.timeout)totals.timeouts++;
        if(r.signature)totals.signatures++;
        if(r.relay){
            if(!relays.has(r.relay))relays.set(r.relay,{name:r.relay,n:0,timeouts:0});
            var group=relays.get(r.relay);
            group.n++;
            if(r.timeout)group.timeouts++;
        }
    });
    function rank(x){return x.signature?-2:x.timeout?-1:x.rtt===null?Infinity:x.rtt;}
    items.sort(function(a,b){return rank(a)-rank(b);});
    return {items:items,totals:totals,relays:Array.from(relays.values()).filter(function(g){return g.timeouts;}).sort(function(a,b){return b.timeouts-a.timeouts;})};
}

function render(tab, ctx) {
    var draft=ctx.draft(), state=ctx.state;
    function text(s){return E('p',{class:'dcm-note'},[s]);}
    function warning(){return E('p',{class:'alert-message warning'},[_('This section uses an unsupported TOML layout. Edit it in the TOML editor instead.')]);}
    function safe(fn){try{return fn();}catch(e){return [warning()];}}
    function edit(fn){ctx.change(fn);}
    function action(label,fn,disabled){
        var b=core.button(label,fn);b.dcmDisabled=!!disabled;ctx.register(b);return b;
    }
    function input(label,value,type){
        var i=E('input',{class:'cbi-input-text',type:type||'text',value:value||'',placeholder:label,'aria-label':label});
        ctx.register(i);return i;
    }
    function searchList(id,items,match,renderRow,empty){
        var box=E('div',{class:'dcm-list'}), content=E('div',{class:'dcm-scroll',tabindex:'0'}),
            count=E('span',{class:'dcm-note','aria-live':'polite'}), f=state[id]||(state[id]={q:'',top:0});
        var search=E('input',{class:'cbi-input-text',type:'search',placeholder:_('Search'),'aria-label':_('Search'),value:f.q});
        if(id==='historyServers'||id==='historyRelays')search.setAttribute('data-history',id);
        function paint(){
            var q=f.q.toLowerCase(), filtered=items.filter(function(item){return !q||match(item).toLowerCase().indexOf(q)>=0;});
            dom.content(content,filtered.length?filtered.map(renderRow):[text(empty||_('No matching entries.'))]);
            count.textContent=filtered.length+' / '+items.length;
        }
        content.addEventListener('scroll',function(){if(content.isConnected)f.top=content.scrollTop;});
        search.addEventListener('input',function(){f.q=search.value;f.top=0;content.scrollTop=0;paint();ctx.refreshControls();});
        box.appendChild(E('div',{class:'dcm-actions'},[search,count]));box.appendChild(content);paint();
        if(f.top)requestAnimationFrame(function(){if(content.isConnected)content.scrollTop=f.top;});
        return box;
    }
    function addInput(label,fn,suggestions){
        var i=input(label,'');if(suggestions)i.setAttribute('list',suggestions);
        var b=action(_('Add to draft'),function(){var val=i.value.trim();if(val)fn(val);});
        i.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(!b.disabled)b.click();}});
        return E('div',{class:'dcm-actions dcm-entry-actions'},[i,b]);
    }
    function listEditor(id,label,items,onAdd,onRemove,placeholder,suggestions,helpKey){
        return E('div',{class:'dcm-tile'},[
            core.hintedHeading(label+' ('+items.length+')',helpKey,label),
            addInput(placeholder,onAdd,suggestions),
            searchList(id,items.map(function(value,index){return {value:value,index:index};}),function(x){return x.value;},function(x){
                return E('div',{class:'dcm-list-row'},[E('code',{class:'dcm-entry-name'},[x.value]),
                    action(_('Remove'),function(){onRemove(x.index);})]);
            })
        ]);
    }
    function list(path,key,id,title,placeholder){
        var items=structured.getList(draft,path,key);
        return listEditor(id,title,items,function(v){edit(function(s){return structured.addList(s,path,key,v);});},
            function(i){edit(function(s){return structured.removeList(s,path,key,i);});},placeholder,null,core.helpKey(path,key));
    }
    function scalarForm(path,fields){
        var inputs=[],g=[];
        fields.forEach(function(f){
            var v=structured.readValue(draft,path,f[0],f[1]),i;
            if(f[1]==='bool'){
                i=E('select',{class:'cbi-input-select','aria-label':f[2]},(v===null?[E('option',{value:''},[_('Unset (default)')])]:[]).concat([E('option',{value:'true'},[_('Enabled')]),E('option',{value:'false'},[_('Disabled')])]));
                i.value=v===null?'':v;ctx.register(i);
            }else{
                i=input(f[2],v===null?'':v,f[1]==='int'?'number':'text');
                if(f[1]==='int'&&v!==null)i.value=v.replace(/_/g,'');
            }
            inputs.push({f:f,input:i,original:i.value});
            g.push(core.field(core.helpKey(path,f[0]),f[2],i,f[0]));
        });
        return E('div',{},[E('div',{class:'dcm-setting-grid'},g),action(_('Update draft fields'),function(){
            edit(function(s){
                inputs.forEach(function(x){
                    var v=x.input.value,f=x.f;
                    if(v===x.original)return;
                    if(!v&&f[1]!=='string')throw new Error('Empty scalar');
                    if(f[1]==='int'&&(!/^[0-9]+$/.test(v)||Number(v)<24||Number(v)>168))throw new Error('Invalid refresh interval');
                    if(f[0]==='stamp'&&!/^sdns:\/\/[A-Za-z0-9_-]+={0,2}$/.test(v))throw new Error('Invalid stamp');
                    s=structured.setValue(s,path,f[0],f[1],v);
                });return s;
            });
        })]);
    }
    function catalog(selected,excluded){
        var c=[E('h3',{},[_('Resolver and relay catalog')]),
            text(_('The catalog is read from the installed DNSCrypt configuration, not the draft. It may refresh source caches. Listed does not mean online.')),
            action(ctx.loading()?_('Loading catalog…'):_('Load catalog from DNSCrypt'),ctx.loadCatalog,ctx.loading())];
        if(ctx.catalogError())c.push(E('p',{class:'dcm-bad dcm-note'},[ctx.catalogError()]));
        if(ctx.catalog()!==null){
            var records=ctx.catalog(),mode=state.catalogMode||'all';
            var modeSelect=E('select',{class:'cbi-input-select','aria-label':_('Catalog filter')},[
                E('option',{value:'all'},[_('All entries')]),E('option',{value:'resolvers'},[_('Resolvers')]),E('option',{value:'relays'},[_('Relays')])]);
            modeSelect.value=mode;
            modeSelect.addEventListener('change',function(){state.catalogMode=modeSelect.value;ctx.repaint();});
            c.push(modeSelect);
            c.push(searchList('catalog',records.filter(function(x){return mode==='all'||(mode==='relays')===/relay/i.test(x.proto);}),
                function(x){return x.name+' '+x.proto;},function(x){
                    var isRelay=/relay/i.test(x.proto),buttons=[];
                    if(!isRelay){
                        buttons.push(action(selected.indexOf(x.name)>=0?_('Selected'):_('Select resolver'),function(){
                            edit(function(s){return structured.addList(s,[],'server_names',x.name);});
                        },selected.indexOf(x.name)>=0));
                        buttons.push(action(excluded.indexOf(x.name)>=0?_('Excluded'):_('Exclude resolver'),function(){
                            edit(function(s){return structured.addList(s,[],'disabled_server_names',x.name);});
                        },excluded.indexOf(x.name)>=0));
                    }
                    return E('div',{class:'dcm-list-row'},[E('div',{class:'dcm-entry-name'},[E('strong',{},[x.name]),E('div',{class:'dcm-note'},[x.proto])]),E('div',{class:'dcm-row-actions'},buttons)]);
                }));
        }
        return E('div',{class:'dcm-tile'},c);
    }
    function servers(){
        var selected=structured.getList(draft,[],'server_names'),excluded=structured.getList(draft,[],'disabled_server_names');
        var conflicts=selected.filter(function(s){return excluded.indexOf(s)>=0;});
        var c=[text(_('An empty server_names list uses automatic selection; an explicit list bypasses the require_* filters. Disabled names are excluded.')),
            E('p',{class:'dcm-note'},[(selected.length?_('Explicit server selection'):_('Automatic server selection'))+' · '+selected.length+' / '+excluded.length])];
        if(conflicts.length)c.push(E('p',{class:'dcm-warn dcm-note'},[_('Some names occur in both lists:')+' '+conflicts.join(', ')]));
        c.push(E('div',{class:'dcm-pairs'},[
            list([],'server_names','selectedNames',_('Selected resolvers'),_('Resolver name')),
            list([],'disabled_server_names','excludedNames',_('Excluded resolvers'),_('Resolver name'))
        ]),catalog(selected,excluded));
        return c;
    }
    function routes(){
        var values=structured.getRoutes(draft), id=Number.isInteger(state.routeIndex)?state.routeIndex:-1,
            route=id>=0&&id<values.length?values[id]:null;
        var a=input(_('Resolver name or *'),''),b=input(_('Relay name, stamp or *'),'');
        var records=ctx.catalog()||[], resolverNames=records.filter(function(x){return !/relay/i.test(x.proto);}),
            relayNames=records.filter(function(x){return /relay/i.test(x.proto);});
        a.setAttribute('list','dcm-resolver-names');b.setAttribute('list','dcm-relay-names');
        var c=[text(_('Each route maps a resolver to one or more relays. A server name of * sets a default route. A relay value of * enables automatic relay selection.')),
            E('datalist',{id:'dcm-resolver-names'},resolverNames.map(function(x){return E('option',{value:x.name});})),
            E('datalist',{id:'dcm-relay-names'},relayNames.map(function(x){return E('option',{value:x.name});})),
            E('div',{class:'dcm-actions'},[action(ctx.loading()?_('Loading catalog…'):_('Load catalog for suggestions'),ctx.loadCatalog,ctx.loading()),text(_('Catalog suggestions use the installed configuration.'))]),
            ctx.catalogError()?E('p',{class:'dcm-bad dcm-note'},[ctx.catalogError()]):E('span'),
            scalarForm(['anonymized_dns'],[
                ['skip_incompatible','bool',_('Skip incompatible resolvers')],
                ['direct_cert_fallback','bool',_('Allow direct certificate retrieval')]
            ]),
            E('h3',{},[_('Anonymized DNS routes')+' ('+values.length+')']),
            E('div',{class:'dcm-actions dcm-entry-actions'},[core.hintedInput(a,'anonymized_dns.routes.server_name',_('Resolver name or *')),core.hintedInput(b,'anonymized_dns.routes.via',_('Relay name, stamp or *')),action(_('Add route'),function(){
                var resolver=a.value.trim(),relay=b.value.trim();
                if(resolver&&relay)edit(function(s){var next=structured.addRoute(s,resolver,relay);state.routeIndex=values.length;return next;});
            })])];
        c.push(searchList('routes',values.map(function(r,index){return {r:r,index:index};}),function(x){return x.r.server+' '+x.r.via.join(' ');},function(x){
            var open=core.button(id===x.index?_('Collapse'):_('Edit'),function(){state.routeIndex=id===x.index?-1:x.index;ctx.repaint();});
            return E('div',{class:'dcm-list-row'},[E('div',{class:'dcm-entry-name'},[E('strong',{},[x.r.server]),E('div',{class:'dcm-note'},[x.r.via.length+' '+_('Relays')])]),E('div',{class:'dcm-row-actions'},[open,action(_('Remove'),function(){
                core.confirmAction(_('Remove route'),_('Remove this route from the draft?'),function(){edit(function(s){var next=structured.routeChange(s,x.index,'remove');state.routeIndex=-1;return next;});});
            })])]);
        }));
        if(route){
            var n=input(_('Resolver name or *'),route.server);n.setAttribute('list','dcm-resolver-names');
            c.push(E('div',{class:'dcm-tile'},[E('h3',{},[_('Edit route')+': '+route.server]),
                E('div',{class:'dcm-actions dcm-entry-actions'},[core.hintedInput(n,'anonymized_dns.routes.server_name',_('Resolver name or *')),action(_('Update draft fields'),function(){edit(function(s){return structured.routeChange(s,id,'rename',n.value.trim());});})]),
                text(_('Keep at least one relay in a route. Remove the entire route if it is no longer needed.')),
                listEditor('routeRelays'+id,_('Relays'),route.via,function(v){edit(function(s){return structured.routeChange(s,id,'addRelay',v);});},
                    function(i){edit(function(s){return structured.routeChange(s,id,'removeRelay',i);});},_('Relay name, stamp or *'),'dcm-relay-names','anonymized_dns.routes.via')
            ]));
        }
        return c;
    }
    var sourceFields=[
        ['cache_file','string',_('Cache file')],
        ['minisign_key','string',_('Minisign public key')],
        ['refresh_delay','int',_('Refresh interval (hours)')],
        ['prefix','string',_('Name prefix')],
        ['format','string',_('Source format')],
        ['url','string',_('Legacy source URL')]
    ];
    function sourceTables(kind){
        var isStatic=kind==='static',names=structured.tables(draft,kind),id=state[kind],n=input(isStatic?_('Static entry name'):_('Source name'),'');
        var fields=isStatic?[input(_('DNS stamp'),'')]:[input(_('First source URL (optional)'),''),input(_('Cache file'),''),input(_('Minisign public key'),'')];
        var c=[E('h3',{},[(isStatic?_('Static DNS entries'):_('Resolver sources'))+' ('+names.length+')']),
            E('div',{class:'dcm-actions dcm-entry-actions'},[core.hintedInput(n,kind+'.name',isStatic?_('Static entry name'):_('Source name'))].concat(fields.map(function(f,i){
                return core.hintedInput(f,kind+'.'+(isStatic?'stamp':['urls','cache_file','minisign_key'][i]), f.getAttribute('aria-label'));
            }),[action(isStatic?_('Add static entry'):_('Add source'),function(){
                var k=n.value.trim(),v=fields.map(function(f){return f.value.trim();});
                if(!k)return;
                edit(function(s){
                    var data;
                    if(isStatic){if(!/^sdns:\/\/[A-Za-z0-9_-]+={0,2}$/.test(v[0]))throw new Error('Invalid stamp');data={stamp:v[0]};}
                    else {if(!v[1]||!v[2])throw new Error('Required source fields');data={urls:v[0]?[v[0]]:[],cache_file:v[1],minisign_key:v[2],refresh_delay:72,prefix:''};}
                    var next=structured.createTable(s,kind,k,data);state[kind]=k;return next;
                });
            })]))];
        c.push(searchList(kind+'Tables',names,function(x){return x;},function(x){
            return E('div',{class:'dcm-list-row'},[E('code',{class:'dcm-entry-name'},[x]),E('div',{class:'dcm-row-actions'},[
                core.button(id===x?_('Collapse'):_('Edit'),function(){state[kind]=id===x?null:x;ctx.repaint();}),
                action(_('Remove'),function(){core.confirmAction(_('Remove table'),_('Remove this entire table and its settings from the draft? Other TOML sections and references to names are kept.'),function(){
                    edit(function(s){var next=structured.removeTable(s,kind,x);if(state[kind]===x)state[kind]=null;return next;});
                });})
            ])]);
        }));
        if(names.indexOf(id)>=0){
            c.push(E('div',{class:'dcm-tile'},[E('div',{class:'dcm-actions'},[E('h3',{class:'dcm-entry-name'},[id]),core.button(_('Collapse'),function(){state[kind]=null;ctx.repaint();})])].concat(safe(function(){
                return isStatic?[scalarForm([kind,id],[['stamp','string',_('DNS stamp')]])]:[
                    text(_('Keep the trusted Minisign key. Empty URLs are suitable only for an existing signed local cache.')),
                    scalarForm([kind,id],sourceFields),
                    list([kind,id],'urls','sourceUrls'+id,_('Source URLs'),_('Source URL'))
                ];
            }))));
        }
        return c;
    }
    // Each completed input change updates only its assignment in the shared draft.
    // Unknown or ambiguous entries are locked individually, so other supported
    // options in the same section remain editable.
    function settingsCard(title,description,path,fields){
        var notes=[],g=fields.map(function(f){
            var key=f[0], type=f[1], label=f[2], options=f[3], supported=true, v=null, i;
            try{v=structured.readValue(draft,path,key,type==='enum'?'string':type);}
            catch(e){supported=false;}
            if(type==='int'&&v!==null)v=v.replace(/_/g,'');
            if(type==='bool'||type==='enum'){
                var choices=type==='bool'?[['true',_('Enabled')],['false',_('Disabled')]]:options;
                var opts=[E('option',{value:''},[_('Unset (default)')])];
                if(v!==null&&v!==''&&!choices.some(function(c){return c[0]===v;}))
                    opts.push(E('option',{value:v},[v]));
                i=E('select',{class:'cbi-input-select','aria-label':label},opts.concat(choices.map(function(c){return E('option',{value:c[0]},[c[1]]); })));
                i.value=v===null?'':v;
            }else{
                i=E('input',{class:'cbi-input-text',type:type==='int'?'number':'text',placeholder:_('Unset (default)'),'aria-label':label,value:v===null?'':v});
                if(type==='int'){i.min=options[0];i.max=options[1];i.step=1;}
            }
            i.dcmDisabled=!supported;ctx.register(i);
            var original=i.value;
            i.addEventListener('change',function(){
                var value=i.value;if(value===original)return;
                var typeName=type==='enum'?'string':type;
                if(type==='int'&&(i.validity.badInput||(value&&(!/^[0-9]+$/.test(value)||Number(value)<options[0]||Number(value)>options[1])))){
                    i.value=original;core.notifyError(new Error(_('Enter a number within the allowed range.')));return;
                }
                if(ctx.change(function(s){return value===''?structured.unsetValue(s,path,key,typeName):structured.setValue(s,path,key,typeName,value);},true))original=value;
                else i.value=original;
            });
            if(!supported)notes.push(E('p',{class:'dcm-warn dcm-note'},[label+' · '+_('Unsupported value or layout; use the TOML editor.')]));
            else if(f[4])notes.push(text(label+' · '+f[4]));
            return core.field(core.helpKey(path,key),label,i,path.concat(key).join('.'));
        });
        return E('div',{class:'dcm-tile'},[E('h3',{},[title]),text(description),E('div',{class:'dcm-setting-grid'},g)].concat(notes));
    }
    var formats=[['tsv','TSV'],['ltsv','LTSV']];
    function filterCard(key,title,description){
        return settingsCard(title,description,[key],[
            [key+'_file','string',_('Rules file')],
            ['log_file','string',_('Log file')],
            ['log_format','enum',_('Log format'),formats]
        ]);
    }
    function filtering(){
        return [
            text(_('Field changes go directly into the shared draft. Clear a field or choose Unset to remove its setting. Check and apply the draft as usual.')),
            text(_('File paths may be absolute or relative to the configuration directory. This editor neither creates nor modifies the referenced files. Allow lists can bypass blocking rules.')),
            settingsCard(_('Blocked query response'),_('Controls synthetic DNS replies for blocked requests.'),[],[
                ['blocked_query_response','string',_('Response type'),null,_('refused, hinfo, or a:<IPv4>,aaaa:<IPv6>')],
                ['reject_ttl','int',_('Blocked response TTL (s)'),[0,2147483647]]
            ]),
            filterCard('blocked_names',_('Blocked domains'),_('Domain name patterns to block.')),
            filterCard('blocked_ips',_('Blocked IP addresses'),_('IP address patterns to block in DNS answers.')),
            filterCard('allowed_names',_('Allowed domains'),_('Matching domains bypass name and IP filters.')),
            filterCard('allowed_ips',_('Allowed IP addresses'),_('Matching IP answers bypass IP filters.')),
            settingsCard(_('Forwarding and cloaking'),_('Forwarding sends matching domains to dedicated DNS servers; cloaking supplies predefined answers. Verify that forwarding does not expose private DNS queries.'),[],[
                ['forwarding_rules','string',_('Forwarding rules file')],
                ['cloaking_rules','string',_('Cloaking rules file')],
                ['cloak_ttl','int',_('Cloaking TTL (s)'),[0,2147483647]],
                ['cloak_ptr','bool',_('Reverse lookups for cloaked names')]
            ]),
            settingsCard(_('Captive portals'),_('Optional mapping for operating system connectivity checks.'),['captive_portals'],[
                ['map_file','string',_('Captive portal map file')]
            ])
        ];
    }
    function privacy(){
        return [
            text(_('Field changes go directly into the shared draft. Clear a field or choose Unset to remove its setting. Check and apply the draft as usual.')),
            settingsCard(_('Transport privacy'),_('These options may increase CPU usage or latency. They do not guarantee anonymity.'),[],[
                ['dnscrypt_ephemeral_keys','bool',_('Unique DNSCrypt key per query')],
                ['tls_disable_session_tickets','bool',_('Disable TLS session tickets')]
            ]),
            text(_('EDNS client subnet values are included in outgoing queries. They can reveal network information to upstream resolvers. Leave the list empty if you do not need this feature.')),
            ...safe(function(){return [list([],'edns_client_subnet','clientSubnets',_('EDNS client subnets'),_('Network in CIDR notation'))];}),
            settingsCard(_('Application logging'),_('The main application log file is not automatically rotated by DNSCrypt. On a router, persistent logs can consume flash space.'),[],[
                ['use_syslog','bool',_('Use system logger')],
                ['log_file','string',_('Application log file')],
                ['log_file_latest','bool',_('Keep only latest launch log')],
                ['log_files_max_size','int',_('Maximum rotated log size (MB)'),[0,2147483647],_('0 means unlimited.')],
                ['log_files_max_age','int',_('Log retention (days)'),[0,2147483647]],
                ['log_files_max_backups','int',_('Maximum log backups'),[0,2147483647],_('0 keeps all backups.')]
            ]),
            text(_('Query logs can contain visited domains and client addresses. Leave log file paths unset when logging is not needed.')),
            settingsCard(_('Query logging'),_('Optional log of DNS queries.'),['query_log'],[
                ['file','string',_('Query log file')],
                ['format','enum',_('Log format'),formats]
            ]),
            ...safe(function(){return [list(['query_log'],'ignored_qtypes','ignoredQtypes',_('Query types excluded from logging'),_('DNS query type (e.g. AAAA)'))];}),
            settingsCard(_('Nonexistent domain logging'),_('Optional log of queries for nonexistent zones.'),['nx_log'],[
                ['file','string',_('Nonexistent domain log file')],
                ['format','enum',_('Log format'),formats]
            ])
        ];
    }
    function monitoring(){
        var s=monitor.settings(draft);
        var c=[text(_('The native DNSCrypt monitoring API provides aggregate statistics and resolver health. LuCI uses an authenticated local listener. No LAN or WAN port is opened.')),
            E('div',{class:'dcm-grid'},[core.tile(_('Monitoring status in draft'),s.enabled?_('Enabled'):_('Disabled'),s.enabled?'dcm-good':''),
                core.tile(_('Local listener'),s.listen||monitor.address),
                core.tile(_('LuCI monitoring profile'),s.compatible?_('Compatible'):_('Not configured'))])];
        if(s.enabled&&!s.compatible){
            c.push(E('p',{class:'dcm-warn'},[_('An existing monitoring configuration uses different settings. It is preserved. Use the TOML editor to manage it.')]));
            return c;
        }
        c.push(core.hintedHeading(_('Configuration help'),'monitoring_ui.profile'),text(_('The local profile uses aggregate-only privacy level 2, disables individual query logging and generates an authentication password. Save and safely apply the draft to activate it.')));
        if(!s.enabled)c.push(action(_('Prepare local monitoring'),function(){
            core.confirmAction(_('Prepare local monitoring'),_('Set the local monitoring profile in the draft? Existing disabled monitoring settings will be replaced.'),function(){
                edit(function(t){return monitor.prepare(t,s.compatible?s.password:monitor.generate());});
            });
        }));
        else c.push(action(_('Disable local monitoring'),function(){edit(monitor.disable);}));
        return c;
    }
    function balance(){
        return [settingsCard(_('Load balancing'),_('To spread requests across more fast resolvers, try p5 instead of p2. This does not guarantee different providers or anonymous routes.'),[],[
            ['lb_strategy','enum',_('Resolver selection strategy'),['wp2','p2','p3','p5','p10','ph','first','random'].map(function(s){return [s,s];})],
            ['lb_estimator','bool',_('Latency estimation')]
        ])];
    }
    function historyPanel(selected,excluded){
        function dateLabel(raw){
            var v=(raw||'').trim().split(/\s+/), month='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(v[1])+1;
            return month&&v.length===5?('0'+v[2]).slice(-2)+'.'+('0'+month).slice(-2)+'.'+v[4]+' '+v[3]:'—';
        }
        var box=E('div',{class:'dcm-tile'},[
            E('h3',{},[_('Cumulative statistics')]),
            text(_('Background collection continues with LuCI closed. This view refreshes every 60 seconds. Counters are stored in RAM.')),
            E('div',{class:'dcm-actions'},[
                core.button(_('Refresh statistics'),function(){return ctx.readStats(false);}),
                action(_('Reset statistics'),function(){
                    core.confirmAction(_('Reset statistics'),_('Clear all accumulated resolver and relay counters? This cannot be undone. DNSCrypt, the system log and the draft will be unchanged.'),function(){ctx.readStats(true);});
                },!state.stats||!state.stats.running||!state.stats.data)
            ])
        ]);
        if(state.statsError)box.appendChild(text(_('Refresh failed. Displayed data may be stale.')));
        if(!state.stats){
            if(!state.statsError)box.appendChild(text(_('Loading statistics…')));
            return box;
        }
        if(state.stats.running)box.appendChild(E('strong',{class:'dcm-good'},[_('Collector running')]));
        else box.appendChild(E('strong',{class:'dcm-bad'},[_('Collector stopped. Displayed counters may be stale.')]));
        if(!state.stats.data){
            if(state.stats.running)box.appendChild(text(_('Waiting for a completed DNSCrypt check in the system log.')));
            return box;
        }
        var lines=state.stats.data.trim().split('\n'),header=lines.shift().split('\t');
        var rows=lines.map(function(line){
            var v=line.split('\t'),ok=+v[1],timeout=+v[2],bad=+v[3],n=ok+timeout+bad;
            var avg=ok?Math.round(+v[4]/ok):null;
            return {relay:v[0].startsWith('R:'),name:v[0].slice(2),ok:ok,timeout:timeout,bad:bad,n:n,avg:avg,
                issue:bad>=2?_('Check signatures'):n>=3&&timeout*2>=n?_('Frequent timeouts'):ok>=3&&avg>=400?_('High average RTT'):''};
        }).filter(function(r){return r.n>0;});
        var active=selected.filter(function(s){return excluded.indexOf(s)<0;});
        var relays=rows.filter(function(r){return r.relay;}),servers=rows.filter(function(r){return !r.relay;});
        servers.forEach(function(r){
            r.group=excluded.indexOf(r.name)>=0?'excluded':!selected.length||active.indexOf(r.name)>=0?'active':'removed';
        });
        var review=servers.filter(function(r){return r.group==='active'&&r.issue;}).length;
        box.appendChild(E('div',{class:'dcm-grid dcm-stats-grid'},[
            core.tile(_('Check cycles'),header[0]),core.tile(_('Resolvers in history'),String(servers.length)),
            core.tile(_('Relays'),String(relays.length)),core.tile(_('Review active resolvers'),String(review),review?'dcm-warn':'dcm-good')
        ]));
        box.appendChild(text(_('First check')+' · '+dateLabel(header[2])));
        box.appendChild(text(_('Last completed check')+' · '+dateLabel(header[3])));
        if(header[1]==='1')box.appendChild(text(_('Storage limit reached. Some names were omitted.')));
        box.appendChild(text(_('OK share = OK / (OK + timeouts + signature errors). Average initial RTT uses successful checks. Relay results describe entire routes.')));
        box.appendChild(text(_('Review after two signature errors, at least half timeouts in three or more observations, or average RTT of 400 ms or higher over three or more successes.')));
        var group=state.group||'active',order=state.order||'review';
        function changeFilter(){
            ['historyServers','historyRelays'].forEach(function(k){if(state[k])state[k].top=0;});
            ctx.repaint();
        }
        var modes=[['active',_('Active')],['excluded',_('Excluded')],['all',_('All')]];
        var sorting=[['review',_('Recommendations first')],['name',_('Name A–Z')],['rtt',_('Highest RTT')],['success',_('Lowest success rate')],['errors',_('Most errors')]];
        var select=E('select',{class:'cbi-input-select','aria-label':_('Sort by')},sorting.map(function(s){return E('option',{value:s[0]},[s[1]]);}));
        select.value=order;
        select.addEventListener('change',function(){state.order=select.value;changeFilter();});
        box.appendChild(E('div',{class:'dcm-actions'},[select,core.button(_('Problems only'),function(){
            state.onlyIssues=!state.onlyIssues;changeFilter();
        },state.onlyIssues?'cbi-button-action':'')]));
        box.appendChild(text(_('RTT in ms: green below 100, amber from 100, red from 400.')));
        function listRows(items,id,title){
            box.appendChild(E('h4',{},[title]));
            if(id==='historyServers'){
                box.appendChild(E('div',{class:'dcm-actions'},modes.map(function(m){
                    var count=servers.filter(function(r){return m[0]==='all'||r.group===m[0];}).length;
                    return core.button(m[1]+' ('+count+')',function(){
                        state.group=m[0];changeFilter();
                    },group===m[0]?'cbi-button-action':'');
                })));
                if(!selected.length)box.appendChild(text(_('Automatic selection: active includes all observed resolvers except exclusions.')));
                items=items.filter(function(r){return group==='all'||group===r.group;});
            }
            if(state.onlyIssues)items=items.filter(function(r){return r.issue;});
            items.sort(function(a,b){
                var byName=a.name.localeCompare(b.name);
                if(order==='name')return byName;
                if(order==='rtt')return (b.avg===null?-1:b.avg)-(a.avg===null?-1:a.avg)||byName;
                if(order==='errors')return b.timeout+b.bad-a.timeout-a.bad||byName;
                if(order==='success')return a.ok/a.n-b.ok/b.n||byName;
                return Number(!!b.issue)-Number(!!a.issue)||a.ok/a.n-b.ok/b.n||b.avg-a.avg||byName;
            });
            box.appendChild(searchList(id,items,function(r){return r.name+' '+r.issue;},function(r){
                var details=['OK '+r.ok+'/'+r.n+' ('+(100*r.ok/r.n).toFixed(1)+'%)','TIMEOUT '+r.timeout,_('Signature errors')+' '+r.bad];
                if(r.group==='excluded')details.push(_('Excluded'));
                if(r.group==='removed')details.push(_('Outside current selection'));
                var color=r.avg===null?'':r.avg>=400?'dcm-bad':r.avg>=100?'dcm-warn':'dcm-good';
                var children=[E('strong',{},[r.name]),E('div',{class:'dcm-note'},[details.join(' · ')+' · ',E('strong',{class:color},['RTT '+(r.avg===null?'—':r.avg+' ms')])])];
                if(r.issue)children.push(E('span',{class:'dcm-warn'},[r.issue]));
                var nodes=[E('div',{class:'dcm-entry-name'},children)];
                if(r.issue&&!r.relay&&active.indexOf(r.name)>=0&&active.some(function(n){return n!==r.name;}))
                    nodes.push(action(_('Exclude in draft'),function(){edit(function(t){return structured.addList(t,[],'disabled_server_names',r.name);});}));
                return E('div',{class:'dcm-list-row'},nodes);
            }));
        }
        listRows(servers,'historyServers',_('Resolvers'));
        listRows(relays,'historyRelays',_('Relays'));
        return box;
    }
    function analysis(){
        var out=[E('h3',{},[_('Draft recommendations')])],selected=[],excluded=[];
        try{
            selected=structured.getList(draft,[],'server_names');
            excluded=structured.getList(draft,[],'disabled_server_names');
            if(selected.length){
                out.push(text(_('Explicit selection bypasses require_* filters. Verify resolver properties in the catalog.')));
                var unused=structured.getRoutes(draft).filter(function(r){return r.server!=='*'&&selected.indexOf(r.server)<0;});
                if(unused.length)out.push(text(_('Routes outside the selected list. Check before removing:')+' '+unused.map(function(r){return r.server;}).join(', ')));
            }
            var boot=structured.getList(draft,[],'bootstrap_resolvers');
            if(boot.length&&JSON.stringify(boot)===JSON.stringify(structured.getList(draft,[],'fallback_resolvers')))
                out.push(action(_('Remove duplicate fallback_resolvers from draft'),function(){
                    edit(function(t){return structured.unsetValue(t,[],'fallback_resolvers','array');});
                }));
        }catch(e){out.push(warning());}
        out.unshift(historyPanel(selected,excluded));
        out.push(E('h3',{},[_('Resolver checks')]),text(_('Local system log snapshot. Initial RTT is not query latency. The log may be truncated or reflect an older configuration. Check repeated failures before excluding a resolver.')),
            action(_('Read system log'),function(){
                state.scanning=true;ctx.repaint();
                return core.analysis().then(core.checkResponse).then(function(r){state.scan=analyzeLog(r.log||'');})
                    .catch(function(e){state.scan=null;core.notifyError(e);}).finally(function(){state.scanning=false;ctx.repaint();});
            },state.scanning));
        var scan=state.scan;
        if(!scan)return out;
        var t=scan.totals;
        out.push(text([_('Live resolvers')+' '+(t.live===null?'?':t.live),'RTT '+t.measured,'> 300 ms '+t.over300,'TIMEOUT '+t.timeouts,_('Signature errors')+' '+t.signatures].join(' · ')));
        if(t.live===null||t.live!==t.measured)out.push(text(_('Missing or incomplete latency table. Missing names do not indicate failures.')));
        if(t.signatures)out.push(text(_('Check the source and certificate for signature errors. Keep verification enabled.')));
        if(scan.relays.length)out.push(text(_('Timeouts per relay / observed routes. Check shared relays first.')+' '+scan.relays.map(function(g){return g.name+' '+g.timeouts+'/'+g.n;}).join(', ')));
        out.push(E('details',{},[E('summary',{},[_('Anonymous summary for copying')]),E('pre',{},[JSON.stringify(t,null,2)])]));
        var active=selected.filter(function(s){return excluded.indexOf(s)<0;});
        out.push(searchList('probeRows',scan.items,function(r){return r.name+' '+r.relay+(r.timeout?' TIMEOUT':'')+(r.signature?' signature':'');},function(r){
            var labels=[r.name,r.relay,r.signature?_('Signature error'):'',r.timeout?'TIMEOUT':'',r.rtt===null?'':r.rtt+' ms'];
            if(excluded.indexOf(r.name)>=0)labels.push(_('Excluded'));
            var nodes=[E('div',{class:'dcm-entry-name'},[labels.filter(Boolean).join(' · ')])];
            if((r.timeout||r.signature||r.rtt>300)&&active.indexOf(r.name)>=0&&active.some(function(n){return n!==r.name;}))
                nodes.push(action(_('Exclude in draft'),function(){edit(function(s){return structured.addList(s,[],'disabled_server_names',r.name);});}));
            return E('div',{class:'dcm-list-row'},nodes);
        }));
        return out;
    }
    if(tab==='balance')return safe(balance);
    if(tab==='analysis')return analysis();
    if(tab==='monitoring')return safe(monitoring);
    if(tab==='filtering')return safe(filtering);
    if(tab==='privacy')return safe(privacy);
    if(tab==='servers')return safe(servers);
    if(tab==='routes')return safe(routes);
    if(tab==='sources')return [text(_('Source and static-entry changes affect only the draft; cache files are not changed by the editor itself.'))]
        .concat(safe(function(){return sourceTables('sources');}),safe(function(){return sourceTables('static');}));
    return [];
}
return baseclass.extend({render:render,analyzeLog:analyzeLog});
