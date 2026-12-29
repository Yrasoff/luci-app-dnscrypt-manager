'use strict';
'require view';
'require dnscrypt-manager.core as core';

return view.extend({
    load:function(){return core.logs().then(core.checkResponse).catch(function(e){return {failure:String(e.message || e)};});},
    render:function(initial){
        var root=E('div'), text=E('textarea',{class:'dcm-text',readonly:'readonly',wrap:'off',spellcheck:'false','aria-label':_('DNSCrypt system log')});
        function paint(s){text.value=s.failure || s.log || _('No DNSCrypt entries in the system log.');text.scrollTop=text.scrollHeight;}
        function refresh(){return core.logs().then(core.checkResponse).then(paint).catch(core.notifyError);}
        root.appendChild(core.style());root.appendChild(core.heading(_('DNSCrypt system log')));
        root.appendChild(E('p',{class:'dcm-note'},[_('Latest 150 matching lines (up to 32 KiB). Logs may contain private domains or server names.')]));
        root.appendChild(E('div',{class:'dcm-actions'},[
            core.button(_('Refresh'),refresh),
            core.button(_('Go to beginning'),function(){text.scrollTop=0;}),
            core.button(_('Go to end'),function(){text.scrollTop=text.scrollHeight;})
        ]));
        root.appendChild(text);paint(initial);return root;
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
