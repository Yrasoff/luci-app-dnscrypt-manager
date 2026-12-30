'use strict';
'require baseclass';
'require dom';
'require dnscrypt-manager.core as core';
'require dnscrypt-manager.rule-model as model';

function render(ctx){
    var s=ctx.state, id=s.id||'blocked_names', d=model.definition(id), path;
    s.id=id;
    function note(value){return E('p',{class:'dcm-note'},[value]);}
    function action(label,fn,disabled){
        var b=core.button(label,fn);b.dcmDisabled=!!disabled;ctx.register(b);return b;
    }
    function editText(value,keep){
        if(new TextEncoder().encode(value).length>65536){core.notifyError(new Error(_('The rule file exceeds the 64 KiB editor limit. It was not changed.')));return false;}
        s.entry.text=value;if(!keep)ctx.repaint();else ctx.refreshControls();return true;
    }
    function discardThen(run){
        if(model.dirty(s))core.confirmAction(_('Discard unprepared rules'),_('Unprepared changes to this rule file will be lost.'),run);
        else run();
    }
    var choose=E('select',{class:'cbi-input-select','aria-label':_('Rule type')},model.definitions.map(function(f){return E('option',{value:f.id},[f.label]);}));
    choose.value=id;
    choose.addEventListener('change',function(){
        var next=choose.value;choose.value=id;
        discardThen(function(){s.id=next;s.entry=null;s.error='';s.query='';s.raw=false;s.editLine=0;s.scrollTop=0;s.rendered=0;ctx.repaint();});
    });
    ctx.register(choose);
    var c=[note(_('Edit local DNS rule files. Preparing a revision creates a new file without changing the original, then links it in the shared TOML draft. Use Check draft and Save and apply safely to activate it.')),
        E('div',{class:'dcm-actions'},[choose,core.hint(core.helpKey(d.path,d.key),d.label)])];
    try{path=model.filePath(ctx.draft(),id);}
    catch(e){c.push(E('p',{class:'dcm-warn'},[_('Unsupported TOML layout. Set the rule file path in the TOML editor first.')]));return c;}
    c.push(E('p',{class:'dcm-note dcm-path'},[d.path.concat(d.key).join('.')+' = '+(path||_('Unset (default)'))]));
    if(s.entry&&s.entry.path!==path){
        if(model.dirty(s)){
            c.push(E('p',{class:'dcm-warn'},[_('The rule path changed in the TOML draft. Discard these unprepared edits before loading another file.')]),
                action(_('Discard unprepared rules'),function(){discardThen(function(){s.entry=null;s.error='';ctx.repaint();});}));
            return c;
        }
        s.entry=null;s.error='';
    }
    if(!s.entry&&!path)s.entry={path:'',original:'',text:'',hash:'missing',missing:true};
    function load(){
        discardThen(function(){ctx.run(function(){return core.ruleFile(id,path,ctx.hash());},function(r){
            if((r.state!=='ok'&&r.state!=='missing')||typeof r.content!=='string'||!(/^(missing|[a-f0-9]{64})$/.test(r.hash)))throw new Error(_('Invalid rule file response.'));
            s.entry={path:path,text:r.content,original:r.content,hash:r.hash,missing:r.state==='missing'};s.error='';s.editLine=0;s.scrollTop=0;s.rendered=0;
        },function(e){s.error=String(e.message||e);});});
    }
    if(path)c.push(E('div',{class:'dcm-actions'},[action(s.entry?_('Reload rule file'):_('Load rule file'),load)]));
    if(s.error)c.push(E('p',{class:'dcm-bad dcm-note'},[s.error]));
    if(!s.entry){c.push(note(_('Existing files outside the configuration directory, links, non-text files and files over 64 KiB are not imported or modified.')));return c;}
    var entry=s.entry;
    if(entry.missing)c.push(note(_('No rule file exists at this path. Add rules to create a managed revision.')));
    var all=model.rows(id,entry.text),invalid=all.filter(function(row){return !row.valid;});
    function prepare(){
        if(!model.dirty(s))return;
        var text=entry.text;
        function stage(){
            ctx.run(function(){return core.ruleStage(id,path,ctx.hash(),entry.hash,text);},function(r){
                if(typeof r.path!=='string'||!new RegExp('^dcm-rules/'+id+'-[a-f0-9]{64}\\.txt$').test(r.path)||!(/^[a-f0-9]{64}$/.test(r.hash))||
                    r.path!=='dcm-rules/'+id+'-'+r.hash+'.txt')throw new Error(_('Invalid rule file response.'));
                ctx.setDraft(function(t){return model.setPath(t,id,r.path);});
                s.entry={path:r.path,text:text,original:text,hash:r.hash,missing:false};s.error='';s.editLine=0;s.prepared=true;
            },function(e){s.error=String(e.message||e);});
        }
        // DNSCrypt -check validates TOML, but certain malformed rules are
        // only logged by its plugins. This is a conservative advisory check.
        var issues=model.rows(id,text).filter(function(row){return !row.valid;});
        if(issues.length)core.confirmAction(_('Possible rule syntax issues'),_('Review the highlighted lines. This basic check is not a DNSCrypt parser. Prepare the revision anyway?')+' '+issues.slice(0,12).map(function(x){return x.line;}).join(', '),stage);
        else stage();
    }
    var prepareButton=action(_('Prepare rule revision'),prepare,!model.dirty(s));
    var resetButton=action(_('Discard unprepared rules'),function(){discardThen(function(){entry.text=entry.original;s.editLine=0;ctx.repaint();});},!model.dirty(s));
    var bytes=E('span',{class:'dcm-note','aria-live':'polite'},[all.length+' '+_('Rules')+' · '+new TextEncoder().encode(entry.text).length+' / 65536 B']);
    c.push(E('div',{class:'dcm-actions'},[prepareButton,resetButton,bytes]));
    if(s.prepared)c.push(note(_('A managed rule file is prepared. Save and safely apply the TOML draft to use it. Earlier revisions remain available to backups.')));
    var mode=E('div',{class:'dcm-actions'},[
        action(_('Rule list'),function(){s.raw=false;s.editLine=0;ctx.repaint();},!s.raw),
        action(_('Rule text'),function(){s.raw=true;s.editLine=0;ctx.repaint();},!!s.raw)
    ]);
    c.push(mode);
    if(s.raw){
        var area=core.textArea(_('Rule file text'),false);area.value=entry.text;
        ctx.register(area);
        area.addEventListener('input',function(){
            // Browsers normalise line endings in editable text areas. Visual
            // edits preserve all unrelated line endings and comments.
            if(!editText(area.value,true)){area.value=entry.text;return;}
            var rows=model.rows(id,entry.text);
            bytes.textContent=rows.length+' '+_('Rules')+' · '+new TextEncoder().encode(entry.text).length+' / 65536 B';
            prepareButton.dcmDisabled=resetButton.dcmDisabled=!model.dirty(s);
            ctx.refreshControls();
        });
        c.push(area,note(_('Raw text supports advanced rule syntax. Line endings may be normalized when edited.')));
        return c;
    }
    if(invalid.length)c.push(E('p',{class:'dcm-warn dcm-note'},[_('Possible rule syntax issues')+': '+invalid.length+' · '+_('Review highlighted rows or use the rule text editor.')]));
    if(d.shape==='forward')c.push(note(_('Forwarding destinations may be IP addresses with optional ports, $DHCP or $BOOTSTRAP. These requests may bypass encrypted DNS.')));
    else if(d.shape==='name')c.push(note(_('Use a name or glob pattern. An optional schedule must already exist in the TOML configuration.')));
    else if(d.shape==='ip')c.push(note(_('Use an IP address or a trailing-star prefix pattern. CIDR is not supported by these lists.')));
    else c.push(note(_('Map a name or glob pattern to one IP address or hostname per line. Multiple addresses can use repeated names.')));
    function input(label,value,placeholder){
        var i=E('input',{class:'cbi-input-text',type:'text','aria-label':label,placeholder:placeholder||label,value:value||''});
        ctx.register(i);return i;
    }
    function form(row){
        var a=input(d.shape==='ip'?_('IP address or pattern'):_('Domain or pattern'),row&&row.pattern,d.example);
        var targetLabel=d.shape==='name'?_('Schedule (optional)'):d.shape==='forward'?_('DNS servers'):_('Target IP or hostname');
        var b=d.shape==='ip'?null:input(targetLabel,row&&row.target,d.target||targetLabel);
        function save(){
            try{
                var text=row?model.replace(id,entry.text,row,a.value,b?b.value:''):model.add(id,entry.text,a.value,b?b.value:'');
                if(new TextEncoder().encode(text).length>65536)throw new Error('size');
                s.editLine=0;editText(text);
            }catch(e){core.notifyError(new Error(_('Invalid rule. Check the pattern, target and file size.')));}
        }
        var saveButton=action(row?_('Update rule'):_('Add rule'),save);
        [a,b].filter(Boolean).forEach(function(i){i.addEventListener('keydown',function(e){if(e.key==='Enter'){e.preventDefault();if(!saveButton.disabled)saveButton.click();}});});
        return E('div',{class:'dcm-actions dcm-entry-actions'},[a].concat(b?[b]:[],[saveButton],row?[action(_('Cancel'),function(){s.editLine=0;ctx.repaint();})]:[]));
    }
    c.push(form(null));
    var search=E('input',{class:'cbi-input-text',type:'search',placeholder:_('Search'),'aria-label':_('Search rules'),value:s.query||''});
    var list=E('div',{class:'dcm-scroll',tabindex:'0'}), count=E('span',{class:'dcm-note','aria-live':'polite'});
    // Render incrementally in a single scrollable list; filtering always
    // searches every rule, including those not yet rendered.
    var filtered=[],offset=0;
    function paintMore(){
        var next=filtered.slice(offset,offset+160);
        next.forEach(function(row){
            var name=E('div',{class:'dcm-entry-name'},[
                E('code',{},[row.pattern]),row.target?E('div',{class:'dcm-note'},[row.target]):E('span'),
                row.valid?E('span'):E('div',{class:'dcm-warn dcm-note'},[_('Possible syntax issue')+' · '+_('Line')+' '+row.line])
            ]);
            var buttons=E('div',{class:'dcm-row-actions'},[
                action(s.editLine===row.line?_('Collapse'):_('Edit'),function(){s.editLine=s.editLine===row.line?0:row.line;ctx.repaint();}),
                action(_('Remove'),function(){core.confirmAction(_('Remove rule'),_('Remove this rule from the unprepared revision?'),function(){s.editLine=0;editText(model.remove(entry.text,row));});})
            ]);
            var line=E('div',{class:'dcm-list-row'},[name,buttons]);
            list.appendChild(line);
            if(s.editLine===row.line)list.appendChild(form(row));
        });
        offset+=next.length;
        s.rendered=offset;
        if(!filtered.length)list.appendChild(note(_('No matching entries.')));
        count.textContent=filtered.length+' / '+all.length;
        if(list.isConnected)ctx.refreshControls();
    }
    function paintList(){
        var q=(s.query||'').toLowerCase();filtered=all.filter(function(row){return !q||row.raw.toLowerCase().indexOf(q)>=0;});offset=0;
        var previouslyRendered=s.rendered||0,previousTop=s.scrollTop||0;
        dom.content(list,[]);paintMore();
        while(offset<previouslyRendered&&offset<filtered.length)paintMore();
        // Keep the opened row accessible after repaint for long lists.
        var index=filtered.findIndex(function(row){return row.line===s.editLine;});
        while(index>=offset&&offset<filtered.length)paintMore();
        requestAnimationFrame(function(){if(list.isConnected)list.scrollTop=previousTop;});
    }
    search.addEventListener('input',function(){s.query=search.value;s.scrollTop=0;s.rendered=0;paintList();});
    list.addEventListener('scroll',function(){if(list.isConnected)s.scrollTop=list.scrollTop;if(offset<filtered.length&&list.scrollTop+list.clientHeight>=list.scrollHeight-160)paintMore();});
    c.push(E('div',{class:'dcm-list'},[E('div',{class:'dcm-actions'},[search,count]),list]));
    paintList();
    return c;
}
return baseclass.extend({render:render,dirty:model.dirty});
