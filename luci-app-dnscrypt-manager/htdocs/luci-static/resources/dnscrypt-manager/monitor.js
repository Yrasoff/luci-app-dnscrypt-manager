'use strict';
'require baseclass';
'require dnscrypt-manager.structured as structured';

// A dedicated authenticated loopback listener for LuCI. Never enable the native
// API on LAN/WAN or send credentials to a configurable URL.
var path=['monitoring_ui'], address='127.0.0.1:9085', username='dnscrypt-manager';
function settings(text){
    function read(k,t){return structured.readValue(text,path,k,t);}
    var enabled=read('enabled','bool'),listen=read('listen_address','string'),
        user=read('username','string'),pass=read('password','string'),
        cert=read('tls_certificate','string'),key=read('tls_key','string'),
        privacy=read('privacy_level','int'),queryLog=read('enable_query_log','bool'),
        prometheus=read('prometheus_enabled','bool');
    return {enabled:enabled==='true',compatible:listen===address&&user===username&&/^[a-f0-9]{32}$/.test(pass||'')&&!cert&&!key&&privacy==='2'&&queryLog==='false'&&prometheus!=='true',
        password:pass,listen:listen};
}
function prepare(text,password){
    var s=settings(text);
    if(s.enabled&&!s.compatible)throw new Error('Already enabled with different settings');
    if(!/^[a-f0-9]{32}$/.test(password))throw new Error('Invalid generated password');
    var fields=[
        ['enabled','bool','true'],['listen_address','string',address],
        ['username','string',username],['password','string',password],
        ['tls_certificate','string',''],['tls_key','string',''],
        ['enable_query_log','bool','false'],['privacy_level','int','2'],
        ['prometheus_enabled','bool','false']
    ];
    fields.forEach(function(f){text=structured.setValue(text,path,f[0],f[1],f[2]);});
    return text;
}
function disable(text){
    if(!settings(text).compatible)throw new Error('Not managed by LuCI');
    return structured.setValue(text,path,'enabled','bool','false');
}
function generate(){
    var data=new Uint8Array(16);
    crypto.getRandomValues(data);
    return Array.from(data,function(b){return b.toString(16).padStart(2,'0');}).join('');
}
function token(s){
    if(!s.enabled||!s.compatible)throw new Error('Monitoring unavailable');
    return btoa(username+':'+s.password);
}
return baseclass.extend({address:address,settings:settings,prepare:prepare,disable:disable,generate:generate,token:token});
