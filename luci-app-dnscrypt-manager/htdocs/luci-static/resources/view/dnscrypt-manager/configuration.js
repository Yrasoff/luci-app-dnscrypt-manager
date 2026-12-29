'use strict';
'require view';
'require dom';
'require dnscrypt-manager.core as core';

return view.extend({
    load: function(){return core.configuration().then(core.checkResponse).catch(function(e){return {failure:String(e.message || e)};});},
    render: function(initial){
        var root=E('div'), panel=E('div'), data=initial, selected='current';
        function paint(){
            var c=[];
            if(data.failure){c.push(E('div',{class:'alert-message warning'},[data.failure]));}
            else {
                var current=core.button(_('Active configuration'),function(){selected='current';paint();},selected==='current'?'cbi-button-action':'');
                var incoming=core.button(_('New package configuration'),function(){selected='incoming';paint();},selected==='incoming'?'cbi-button-action':'');
                incoming.disabled=data.incoming_state==='missing';
                c.push(E('div',{class:'dcm-actions'},[current,incoming]));
                c.push(E('p',{class:'dcm-path'},[(data.config_path || '')+(selected==='incoming'?'.apk-new':'')]));
                var state=data[selected+'_state'];
                if(state==='ok'){
                    var text=E('textarea',{class:'dcm-text',readonly:'readonly',wrap:'off',spellcheck:'false','aria-label':_('TOML configuration')});
                    text.value=data[selected] || '';
                    c.push(text);
                } else {
                    c.push(E('div',{class:'alert-message warning'},[state==='too_large'?_('Configuration exceeds the 64 KiB preview limit.'):_('Configuration cannot be read or does not exist.')]));
                }
            }
            dom.content(panel,c);
        }
        function reload(){return core.configuration().then(core.checkResponse).then(function(d){data=d;if(data.incoming_state==='missing')selected='current';paint();}).catch(core.notifyError);}
        root.appendChild(core.style());root.appendChild(core.heading(_('Configuration')));
        root.appendChild(E('p',{class:'dcm-note'},[_('Read-only preview. Configuration may contain credentials, tokens or private server addresses. Do not share it publicly.')]));
        root.appendChild(panel);
        var check=core.button(_('Check configuration'),function(){check.disabled=true;return core.check().then(core.checkResponse).then(function(r){core.showResult(_('Check configuration'),r);}).catch(core.notifyError).finally(function(){check.disabled=!core.writeable();});});
        check.disabled=!core.writeable();
        root.appendChild(E('div',{class:'dcm-actions'},[core.button(_('Refresh'),reload),check]));
        paint();return root;
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
