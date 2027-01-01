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
var analysis = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'analysis' });
var historyStats = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'history' });
var resetHistory = rpc.declare({object: "dnscrypt-manager", reject:true, method:"reset_history", params:["confirm"]});
var check = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'check' });
var control = rpc.declare({ object: 'dnscrypt-manager', reject: true, method: 'control', params: ['action'] });
var edit = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'edit', params:['mode','expected','content'] });
var job = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'job' });
var backups = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'backups' });
var restore = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'restore', params:['mode','expected','name'] });
var deleteBackup = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'delete_backup', params:['name'] });
var ruleFile=rpc.declare({object:'dnscrypt-manager',reject:true,method:'rule_file',params:['kind','path','expected']});
var ruleStage=rpc.declare({object:'dnscrypt-manager',reject:true,method:'rule_stage',params:['kind','path','expected','base_hash','content']});
var recover = rpc.declare({ object:'dnscrypt-manager', reject:true, method:'recover' });


var helpText = {
    lb_strategy: _('p2 and p5 randomly select one of the fastest two or five resolvers. wp2 uses weighted selection. first prefers the fastest, ph uses the faster half and random uses the entire pool.'),
    lb_estimator: _('Periodically sample other resolvers to update latency estimates. Leave enabled for changing network conditions.'),
    "ipv4_servers": _("Allow upstream DNS servers with IPv4 addresses. This does not control whether clients receive IPv4 answers."),
    "ipv6_servers": _("Allow upstream DNS servers with IPv6 addresses. Enable only if the router has working IPv6 connectivity."),
    "dnscrypt_servers": _("Allow resolvers using the DNSCrypt protocol, including compatible anonymized routes."),
    "doh_servers": _("Allow DNS over HTTPS resolvers. DNS requests are encrypted inside HTTPS."),
    "odoh_servers": _("Allow Oblivious DNS over HTTPS resolvers. ODoH uses a relay to separate the client address from the DNS request."),
    "require_dnssec": _("Automatic selection requires servers advertising DNSSEC validation. Explicit server_names bypass this filter."),
    "require_nolog": _("Automatic selection requires servers declaring that they do not log queries. This is a declared property, not proof. Explicit server_names bypass this filter."),
    "require_nofilter": _("Automatic selection requires servers declaring no DNS filtering. Explicit server_names bypass this filter."),
    "force_tcp": _("Force upstream DNSCrypt traffic over TCP instead of UDP. Useful when UDP is unreliable; may increase latency."),
    "http3": _("Enable HTTP/3 for compatible DoH servers using QUIC over UDP. HTTP/2 remains available when HTTP/3 cannot be used."),
    "http3_probe": _("Try HTTP/3 even before a server advertises support for it. Requires HTTP/3 enabled and can add connection delay."),
    "max_clients": _("Limit simultaneous connections handled by DNSCrypt Proxy. Higher limits can increase memory and resource usage."),
    "timeout": _("Maximum time for a DNS query in milliseconds. Too low may cause failures on slower resolvers or relay routes."),
    "keepalive": _("How long idle HTTP connections can be reused, in seconds. Longer reuse avoids repeated connection setup."),
    "netprobe_timeout": _("How long to wait for network connectivity at startup, in seconds. 0 disables the probe; -1 waits indefinitely."),
    "ignore_system_dns": _("Do not use the system DNS resolver for bootstrap lookups. DNSCrypt can use configured bootstrap resolvers when needed."),
    "block_ipv6": _("Block AAAA queries by returning an empty answer. Does not disable IPv6 transport to the upstream resolver."),
    "block_unqualified": _("Prevent A and AAAA queries for single-label names such as printer from being sent upstream."),
    "block_undelegated": _("Block queries for undelegated or special-use DNS zones to avoid leaking local names upstream."),
    "log_level": _("Minimum severity of application log messages: 0 is most verbose, 2 is notice, and 6 shows only fatal errors."),
    "cache": _("Reuse cached DNS answers until their effective TTL expires, reducing upstream traffic and response time."),
    "cache_size": _("Maximum number of cached DNS entries. A larger cache may improve hit rate but uses more memory."),
    "cache_min_ttl": _("Minimum cache lifetime for positive answers, in seconds. Increasing it can retain outdated addresses."),
    "cache_max_ttl": _("Maximum cache lifetime for positive answers, in seconds. Lower values force more frequent upstream queries."),
    "cache_neg_min_ttl": _("Minimum cache lifetime for negative answers such as NXDOMAIN, in seconds."),
    "cache_neg_max_ttl": _("Maximum cache lifetime for negative answers, in seconds. Long values may delay visibility of newly published domains."),
    "server_names": _("Explicit list of permitted resolver names. Empty means automatic selection. Explicit names bypass require_* filters but not enabled protocols, address families or exclusions."),
    "disabled_server_names": _("Exclude these named resolvers from selection, even if they are also explicitly selected."),
    "sources.name": _("Unique identifier of a resolver or relay catalog in the TOML sources section."),
    "sources.urls": _("Alternative download URLs for the signed catalog. DNSCrypt uses the cache when suitable; empty URLs require a local signed cache."),
    "sources.url": _("Legacy single download URL for this catalog. Prefer the urls list for alternative addresses."),
    "sources.cache_file": _("Local file holding the downloaded signed catalog. Relative paths are resolved in the configuration directory."),
    "sources.minisign_key": _("Trusted Minisign public key used to verify the catalog signature. Use the key published by the source maintainer."),
    "sources.refresh_delay": _("Interval between catalog refreshes, in hours. The editor accepts 24 to 168 hours."),
    "sources.prefix": _("Optional prefix added to resolver or relay names from this source, useful to avoid name collisions."),
    "sources.format": _("Format of the source catalog. Use the value supported by DNSCrypt and documented by the source maintainer."),
    "static.name": _("Unique name for a manually defined DNS server or relay. Use this name in server lists or routes as appropriate."),
    "static.stamp": _("A DNS stamp (sdns://) encodes the protocol and connection details, including verification data where applicable. Use trusted stamps."),
    "anonymized_dns.skip_incompatible": _("Exclude resolvers incompatible with anonymization instead of using them directly. This may reduce the available resolver pool."),
    "anonymized_dns.direct_cert_fallback": _("Allow direct retrieval of DNSCrypt certificates when retrieval through a relay fails. This may reveal the router address to the resolver."),
    "anonymized_dns.routes.server_name": _("Resolver name for this anonymized route. A single * defines the default route for otherwise unmatched resolvers."),
    "anonymized_dns.routes.via": _("Alternative relay names or stamps for this route, not a chain of successive hops. A single * allows automatic relay selection."),
    "blocked_query_response": _("Reply returned for blocked domains or IPs: refused, hinfo, or custom IPv4/IPv6 addresses."),
    "reject_ttl": _("TTL in seconds for synthetic blocked responses. Longer values can delay the effect of changes to blocking rules."),
    "blocked_names.blocked_names_file": _("Path to domain-name blocking patterns. Matching queries are blocked locally."),
    "blocked_ips.blocked_ips_file": _("Path to IP-address blocking patterns. Matching addresses in DNS replies trigger blocking."),
    "allowed_names.allowed_names_file": _("Path to allowed domain patterns. Matching names bypass local name and IP filters."),
    "allowed_ips.allowed_ips_file": _("Path to allowed IP patterns. Matching addresses bypass local IP blocking."),
    "filter.log_file": _("Optional log file for matches in this rule list. Its contents can reveal queried domains or addresses."),
    "filter.log_format": _("Format of the rule-match log: tab-separated values (TSV) or labeled tab-separated values (LTSV)."),
    "forwarding_rules": _("Path to domain-specific forwarding rules. Matching requests use the specified DNS server, which may be unencrypted."),
    "cloaking_rules": _("Path to rules that provide predefined DNS answers for selected names instead of normal resolution."),
    "cloak_ttl": _("TTL in seconds for answers generated by cloaking rules."),
    "cloak_ptr": _("Generate reverse PTR answers for compatible cloaked names."),
    "captive_portals.map_file": _("Optional mapping for captive-portal connectivity-check domains, used to reach network login pages."),
    "dnscrypt_ephemeral_keys": _("Use a new DNSCrypt key pair for each query instead of a persistent client key pair. Increases CPU usage."),
    "tls_disable_session_tickets": _("Disable TLS session tickets for DoH to reduce session linkage. New handshakes may increase latency."),
    "edns_client_subnet": _("Attach configured client subnet information to outgoing DNS queries. Can assist geographic answers but reveals network information."),
    "use_syslog": _("Send application log messages to the system logger. On OpenWrt these are normally visible through logread."),
    "log_file": _("Optional main application log file. DNSCrypt does not automatically rotate this file; persistent logs can fill flash."),
    "log_file_latest": _("Truncate the application log at startup, retaining only the most recent launch."),
    "log_files_max_size": _("Maximum size of rotated query and rule log files in megabytes. 0 means no size limit."),
    "log_files_max_age": _("Retention period for rotated log files in days."),
    "log_files_max_backups": _("Maximum number of rotated log backups. 0 keeps all backups."),
    "query_log.file": _("Optional detailed DNS query log. It may contain private domains and client addresses; omit the path to disable."),
    "query_log.format": _("Format of the query log: TSV or labeled LTSV."),
    "query_log.ignored_qtypes": _("DNS query types excluded from the query log, for example AAAA. Does not block these queries."),
    "nx_log.file": _("Optional log for nonexistent domains (NXDOMAIN). May contain private queried names."),
    "nx_log.format": _("Format of the nonexistent domain log: TSV or labeled LTSV."),
    "monitoring_ui.profile": _("Prepare the local monitoring profile in the draft: loopback port 9085, authentication and aggregate-only privacy level 2. Activation requires safe apply.")
};

function helpKey(path, key) {
    if (path[0] === 'sources' || path[0] === 'static') return path[0]+'.'+key;
    if (/^(blocked_names|blocked_ips|allowed_names|allowed_ips)$/.test(path[0]) &&
        (key === 'log_file' || key === 'log_format')) return 'filter.'+key;
    return path.concat(key).join('.');
}
function hint(key,label,displayKey) {
    var msg=helpText[key];
    if (!msg) return E('span');
    return E('button',{class:'dcm-help',type:'button',title:msg,'aria-label':_('Help for: ')+label,
        click:function(e){
            e.preventDefault();e.stopPropagation();
            ui.showModal(_('About parameter')+' · '+label,[
                E('p',{class:'dcm-path'},[displayKey||key]),
                E('p',{},[msg]),
                E('div',{class:'right'},[button(_('Close'),function(){ui.hideModal();})])
            ]);
        }},['i']);
}
var fieldId=0;
function field(key,label,input,displayKey) {
    var id='dcm-field-'+(++fieldId);
    input.id=id;
    return E('div',{class:'dcm-field'},[
        E('div',{class:'dcm-field-head'},[E('label',{'for':id},[E('strong',{},[label])]),hint(key,label,displayKey)]),
        E('span',{class:'dcm-note dcm-path'},[displayKey||key]),input
    ]);
}
function hintedInput(input,key,label) {
    return E('div',{class:'dcm-entry-hint'},[input,hint(key,label)]);
}
function hintedHeading(title,key,label) {
    return E('div',{class:'dcm-hint-heading'},[E('h3',{},[title]),hint(key,label||title)]);
}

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
        history_unavailable: _("The collector is unavailable. Statistics were not reset."),
        storage: _('Could not write files on the router.'),
        size: _('Configuration is empty or exceeds the supported size of 64 KiB.'),
        rule_path: _('Only regular .txt, .list or .rules files inside the DNSCrypt configuration directory can be imported. Symbolic links are not supported.'),
        rule_size: _('The rule file exceeds the 64 KiB editor limit. It was not changed.'),
        rule_text: _('The rule file could not be read as plain text.'),
        rule_limit: _('The limit of 96 managed rule revisions has been reached. No revision was overwritten.'),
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
        '.dcm-stats-grid{align-items:stretch;margin-top:12px}.dcm-stats-grid>.dcm-tile{margin:0!important;display:flex;flex-direction:column;justify-content:space-between}' +
        '.dcm-tile{padding:14px;border:1px solid currentColor;border-color:rgba(127,127,127,.3);border-radius:8px;min-width:0}' +
        '.dcm-label{font-size:.92em;opacity:.72;margin-bottom:7px}.dcm-value{font-size:1.32em;font-weight:600;overflow-wrap:anywhere}' +
        '.dcm-good{color:#24956c}.dcm-warn{color:#c18024}.dcm-bad{color:#c84a4a}' +
        '.dcm-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0}' +
        
        '.dcm-text{font-family:monospace;width:100%;box-sizing:border-box;min-height:clamp(360px,60vh,850px)!important;max-height:none!important;resize:vertical!important;white-space:pre;overflow:auto}' +
        '.dcm-setting-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));align-items:stretch;gap:10px 20px;margin:12px 0}' +
        '.dcm-field{display:flex;flex-direction:column;align-self:stretch;gap:7px;min-width:0}.dcm-field-head{flex:1 0 auto;display:flex;align-items:flex-start;gap:6px;min-width:0}.dcm-field-head>label{flex:1;overflow-wrap:anywhere;min-width:0}.dcm-field input,.dcm-field select{width:100%;box-sizing:border-box}' +
        '.dcm-pairs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:12px;margin:12px 0}.dcm-list{margin:8px 0}.dcm-scroll{max-height:clamp(240px,55vh,760px);overflow:auto;scrollbar-gutter:stable;padding-right:6px}.dcm-list>.dcm-actions>input{flex:1;min-width:0;box-sizing:border-box}.dcm-list-row{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 0;border-bottom:1px solid rgba(127,127,127,.23);min-width:0}.dcm-entry-name{min-width:0;flex:1;overflow-wrap:anywhere;white-space:normal}.dcm-entry-actions>input{flex:1 1 180px;min-width:0}.dcm-row-actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.dcm-tile+.dcm-tile{margin-top:8px}.dcm-pairs>.dcm-tile{margin-top:0}' +
        '.dcm-help{display:inline-flex!important;align-items:center;justify-content:center;flex:0 0 18px;width:18px;height:18px;min-width:18px;min-height:18px;padding:0!important;margin:1px 0 0!important;box-sizing:border-box;border:1px solid currentColor!important;border-radius:50%!important;background:transparent!important;color:inherit!important;font:bold 12px/1 sans-serif!important;opacity:.8;cursor:help;vertical-align:middle}.dcm-help:hover,.dcm-help:focus-visible{opacity:1;outline:2px solid currentColor;outline-offset:2px}.dcm-hint-heading{display:flex;align-items:center;gap:8px}.dcm-hint-heading>h3{margin-right:0;min-width:0;overflow-wrap:anywhere}.dcm-entry-hint{display:flex;align-items:center;gap:6px;flex:1 1 180px;min-width:0}.dcm-entry-hint>input{flex:1;width:0;min-width:0;box-sizing:border-box}' +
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
return baseclass.extend({status:status, configuration:configuration, catalog:catalog, metrics:metrics, diagnose:diagnose, logs:logs, analysis:analysis, historyStats:historyStats, resetHistory:resetHistory, check:check, control:control,
    ruleFile:ruleFile,ruleStage:ruleStage,edit:edit,job:job,backups:backups,restore:restore,deleteBackup:deleteBackup,recover:recover,textArea:textArea,
    checkResponse:checkResponse, notifyError:notifyError, writeable:writeable, style:style, heading:heading,
    tile:tile, button:button, helpText:helpText, helpKey:helpKey, hint:hint, field:field, hintedInput:hintedInput, hintedHeading:hintedHeading, showResult:showResult, confirmAction:confirmAction});
