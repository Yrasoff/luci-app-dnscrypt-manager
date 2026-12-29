'use strict';
'require baseclass';
'require rpc';
'require ui';

var status = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'status' });
var configuration = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'configuration' });
var catalog = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'catalog' });
var metrics = rpc.declare({object:'dnscrypt-manager',reject:true,method:'metrics',params:['auth']});
var diagnose = rpc.declare({object:'dnscrypt-manager',reject:true,method:'diagnose',params:['domain']});
var logs = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'logs' });
var check = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'check' });
var control = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'control', params: ['action'] });
var edit = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'edit', params:['mode','expected','content'] });
var job = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'job' });
var backups = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'backups' });
var restore = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'restore', params:['mode','expected','name'] });
var deleteBackup = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'delete_backup', params:['name'] });
var recover = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'recover' });


function errorText(code) {
    return ({
        dependency_missing: _('DNSCrypt Proxy or its configuration is missing.'),
        monitoring_tools: _('The local monitoring transport requires nc, timeout and jsonfilter.'),
        monitoring_unavailable: _('Local monitoring endpoint unavailable. Check that the draft was applied and the service is running.'),
        monitoring_auth: _('Local monitoring authentication failed. Reload the active configuration or restart after saving.'),
        monitoring_response: _('Local monitoring returned an invalid or oversized response.'),
        invalid_domain: _('Enter a valid DNS hostname.'),
        timeout_missing: _('The timeout command is unavailable. No action was performed.'),
        invalid_request: _('Invalid request.'),
        invalid_action: _('Invalid service action.'),
        busy: _('Another service action is in progress. Try again later.'),
        logread_missing: _('System log command is unavailable.'),
        tools_missing: _('Required timeout, setsid or flock command is missing.'),
        recovery_pending: _('An unfinished apply requires recovery before further changes.'),
        conflict: _('Configuration was changed outside this editor. Reload it first.'),
        storage: _('Could not write files on the router.'),
        size: _('Configuration is empty or exceeds the supported size of 64 KiB.'),
        invalid_backup: _('Backup does not exist or is invalid.')
    })[code] || _('Request failed.');
}
function checkResponse(res) {
    if (!res || typeof res !== 'object') throw new Error(_('Empty response from the router.'));
    if (res.error) throw new Error(errorText(res.error));
    return res;
}
function notifyError(e) {
    ui.addNotification(null, E('p', {}, [String(e && e.message || e)]), 'danger');
}
function writeable() {
    return L.hasViewPermission();
}
function style() {
    return E('style', {}, [
        '.dcm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin:12px 0}' +
        '.dcm-tile{padding:14px;border:1px solid currentColor;border-color:rgba(127,127,127,.3);border-radius:8px;min-width:0}' +
        '.dcm-label{font-size:.92em;opacity:.72;margin-bottom:7px}.dcm-value{font-size:1.32em;font-weight:600;overflow-wrap:anywhere}' +
        '.dcm-good{color:#24956c}.dcm-warn{color:#c18024}.dcm-bad{color:#c84a4a}' +
        '.dcm-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}' +
        
        '.dcm-text{font-family:monospace;width:100%;box-sizing:border-box;min-height:clamp(360px,60vh,850px)!important;max-height:none!important;resize:vertical!important;white-space:pre;overflow:auto}' +
        '.dcm-setting-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));align-items:stretch;gap:10px 20px;margin:12px 0}' +
        '.dcm-field{display:flex;flex-direction:column;align-self:stretch;gap:7px;min-width:0}.dcm-field>strong{flex:1 0 auto;overflow-wrap:anywhere}.dcm-field input,.dcm-field select{width:100%;box-sizing:border-box}' +
        '.dcm-pairs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:12px;margin:12px 0}.dcm-list{margin:8px 0}.dcm-scroll{max-height:clamp(240px,55vh,760px);overflow:auto;scrollbar-gutter:stable;padding-right:6px}.dcm-list>.dcm-actions>input{flex:1;min-width:0;box-sizing:border-box}.dcm-list-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 0;border-bottom:1px solid rgba(127,127,127,.23);min-width:0}.dcm-entry-name{min-width:0;flex:1;overflow-wrap:anywhere;white-space:normal}.dcm-entry-actions>input{flex:1 1 180px;min-width:0}.dcm-row-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.dcm-tile+.dcm-tile{margin-top:8px}.dcm-pairs>.dcm-tile{margin-top:0}' +
        '.dcm-status{padding:10px;border:1px solid rgba(127,127,127,.3);border-radius:8px;margin:12px 0}' +
        '.dcm-note{overflow-wrap:anywhere;opacity:.85}.dcm-path{font-family:monospace;overflow-wrap:anywhere}' +
        '.dcm-result{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto}'
    ]);
}
function heading(title, version) {
    return E('div', {}, [E('h2', {}, [title]), E('p', {class:'dcm-note'}, ['DNSCrypt Manager' + (version ? ' · ' + version : '')])]);
}
function tile(label, value, cls) {
    return E('div', {class:'dcm-tile'}, [E('div',{class:'dcm-label'},[label]), E('div',{class:'dcm-value ' + (cls || '')},[value])]);
}
function button(label, fn, cls) {
    return E('button', {class:'btn cbi-button ' + (cls || ''), type:'button', click:fn}, [label]);
}
function showResult(title, result) {
    var ok = Number.isInteger(result.code) && result.code === 0;
    ui.showModal(title, [
        E('p', {class:ok ? 'dcm-good' : 'dcm-bad'}, [ok ? _('Command completed successfully.') : _('Command failed. Exit code: ') + String(result.code == null ? '—' : result.code)]),
        E('pre', {class:'dcm-result'}, [result.output || _('No command output.')]),
        E('div', {class:'right'}, [button(_('Close'), function(){ui.hideModal();})])
    ]);
}
function confirmAction(title, msg, run) {
    ui.showModal(title, [
        E('p', {}, [msg]),
        E('div',{class:'right dcm-actions'},[
            button(_('Cancel'),function(){ui.hideModal();}),
            button(_('Confirm'),function(){ui.hideModal();run();},'cbi-button-negative')
        ])
    ]);
}
function textArea(label, readonly) {
    var a=E('textarea',{class:'dcm-text',rows:28,wrap:'off',spellcheck:'false','aria-label':label,
        style:'min-height:clamp(360px,60vh,850px)!important;max-height:none!important;resize:vertical!important;width:100%!important;box-sizing:border-box;'});
    a.readOnly=!!readonly;return a;
}
return baseclass.extend({status:status, configuration:configuration, catalog:catalog, metrics:metrics, diagnose:diagnose, logs:logs, check:check, control:control,
    edit:edit,job:job,backups:backups,restore:restore,deleteBackup:deleteBackup,recover:recover,textArea:textArea,
    checkResponse:checkResponse, notifyError:notifyError, writeable:writeable, style:style, heading:heading,
    tile:tile, button:button, showResult:showResult, confirmAction:confirmAction});
