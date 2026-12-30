'use strict';
'require baseclass';
'require dnscrypt-manager.structured as structured';

var definitions=[
    {id:'blocked_names',path:['blocked_names'],key:'blocked_names_file',label:_('Blocked domains'),shape:'name',example:'ads.*'},
    {id:'allowed_names',path:['allowed_names'],key:'allowed_names_file',label:_('Allowed domains'),shape:'name',example:'=example.org'},
    {id:'blocked_ips',path:['blocked_ips'],key:'blocked_ips_file',label:_('Blocked IP addresses'),shape:'ip',example:'192.0.2.*'},
    {id:'allowed_ips',path:['allowed_ips'],key:'allowed_ips_file',label:_('Allowed IP addresses'),shape:'ip',example:'192.0.2.10'},
    {id:'forwarding_rules',path:[],key:'forwarding_rules',label:_('Forwarding rules'),shape:'forward',example:'home.arpa',target:'192.168.1.1'},
    {id:'cloaking_rules',path:[],key:'cloaking_rules',label:_('Cloaking rules'),shape:'cloak',example:'nas.home.arpa',target:'192.168.1.10'}
];
function definition(id){var d=definitions.find(function(x){return x.id===id;});if(!d)throw new Error('Unsupported rule type');return d;}
function filePath(config,id){var d=definition(id);return structured.readValue(config,d.path,d.key,'string')||'';}
function setPath(config,id,value){var d=definition(id);return structured.setValue(config,d.path,d.key,'string',value);}
function isIPv4(s){var a=s.split('.');return a.length===4&&a.every(function(x){return /^(0|[1-9][0-9]{0,2})$/.test(x)&&Number(x)<=255;});}
function isIPv6(s){
    if(!/^[a-fA-F0-9:.]+$/.test(s)||s.indexOf(':')<0)return false;
    try{return new URL('http://['+s+']/').hostname[0]==='[';}catch(e){return false;}
}
function isIP(s){return isIPv4(s)||isIPv6(s);}
function port(s){return s===undefined||(/^\d{1,5}$/.test(s)&&Number(s)>0&&Number(s)<=65535);}
function endpoint(s){
    if(s==='$DHCP'||s==='$BOOTSTRAP'||isIP(s))return true;
    var m=s.match(/^\[([a-fA-F0-9:.]+)\](?::(\d+))?$/);
    if(m)return isIPv6(m[1])&&port(m[2]);
    m=s.match(/^([0-9.]+):(\d+)$/);return !!m&&isIPv4(m[1])&&port(m[2]);
}
function ipPattern(s){
    if(isIP(s))return true;
    if(!/^[0-9a-fA-F:.]+\*$/.test(s))return false;
    var p=s.slice(0,-1);
    // DNSCrypt IP rules match literal prefixes, not CIDR networks.
    if(p.indexOf(':')>=0)return /^[0-9a-fA-F:]+$/.test(p)&&p.indexOf(':')>=0;
    var a=p.replace(/\.$/,'').split('.');
    return a.length>0&&a.length<=4&&a.every(function(x){return /^\d{1,3}$/.test(x)&&Number(x)<=255;});
}
function pattern(s){return !!s&&s.length<=253&&!/[\s#@\x00-\x1f\x7f]/.test(s);}
function host(s){return s.length<=253&&/^(?:[a-zA-Z0-9_](?:[a-zA-Z0-9_-]{0,62})(?:\.|$))+\.?$/.test(s);}
function valid(id,p,t){
    var d=definition(id);p=p.trim();t=t.trim();
    if(d.shape==='ip')return ipPattern(p)&&!t;
    if(!pattern(p))return false;
    if(d.shape==='name')return !t||(/^[^\s#@\x00-\x1f\x7f]+$/.test(t)&&t.length<=128);
    if(d.shape==='forward')return host(p.replace(/^\*\./,''))&&t.split(',').every(function(x){return endpoint(x.trim());});
    return isIP(t)||host(t);
}
function format(id,p,t){
    p=p.trim();t=t.trim();if(!valid(id,p,t))throw new Error('Invalid rule');
    return p+(t?(definition(id).shape==='name'?' @':' ')+t:'');
}
// Keep positions in the original text; visual edits preserve all unrelated
// bytes including comments, CRLF, BOM, ordering and repeated name mappings.
function rows(id,text){
    var d=definition(id),out=[],re=/[^\r\n]*(?:\r\n|\n|\r|$)/g,m,number=0;
    while((m=re.exec(text))&&m[0]){
        number++;
        var line=m[0], eol=(line.match(/(?:\r\n|\n|\r)$/)||[''])[0],body=line.slice(0,line.length-eol.length),bom=number===1&&body.charCodeAt(0)===0xfeff?'\ufeff':'';
        if(bom)body=body.slice(1);
        var trimmed=body.trim();
        if(!trimmed||trimmed[0]==='#')continue;
        var comment=body.match(/[ \t]+#.*$/),code=comment?body.slice(0,comment.index):body;
        var rest=code.trim(),p=rest,t='';
        if(d.shape==='name'){
            var n=rest.split('@');p=n[0].trim();t=n.length>1?n.slice(1).join('@').trim():'';
        }else if(d.shape==='forward'||d.shape==='cloak'){
            var pair=rest.match(/^(\S+)\s+(.+)$/);if(pair){p=pair[1];t=pair[2];}
        }
        var good=valid(id,p,t)&&!(d.shape==='name'&&rest.includes('@')&&!t);
        out.push({line:number,start:m.index,end:m.index+line.length,eol:eol,bom:bom,leading:(body.match(/^\s*/)||[''])[0],
            suffix:comment?comment[0]:(code.match(/[ \t]*$/)||[''])[0],raw:body,pattern:p,target:t,valid:good});
    }
    return out;
}
function replace(id,text,row,p,t){
    return text.slice(0,row.start)+row.bom+row.leading+format(id,p,t)+row.suffix+row.eol+text.slice(row.end);
}
function remove(text,row){return text.slice(0,row.start)+row.bom+text.slice(row.end);}
function add(id,text,p,t){
    var nl=(text.match(/\r\n|\n|\r/)||['\n'])[0];
    return text+((text&&text!=='\ufeff'&&!/[\r\n]$/.test(text))?nl:'')+format(id,p,t)+nl;
}
function dirty(state){return !!(state&&state.entry&&state.entry.text!==state.entry.original);}
return baseclass.extend({definitions:definitions,definition:definition,filePath:filePath,setPath:setPath,valid:valid,format:format,rows:rows,replace:replace,remove:remove,add:add,dirty:dirty});
