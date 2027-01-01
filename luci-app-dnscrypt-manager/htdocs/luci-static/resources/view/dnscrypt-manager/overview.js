'use strict';
'require view';
'require dom';
'require poll';
'require dnscrypt-manager.core as core';

return view.extend({
    load: function() { return core.status().then(core.checkResponse).catch(function(e){return {failure:String(e.message || e)};}); },
    render: function(initial) {
        var root = E('div'), content = E('div'), actions = E('div', {class:'dcm-actions'}), last = initial, busy = false, loading = false;
        var writable = core.writeable();
        var refresh = function() {
            if (loading) return Promise.resolve();
            loading = true;
            return core.status().then(core.checkResponse).then(function(s){last=s;paint();})
                .catch(function(e){last={failure:String(e.message || e)};paint();})
                .finally(function(){loading=false;});
        };
        function invoke(action, label) {
            if (busy) return;
            busy=true;paint();
            var p=action === 'check' ? core.check() : core.control(action);
            return p.then(core.checkResponse).then(function(r){core.showResult(label,r);})
                .catch(core.notifyError).finally(function(){busy=false;return refresh().then(paint);});
        }
        function serviceButton(action,label,disabled,warning) {
            var b=core.button(label,function(){
                if (busy) return;
                if (warning) core.confirmAction(label,warning,function(){invoke(action,label);});
                else invoke(action,label);
            },action === 'stop' || action === 'restart' ? 'cbi-button-negative' : '');
            b.disabled=disabled || busy || !writable;
            return b;
        }
        function paint() {
            var s=last, c=[], a=[];
            if (s.failure) {
                c.push(E('div',{class:'alert-message warning'},[_('Unable to read DNSCrypt status: ')+s.failure]));
            } else {
                c.push(E('div',{class:'dcm-grid'},[
                    core.tile(_('Service'),!s.service_present || !s.installed ? _('Not installed') : s.running ? _('Running') : _('Stopped'),s.running?'dcm-good':'dcm-warn'),
                    core.tile(_('DNSCrypt version'),s.version || '—'),
                    core.tile(_('Autostart'),s.enabled ? _('Enabled') : _('Disabled'),s.enabled?'dcm-good':'dcm-warn'),
                    core.tile(_('Monitoring section'),s.monitoring_section ? _('Present in TOML') : _('Not configured'),s.monitoring_section?'':'dcm-warn')
                ]));
                c.push(E('p',{},[_('Configuration file: '),E('span',{class:'dcm-path'},[s.config_path || '—'])]));
                if(!s.config_present) c.push(E('div',{class:'alert-message warning'},[_('Configuration file is missing.')]));
                if(s.apk_new) c.push(E('div',{class:'alert-message warning'},[_('A new configuration (.apk-new) was detected. Review it in Configuration. It has not been applied.')]));
                c.push(E('p',{class:'dcm-note'},[_('Monitoring section presence does not mean monitoring is running. Edit the configuration in the Configuration section.')]));
                var absent=!s.installed || !s.service_present;
                var warn=_('This may temporarily interrupt DNS resolution for the router and connected clients. Continue?');
                a.push(serviceButton('start',_('Start'),absent || s.running));
                a.push(serviceButton('stop',_('Stop'),absent || !s.running,warn));
                a.push(serviceButton('restart',_('Restart'),absent || !s.running,warn));
                a.push(serviceButton(s.enabled?'disable':'enable',s.enabled?_('Disable autostart'):_('Enable autostart'),absent));
                a.push(serviceButton('check',_('Check configuration'),!s.config_present || !s.installed));
            }
            a.push(core.button(_('Refresh'),refresh));
            dom.content(content,c);dom.content(actions,a);
        }
        root.appendChild(core.style());
        root.appendChild(core.heading('DNSCrypt Manager',initial.app_version || '0.8.0-beta.1'));
        root.appendChild(content);
        root.appendChild(E('h3',{},[_('Service management')]));
        root.appendChild(actions);
        if(!writable)root.appendChild(E('p',{class:'dcm-note'},[_('Your session has read-only access.')]));
        paint();
        poll.add(refresh,10);
        return root;
    },
    handleSaveApply:null,handleSave:null,handleReset:null
});
