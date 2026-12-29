'use strict';
'require view';
'require rpc';
'require dom';
'require dnscrypt-manager.core as core';

var check=rpc.declare({object:'dnscrypt-manager-update',method:'check',params:['channel'],reject:true});
var install=rpc.declare({object:'dnscrypt-manager-update',method:'install',params:['channel','version','digest'],reject:true});
function response(r){
    var errors={
        download:_('Cannot download the update. Check internet access and GitHub availability.'),
        index:_('Invalid update metadata.'),changed:_('Release changed. Check again.'),
        checksum:_('SHA-256 mismatch. Installation stopped.'),install:_('APK installation could not be verified. Check the installed version.'),
        busy:_('Another service action is in progress. Try again later.'),
        recovery_pending:_('An unfinished apply requires recovery before further changes.')
    };
    if(!r||r.error)throw new Error(r&&errors[r.error]||_('Request failed.'));
    return r;
}
return view.extend({
    load:function(){return core.status().then(core.checkResponse);},
    render:function(info){
        var channel=E('select',{class:'cbi-input-select','aria-label':_('Update channel')},[
            E('option',{value:'stable'},[_('Stable')]),E('option',{value:'beta'},[_('Beta')])]);
        var output=E('div',{'aria-live':'polite'}),busy=false,offer=null;
        function message(msg,cls){dom.content(output,[E('p',{class:cls||'dcm-note'},[msg])]);}
        function lock(v){busy=v;channel.disabled=v;search.disabled=v;apply.disabled=v||!offer||!core.writeable();}
        function failure(e){offer=null;message(String(e.message||e),'dcm-bad');lock(false);}
        var search=core.button(_('Check for updates'),function(){
            offer=null;lock(true);message(_('Checking GitHub…'));
            check(channel.value).then(response).then(function(r){
                if(r.status==='new')offer={channel:channel.value,version:r.version,digest:r.digest};
                message(r.status==='empty'?_('No beta release has been published.'):
                    (r.status==='new'?_('Available update'):r.status==='same'?_('Already installed'):_('Older version, downgrade disabled'))+' · '+r.version);
                lock(false);
            }).catch(failure);
        });
        var apply=core.button(_('Install update'),function(){
            var item=offer;if(!item||busy)return;
            core.confirmAction(_('Install update')+' · '+item.version,
                _('The unsigned APK will be verified with SHA-256. LuCI may briefly disconnect. Save any open drafts first.'),function(){
                if(busy||offer!==item)return;
                lock(true);message(_('Downloading and checking the APK…'));
                install(item.channel,item.version,item.digest).then(response).then(function(r){
                    if(r.status!=='installed')throw new Error(_('Request failed.'));
                    message(_('Installed. Reloading LuCI…'),'dcm-good');
                    setTimeout(function(){window.location.reload();},8000);
                }).catch(failure);
            });
        },'cbi-button-action');
        channel.addEventListener('change',function(){offer=null;dom.content(output,[]);lock(false);});
        lock(false);
        return E('div',{},[core.style(),core.heading(_('Updates'),info.app_version),
            E('div',{class:'dcm-actions'},[E('strong',{},[_('Update channel')]),channel,search,apply]),output,
            E('p',{class:'dcm-note'},[_('Only DNSCrypt Manager is updated. Beta releases are for testing.')])]);
    },handleSaveApply:null,handleSave:null,handleReset:null
});
