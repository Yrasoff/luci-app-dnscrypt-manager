'use strict';
'require view';
'require dom';
'require poll';
'require dnscrypt-manager.core as core';
'require dnscrypt-manager.toml as toml';
'require dnscrypt-manager.advanced as advanced';
'require dnscrypt-manager.rules as rules';

var groups=[
    {title:_('Protocols and server filters'),fields:[
        ['ipv4_servers',_('IPv4 servers')],['ipv6_servers',_('IPv6 servers')],
        ['dnscrypt_servers','DNSCrypt'],['doh_servers','DoH'],['odoh_servers','ODoH'],
        ['require_dnssec',_('Require DNSSEC')],['require_nolog',_('Require no logging')],['require_nofilter',_('Require no filtering')],
        ['force_tcp',_('Force TCP')],['http3','HTTP/3'],['http3_probe',_('Probe HTTP/3')]
    ]},
    {title:_('Network and performance'),fields:[
        ['max_clients',_('Maximum clients'),1,65535],['timeout',_('Query timeout (ms)'),1,60000],
        ['keepalive',_('HTTP keepalive (s)'),0,3600],['netprobe_timeout',_('Network probe timeout (s)'),-1,3600],
        ['ignore_system_dns',_('Ignore system DNS')],['block_ipv6',_('Block IPv6 queries')],
        ['block_unqualified',_('Block unqualified names')],['block_undelegated',_('Block undelegated names')],
        ['log_level',_('Log level (0–6)'),0,6]
    ]},
    {title:_('DNS cache'),fields:[
        ['cache',_('Enable cache')],['cache_size',_('Cache size'),1,1048576],
        ['cache_min_ttl',_('Minimum TTL (s)'),0,2147483647],['cache_max_ttl',_('Maximum TTL (s)'),0,2147483647],
        ['cache_neg_min_ttl',_('Negative minimum TTL (s)'),0,2147483647],['cache_neg_max_ttl',_('Negative maximum TTL (s)'),0,2147483647]
    ]}
];
var activeStages=['queued','validating','baseline','saving','restarting','probing'];
var stageNames={
    idle:_('Ready'),queued:_('Queued'),validating:_('Checking configuration'),baseline:_('Checking current DNS'),
    saving:_('Saving configuration'),restarting:_('Restarting service'),probing:_('Checking DNS after restart'),
    checked:_('Candidate checked'),saved:_('Saved without restart'),applied:_('Applied successfully'),
    rolled_back:_('Previous configuration restored'),failed:_('Operation failed'),recovery_required:_('Recovery required'),unchanged:_('No changes')
};

return view.extend({
    load:function(){
        return Promise.all([core.configuration(),core.job(),core.backups()].map(function(p){return p.then(core.checkResponse).catch(function(e){return {failure:String(e.message||e)};});}));
    },
    render:function(initial){
        var root=E('div'), panel=E('div'), tools=E('div',{class:'dcm-actions'}), status=E('div'),
            tabs=E('div',{class:'dcm-actions'}), data=initial[0], job=initial[1], backupData=initial[2],
            draft=data.current||'', selected='visual', sending=false, writable=core.writeable(), controls=[];
        var advancedState={}, ruleState={}, catalogData=null, catalogError='', catalogLoading=false;
        var historyBusy=false, nextHistory=0;
        function readStats(reset){
            if(historyBusy||selected!=='analysis'||(reset&&blocked()))return Promise.resolve();
            historyBusy=true;
            nextHistory=Date.now()+60000;
            return (reset?core.resetHistory('reset'):core.historyStats()).then(core.checkResponse).then(function(r){
                var old=advancedState.stats;
                advancedState.stats=r;
                if(reset){advancedState.historyServers=null;advancedState.historyRelays=null;}
                if(selected!=='analysis'||!root.isConnected)return;
                if(!reset&&old&&old.data===r.data&&old.running===r.running&&!advancedState.statsError)return;
                advancedState.statsError=false;
                var focused=document.activeElement, key=focused&&focused.getAttribute('data-history');
                var pos=key?[focused.selectionStart,focused.selectionEnd]:null;
                if(!reset)panel.querySelectorAll("input[data-history]").forEach(function(input){
                    var list=advancedState[input.getAttribute("data-history")];
                    if(list)list.top=input.closest(".dcm-list").querySelector(".dcm-scroll").scrollTop;
                });
                paint();
                panel.querySelectorAll("input[data-history]").forEach(function(input){
                    var list=advancedState[input.getAttribute("data-history")];
                    if(list)input.closest(".dcm-list").querySelector(".dcm-scroll").scrollTop=list.top;
                });
                if(key){
                    var target=panel.querySelector('[data-history="'+key+'"]');
                    if(target){target.focus({preventScroll:true});target.setSelectionRange(pos[0],pos[1]);}
                }
            }).catch(function(e){
                advancedState.statsError=true;
                if(selected==='analysis'){paint();core.notifyError(e);}
            }).finally(function(){historyBusy=false;});
        }
        if(!writable)selected='raw';
        function editableTab(){return ['visual','servers','balance','analysis','sources','routes','filtering','rules','privacy','monitoring','raw'].indexOf(selected)>=0;}
        function active(){return sending||catalogLoading||activeStages.indexOf(job.stage)>=0;}
        function blocked(){return active()||job.stage==='recovery_required'||!writable||data.current_state!=='ok';}
        function pendingRules(){return rules.dirty(ruleState);}
        function changed(){return draft!==(data.current||'')||pendingRules();}
        function updateTools(){
            var dirty=changed(), a=[];
            var reloadButton=core.button(_('Reload configuration'),function(){
                if(dirty)core.confirmAction(_('Discard changes'),_('Reloading will discard your unsaved changes.'),reloadAll);
                else reloadAll();
            }); reloadButton.disabled=active();a.push(reloadButton);
            function action(label,mode,disabled,warning){
                var b=core.button(label,function(){if(warning)core.confirmAction(label,warning,function(){submit(mode);});else submit(mode);});
                b.disabled=disabled;return b;
            }
            if(editableTab()){
                a.push(action(_('Check draft'),'check',blocked()||pendingRules()));
                a.push(action(_('Save without restart'),'save',blocked()||!dirty||pendingRules(),_('The file will be validated and saved with a backup. The running service will not be restarted; changes take effect after its next restart.')));
                a.push(action(_('Save and apply safely'),'apply',blocked()||!dirty||pendingRules(),_('DNSCrypt will restart after validation and backup. DNS may be temporarily unavailable. The old configuration will be restored if the DNS probe fails.')));
                var discard=core.button(_('Discard changes'),function(){draft=data.current||'';ruleState={};paint();});
                discard.disabled=!dirty||active();a.push(discard);
            }
            a.push(E('span',{class:'dcm-note'},[pendingRules()?_('Prepare or discard rule edits before checking or saving.'):dirty?_('Unsaved changes'):_('No unsaved changes')]));
            dom.content(tools,a);
            controls=controls.filter(function(c){return root.contains(c);});
            controls.forEach(function(c){c.disabled=c.dcmDisabled||blocked();});
            if(rawArea)rawArea.readOnly=blocked()||selected!=='raw';
        }
        var rawArea=null;
        var appliedUntil=0, hideTimer;
        function paintStatus(){
            if(job.stage==='applied'&&!job.failure&&Date.now()>=appliedUntil){dom.content(status,[]);return;}
            var stage=job.stage||'idle', msg=job.failure||job.output||'';
            var cls=stage==='failed'||stage==='recovery_required'?'dcm-bad':stage==='applied'||stage==='saved'||stage==='checked'?'dcm-good':'';
            var c=[E('strong',{class:cls},[stageNames[stage]||stage])];
            if(msg)c.push(E('pre',{class:'dcm-result'},[msg]));
            if(job.backup)c.push(E('p',{class:'dcm-note'},[_('Backup:'),' ',job.backup]));
            if(stage==='recovery_required'){
                var b=core.button(_('Recover previous configuration'),function(){
                    core.confirmAction(_('Recover previous configuration'),_('Recovery restores the pending backup if the active file still matches the trial, and requests a service restart.'),function(){
                        sending=true;updateTools();
                        core.recover().then(core.checkResponse).then(function(r){job=r;return reloadAll();}).catch(core.notifyError).finally(function(){sending=false;paint();});
                    });
                },'cbi-button-negative');
                b.disabled=!writable||active();c.push(b);
            }
            dom.content(status,[E('div',{class:'dcm-status'},c)]);
        }
        function textPanel(value, readonly){
            var t=core.textArea(_('TOML configuration'),readonly);t.value=value;
            if(!readonly){rawArea=t;t.addEventListener('input',function(){draft=t.value;updateTools();});}
            return t;
        }
        function visual(){
            var scan=toml.scan(draft), c=[];
            c.push(E('p',{class:'dcm-note'},[_('Only selected top-level scalar settings are changed. All other TOML text is preserved. Unset means DNSCrypt uses its own default. Use the TOML editor for complex parameters.')]));
            if(!scan.safe)c.push(E('div',{class:'alert-message warning'},[_('Complex or unsupported TOML layout. Visual editing is disabled to avoid damaging the file.')]));
            groups.forEach(function(group){
                var g=[];
                group.fields.forEach(function(field){
                    var key=field[0], label=field[1], entry=scan.entries[key], bool=field.length===2, unsupported=entry&&(entry.unsupported||entry.duplicate);
                    var current=entry&&entry.value!=null?entry.value:'';
                    if(!bool&&current)current=current.replace(/_/g,'');
                    var input;
                    if(bool){
                        input=E('select',{class:'cbi-input-select','aria-label':label});
                        if(!entry)input.appendChild(E('option',{value:''},[_('Unset (default)')]));
                        if(unsupported||entry&&current!=='true'&&current!=='false')input.appendChild(E('option',{value:current},[_('Unsupported value')]));
                        input.appendChild(E('option',{value:'true'},[_('Enabled')]));
                        input.appendChild(E('option',{value:'false'},[_('Disabled')]));
                        input.value=current;
                    }else{
                        input=E('input',{class:'cbi-input-text',type:'number',min:field[2],max:field[3],step:1,placeholder:_('Unset (default)'),'aria-label':label});
                        input.value=current;
                    }
                    var wrongType=entry&&!unsupported&&(bool?!/^(true|false)$/.test(current):!/^[+-]?\d+$/.test(current));
                    input.dcmDisabled=!!(unsupported||wrongType||!scan.safe);
                    input.addEventListener('change',function(){
                        var value=input.value;
                        // Removing existing keys is performed deliberately in the raw editor.
                        if(!value||(!bool&&(!/^-?\d+$/.test(value)||Number(value)<field[2]||Number(value)>field[3]))){
                            input.value=current;return;
                        }
                        try{draft=toml.set(draft,key,value);current=value;if(bool && input.options[0] && input.options[0].value==='')input.remove(0);updateTools();}
                        catch(e){input.value=current;core.notifyError(new Error(_('This value must be edited in the TOML editor.')));}
                    });
                    controls.push(input);
                    g.push(core.field(key,label,input));
                });
                c.push(E('h3',{},[group.title]),E('div',{class:'dcm-setting-grid'},g));
            });
            return c;
        }
        function backupPanel(){
            var c=[E('p',{class:'dcm-note'},[_('Private backups are stored on the router before every successful save or apply. Limit: 20. Delete unwanted copies manually.')])];
            if(backupData.failure)c.push(E('p',{},[backupData.failure]));
            var list=(backupData.items||[]).slice().reverse();
            if(!list.length)c.push(E('p',{},[_('No backups yet.')]));
            list.forEach(function(item){
                function restore(mode){core.confirmAction(_('Restore backup'),_('The current file will be backed up and the selected backup validated before replacement. Unsaved editor changes will be discarded after success.'),function(){submit(mode,item.name);});}
                var save=core.button(_('Restore without restart'),function(){restore('save');});
                var apply=core.button(_('Restore and apply'),function(){restore('apply');});
                var del=core.button(_('Delete backup'),function(){core.confirmAction(_('Delete backup'),_('Permanently remove this backup?'),function(){
                    sending=true;updateTools();core.deleteBackup(item.name).then(core.checkResponse).then(loadBackups).catch(core.notifyError).finally(function(){sending=false;paint();});
                });},'cbi-button-negative');
                save.dcmDisabled=apply.dcmDisabled=del.dcmDisabled=false;controls.push(save,apply,del);
                c.push(E('div',{class:'dcm-tile'},[E('strong',{},[item.name]),E('p',{class:'dcm-note'},[String(item.size)+' B']),E('div',{class:'dcm-actions'},[save,apply,del])]));
            });return c;
        }
        function paint(){
            controls=[];rawArea=null;
            var t=[['visual',_('Visual settings')],['servers',_('DNS servers')],['balance',_('Load balancing')],['analysis',_('Analysis')],['sources',_('Sources')],['routes',_('Anonymization')],['filtering',_('Filtering')],['rules',_('Rule files')],['privacy',_('Privacy and logging')],['monitoring',_('Monitoring setup')],['raw',_('TOML editor')],['incoming',_('New package configuration')],['backups',_('Backups')]];
            dom.content(tabs,t.map(function(x){var b=core.button(x[1],function(){selected=x[0];paint();if(selected==="analysis")readStats(false);},selected===x[0]?'cbi-button-action':'');b.disabled=x[0]==='incoming'&&data.incoming_state==='missing';return b;}));
            var c=[];
            if(selected==='backups')c=backupPanel();
            else if(data.failure)c=[E('div',{class:'alert-message warning'},[data.failure])];
            else if(selected==='incoming'){
                c.push(E('p',{class:'dcm-path'},[(data.config_path||'')+'.apk-new']));
                if(data.incoming_state==='ok')c.push(textPanel(data.incoming||'',true));
                else c.push(E('p',{},[_('Configuration cannot be read or does not exist.')]));
            }else if(data.current_state!=='ok'){
                c.push(E('div',{class:'alert-message warning'},[data.current_state==='too_large'?_('Configuration exceeds the 64 KiB preview limit.'):_('Configuration cannot be read or does not exist.')]));
            }else if(selected==='visual')c=visual();
            else if(selected==='rules' && writable)c=rules.render({
                state:ruleState,draft:function(){return draft;},hash:function(){return data.current_hash;},
                register:function(c){c.disabled=c.dcmDisabled||blocked();controls.push(c);},refreshControls:updateTools,repaint:paint,
                setDraft:function(fn){var next=fn(draft);if(new TextEncoder().encode(next).length>65536)throw new Error(_('Configuration exceeds the 64 KiB preview limit.'));draft=next;},
                run:function(request,done,fail){
                    if(blocked())return;
                    sending=true;updateTools();
                    Promise.resolve().then(request).then(core.checkResponse).then(done).catch(function(e){if(fail)fail(e);else core.notifyError(e);})
                        .finally(function(){sending=false;paint();});
                }
            });
            else if(selected==='rules')c=[E('p',{class:'dcm-note'},[_('Write access is required to manage local rule files.')])];

            else if(['servers','balance','analysis','sources','routes','filtering','privacy','monitoring'].indexOf(selected)>=0)c=advanced.render(selected,{
                draft:function(){return draft;},state:advancedState,readStats:readStats,
                change:function(fn,keepPanel){if(blocked())return false;try{var next=fn(draft);if(new TextEncoder().encode(next).length>65536)throw new Error('size');draft=next;if(keepPanel)updateTools();else paint();return true;}
                    catch(e){core.notifyError(new Error(_('Could not edit this entry. Check the value, duplicates, size limit or use the TOML editor.')));return false;}},
                register:function(c){c.disabled=c.dcmDisabled||blocked();controls.push(c);},refreshControls:updateTools,repaint:paint,
                catalog:function(){return catalogData;},catalogError:function(){return catalogError;},loading:function(){return catalogLoading;},loadCatalog:loadCatalog
            });
            else{
                c.push(E('p',{class:'dcm-path'},[data.config_path||'']));
                c.push(textPanel(draft,!writable));
            }
            dom.content(panel,c);paintStatus();updateTools();
        }
        function loadCatalog(){
            if(blocked())return;catalogLoading=true;catalogError='';paint();
            core.catalog().then(core.checkResponse).then(function(r){
                if(r.code!==0)throw new Error(r.output||_('Catalog request failed.'));
                var names=r.names?r.names.split('\n'):[],protos=r.protos?r.protos.split('\n'):[];
                if(names.length!==protos.length||names.some(function(n,i){return !n||!protos[i];}))throw new Error(_('Catalog request failed.'));
                catalogData=names.map(function(n,i){return {name:n,proto:protos[i]};}).sort(function(a,b){return a.name.localeCompare(b.name);});
            }).catch(function(e){catalogError=String(e.message||e);}).finally(function(){catalogLoading=false;paint();});
        }
        function loadBackups(){return core.backups().then(core.checkResponse).then(function(r){backupData=r;});}
        function loadConfig(){return core.configuration().then(core.checkResponse).then(function(r){data=r;draft=r.current||'';ruleState={};catalogData=null;catalogError='';advancedState.routeIndex=-1;});}
        function reloadAll(){return Promise.all([loadConfig(),loadBackups()]).then(paint).catch(core.notifyError);}
        function submit(mode,backup){
            if(blocked()||(!backup&&pendingRules()))return;
            sending=true;updateTools();
            var p=backup?core.restore(mode,data.current_hash,backup):core.edit(mode,data.current_hash,draft);
            return p.then(core.checkResponse).then(function(r){job=r;paintStatus();})
                .catch(core.notifyError).finally(function(){sending=false;updateTools();});
        }
        function refreshJob(){
            if(selected==="analysis"&&root.isConnected&&!document.hidden&&Date.now()>=nextHistory)readStats(false);
            if(sending)return Promise.resolve();
            var before=job.stage;
            return core.job().then(core.checkResponse).then(function(r){
                job=r;
                if(r.stage==='applied'&&activeStages.indexOf(before)>=0){
                    appliedUntil=Date.now()+10000;
                    clearTimeout(hideTimer);
                    hideTimer=setTimeout(function(){appliedUntil=0;paintStatus();},10000);
                    paintStatus();
                }
                if(activeStages.indexOf(before)>=0&&activeStages.indexOf(r.stage)<0){
                    if(r.stage==='saved'||r.stage==='applied')return reloadAll();
                    return loadBackups().then(paint);
                }
                paintStatus();updateTools();
            }).catch(function(e){job.failure=String(e.message||e);paintStatus();});
        }
        root.appendChild(core.style());root.appendChild(core.heading(_('Configuration'),'0.8.0-beta.2'));
        root.appendChild(E('p',{class:'dcm-note'},[_('Hover over the information icon for a short explanation, or click it to read the description.')]));
        root.appendChild(E('p',{class:'dcm-note'},[_('The configuration may contain credentials, tokens or private server addresses. Do not share it publicly.')]));
        root.appendChild(tabs);root.appendChild(status);root.appendChild(tools);root.appendChild(panel);
        paint();poll.add(refreshJob,3);return root;
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
