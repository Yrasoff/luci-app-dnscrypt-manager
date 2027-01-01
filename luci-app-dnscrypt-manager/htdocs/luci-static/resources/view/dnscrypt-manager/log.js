'use strict';
'require view';
'require dnscrypt-manager.core as core';

return view.extend({
    load:function(){return core.logs().then(core.checkResponse).catch(function(e){return {failure:String(e.message || e)};});},
    render:function(initial){
        var root=E('div'), text=core.textArea(_('DNSCrypt system log'),true);
        var note=E('p',{class:'dcm-note'});
        function paint(s){note.textContent=s.omitted?_('Older matching lines omitted:')+' '+s.omitted:'';text.value=s.failure || s.log || _('No DNSCrypt entries in the system log.');text.scrollTop=text.scrollHeight;}
        function refresh(){return core.logs().then(core.checkResponse).then(paint).catch(core.notifyError);}
        root.appendChild(core.style());root.appendChild(core.heading(_('DNSCrypt system log')));
        root.appendChild(E('p',{class:'dcm-note'},[_('Up to 1600 DNSCrypt lines (96 KiB) from the router log buffer. Private domains or server names may appear. Background statistics are collected separately.')]));
        root.appendChild(E('div',{class:'dcm-actions'},[
            core.button(_('Refresh'),refresh),
            core.button(_('Go to beginning'),function(){text.scrollTop=0;}),
            core.button(_('Go to end'),function(){text.scrollTop=text.scrollHeight;})
        ]));
        root.appendChild(note);root.appendChild(text);paint(initial);return root;
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
