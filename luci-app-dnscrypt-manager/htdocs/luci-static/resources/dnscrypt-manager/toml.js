'use strict';
'require baseclass';

// Conservative, lossless editing of known single-line top-level scalars.
// Full TOML validation is always performed by the installed daemon.
function scan(text) {
    var lines = text.match(/[^\n]*\n|[^\n]+$/g) || [];
    var state={quote:null,depth:0}, entries=Object.create(null), offset=0, boundary=text.length, safe=true;
    function lex(line) {
        for(var i=0;i<line.length;i++){
            var c=line[i],q=state.quote;
            if(q){
                if(q[0]==='"' && c==='\\'){i++;continue;}
                if(q.length===3 && line.slice(i,i+3)===q){
                    var n=3;while(n<5 && line[i+n]===q[0])n++;
                    i+=n-1;state.quote=null;
                }else if(q.length===1 && c===q)state.quote=null;
                continue;
            }
            if(c==='#')break;
            if(c==='"' || c==="'"){
                if(line.slice(i,i+3)===c+c+c){state.quote=c+c+c;i+=2;}
                else state.quote=c;
            }else if(c==='['||c==='{')state.depth++;
            else if(c===']'||c==='}')state.depth--;
            if(state.depth<0)safe=false;
        }
        if(state.quote && state.quote.length===1)safe=false;
    }
    for(var i=0;i<lines.length;i++){
        var line=lines[i], body=line.replace(/\r?\n$/,'');
        if(!state.quote && state.depth===0){
            if(/^\s*\[/.test(body)){boundary=offset;break;}
            if(!/^\s*(?:#.*)?$/.test(body)){
                var m=body.match(/^\s*([A-Za-z0-9_-]+|"(?:\\.|[^"\\])*"|'[^']*')\s*=\s*/);
                if(!m){safe=false;}
                else{
                    var key=m[1];
                    try{if(key[0]==='"')key=JSON.parse(key);else if(key[0]==="'")key=key.slice(1,-1);}
                    catch(e){safe=false;key=null;}
                    if(key!==null){
                        var rest=body.slice(m[0].length);
                        var v=rest.match(/^(true|false|[+-]?\d(?:_?\d)*)(?=\s*(?:#.*)?$)/);
                        if(Object.prototype.hasOwnProperty.call(entries,key))entries[key]={duplicate:true};
                        else entries[key]=v?{start:offset+m[0].length,end:offset+m[0].length+v[1].length,value:v[1]}:{unsupported:true};
                    }
                }
            }
        }
        lex(body);
        offset+=line.length;
    }
    if(state.quote || state.depth!==0)safe=false;
    return {entries:entries,boundary:boundary,safe:safe,newline:text.indexOf('\r\n')>=0?'\r\n':'\n'};
}
function set(text,key,value) {
    if(!/^[A-Za-z0-9_-]+$/.test(key)||!/^(true|false|[+-]?\d+)$/.test(value))throw new Error('Unsupported scalar');
    var s=scan(text), e=Object.prototype.hasOwnProperty.call(s.entries,key)?s.entries[key]:null;
    if(!s.safe || (e && (e.unsupported||e.duplicate)))throw new Error('Unsupported TOML layout');
    if(e)return text.slice(0,e.start)+value+text.slice(e.end);
    var before=text.slice(0,s.boundary), after=text.slice(s.boundary), nl=s.newline;
    return before+(before&&!before.endsWith('\n')?nl:'')+key+' = '+value+nl+after;
}
return baseclass.extend({scan:scan,set:set});
