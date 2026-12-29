'use strict';
'require baseclass';

// Offset-based TOML reader for the visual server/source/route editor.
// It is deliberately conservative; the daemon remains the authoritative validator.
// Mutations splice existing tokens, never serialize the complete document.
function unsupported() { throw new Error('Unsupported TOML structure'); }
function same(a,b) { return a.length===b.length && a.every(function(x,i){return x===b[i];}); }
function prefix(a,b) { return a.length<=b.length && same(a,b.slice(0,a.length)); }
function related(a,b) { return prefix(a,b)||prefix(b,a); }
function quote(s) {
    if(typeof s!=='string'||/[\x00-\x1f\x7f]/.test(s)) throw new Error('Invalid text');
    return JSON.stringify(s);
}
function name(s) { if(typeof s!=='string'||!s.trim()||s!==s.trim()||s.length>2048)throw new Error('Invalid name'); return quote(s); }
function parse(text) {
    var p=0, len=text.length, root={path:[],header:null,entries:[],end:len}, sections=[root], section=root, entries=[];
    if(text.charCodeAt(0)===0xfeff)p++;
    function horizontal(){while(p<len&&/[ \t]/.test(text[p]))p++;}
    function comment(){if(text[p]==='#')while(p<len&&text[p]!=='\r'&&text[p]!=='\n')p++;}
    function ws(){while(p<len){if(/[ \t\r\n]/.test(text[p]))p++;else if(text[p]==='#')comment();else break;}}
    function lineEnd(){horizontal();comment();if(p<len&&text[p]!=='\r'&&text[p]!=='\n')unsupported();}
    function string(key){
        var start=p,q=text[p], triple=text.slice(p,p+3)===q.repeat(3);
        if(key&&triple)unsupported();
        p+=triple?3:1;
        while(p<len){
            if(q==='"'&&text[p]==='\\'){p+=2;continue;}
            if(triple&&text.slice(p,p+3)===q.repeat(3)){
                p+=3;var count=0;while(text[p]===q&&count++<2)p++;
                return {type:'opaque',start:start,end:p};
            }
            if(!triple&&text[p]===q){
                p++;var raw=text.slice(start+1,p-1), value;
                if(q==="'")value=raw;
                else{
                    // TOML adds uppercase U escapes to JSON's string subset.
                    try {
                        value=JSON.parse(text.slice(start,p));
                    }catch(e){
                        // Treat uncommon escape forms as opaque rather than guessing.
                        if(key)unsupported();
                        return {type:'opaque',start:start,end:p};
                    }
                }
                return {type:'string',value:value,start:start,end:p};
            }
            if(!triple&&/[\r\n]/.test(text[p]))unsupported();
            p++;
        }
        unsupported();
    }
    function keyPath(){
        var path=[];
        while(true){
            horizontal();
            if(text[p]==='"'||text[p]==="'")path.push(string(true).value);
            else {var m=/^[A-Za-z0-9_-]+/.exec(text.slice(p));if(!m)unsupported();path.push(m[0]);p+=m[0].length;}
            horizontal();if(text[p]!=='.')return path;p++;
        }
    }
    function value(depth){
        if(depth>32||p>=len)unsupported();
        var start=p, ch=text[p], items, fields;
        if(ch==='"'||ch==="'")return string(false);
        if(ch==='['){
            p++;items=[];ws();
            while(text[p]!==']'){
                var item=value(depth+1);items.push(item);ws();
                if(text[p]===','){item.comma=p++;ws();}
                else if(text[p]!==']')unsupported();
            }
            p++;return {type:'array',items:items,start:start,end:p};
        }
        if(ch==='{'){
            p++;fields=[];horizontal();
            while(text[p]!=='}'){
                var fieldStart=p,k=keyPath();
                if(text[p++]!=='=')unsupported();
                horizontal();var v=value(depth+1);
                fields.push({key:k,value:v,start:fieldStart,end:v.end});
                horizontal();
                if(text[p]===','){p++;horizontal();}
                else if(text[p]!=='}')unsupported();
            }
            p++;return {type:'table',fields:fields,start:start,end:p};
        }
        while(p<len&&!/[\r\n#,\]}]/.test(text[p])){
            if(/[\[{"']/.test(text[p]))unsupported();
            p++;
        }
        var end=p;while(end>start&&/[ \t]/.test(text[end-1]))end--;
        if(end===start)unsupported();
        var raw=text.slice(start,end);
        return {type:raw==='true'||raw==='false'?'bool':/^[+-]?\d(?:_?\d)*$/.test(raw)?'int':'opaque',value:raw,start:start,end:end};
    }
    while(true){
        ws();if(p>=len)break;
        var start=p;
        if(text[p]==='['){
            section.end=start;
            p++;var multiple=text[p]==='[';
            if(multiple)p++;
            var k=keyPath();if(text[p++]!==']')unsupported();
            if(multiple&&text[p++]!==']')unsupported();
            section={path:k,header:{start:start,end:p},multiple:multiple,entries:[],end:len};
            sections.push(section);lineEnd();
        }else{
            var k=keyPath();
            if(text[p++]!=='=')unsupported();
            horizontal();var v=value(0), entry={path:section.path.concat(k),key:k,value:v,start:start,end:v.end,section:section};
            section.entries.push(entry);entries.push(entry);lineEnd();
        }
    }
    return {text:text,sections:sections,entries:entries,nl:text.indexOf('\r\n')>=0?'\r\n':'\n'};
}
function findSection(doc,path){
    if(path.length&&doc.sections.concat(doc.entries).some(function(s){
        return s.path.length&&s.path[0].toLowerCase()===path[0].toLowerCase()&&s.path[0]!==path[0];
    }))unsupported();
    var sections=doc.sections.filter(function(s){return same(s.path,path);});
    if(sections.length>1||sections.some(function(s){return s.multiple;}))unsupported();
    if(doc.sections.some(function(s){return s.multiple&&prefix(s.path,path);}))unsupported();
    if(path.length&&doc.entries.some(function(e){return prefix(e.path,path);}))unsupported();
    return sections[0]||null;
}
function findEntry(doc,path,key){
    var full=path.concat(key), section=findSection(doc,path);
    if(doc.sections.some(function(s){return prefix(full,s.path);}))unsupported();
    var entries=doc.entries.filter(function(e){return related(e.path,full);});
    if(entries.length>1||entries.some(function(e){return !same(e.path,full)||e.section!==section||e.key.length!==1;}))unsupported();
    // Go TOML config keys may be case insensitive; never create a second spelling.
    if(doc.entries.some(function(e){return same(e.path.map(function(k){return k.toLowerCase();}),full.map(function(k){return k.toLowerCase();}))&&!same(e.path,full);}))unsupported();
    return entries[0]||null;
}
function splice(text,changes){
    changes.sort(function(a,b){return b.start-a.start||b.end-a.end;});
    var boundary=text.length;
    changes.forEach(function(c){
        if(c.start<0||c.end>boundary||c.end<c.start)unsupported();
        text=text.slice(0,c.start)+c.value+text.slice(c.end);boundary=c.start;
    });return text;
}
function replace(doc,node,raw){return splice(doc.text,[{start:node.start,end:node.end,value:raw}]);}
function insert(doc,pos,raw){return splice(doc.text,[{start:pos,end:pos,value:raw}]);}
function header(path){return '['+path.map(function(k){return /^[A-Za-z0-9_-]+$/.test(k)?k:quote(k);}).join('.')+']';}
function finishLine(text,pos,nl){return pos>0&&!/[\r\n]/.test(text[pos-1])?nl:'';}
function put(doc,path,key,raw){
    var e=findEntry(doc,path,key), s=findSection(doc,path);
    if(e)return replace(doc,e.value,raw);
    if(s){
        // Insert immediately after the final statement, before following comments.
        if(!s.entries.length&&!s.header) {
            var initial=doc.text.charCodeAt(0)===0xfeff?1:0;
            return insert(doc,initial,key+' = '+raw+doc.nl);
        }
        var pos=s.entries.length?s.entries[s.entries.length-1].end:s.header.end;
        while(pos<doc.text.length&&!/[\r\n]/.test(doc.text[pos]))pos++;
        if(doc.text[pos]==='\r')pos++;
        if(doc.text[pos]==='\n')pos++;
        return insert(doc,pos,finishLine(doc.text,pos,doc.nl)+key+' = '+raw+doc.nl);
    }
    if(!path.length||doc.sections.some(function(x){return prefix(path,x.path);})||doc.entries.some(function(x){return related(path,x.path);}))unsupported();
    return insert(doc,doc.text.length,finishLine(doc.text,doc.text.length,doc.nl)+doc.nl+header(path)+doc.nl+key+' = '+raw+doc.nl);
}
function strings(node){
    if(!node||node.type!=='array'||node.items.some(function(i){return i.type!=='string';}))unsupported();
    return node.items.map(function(i){return i.value;});
}
function array(doc,path,key){
    var e=findEntry(doc,path,key);
    if(e)strings(e.value);
    return e?e.value:null;
}
function append(doc,node,raw){
    if(node.type!=='array')unsupported();
    var items=node.items,last=items[items.length-1], multi=/\n/.test(doc.text.slice(node.start,node.end));
    var changes=[], pos=node.end-1;
    if(last&&last.comma==null)changes.push({start:last.end,end:last.end,value:','});
    // If last.end equals closing bracket offset, combine insertions.
    var addition=multi?doc.nl+'  '+raw+','+doc.nl:(last?' ':'')+raw;
    if(changes.length&&changes[0].start===pos)changes[0].value+=addition;
    else changes.push({start:pos,end:pos,value:addition});
    return splice(doc.text,changes);
}
function remove(doc,node,index){
    if(node.type!=='array'||!Number.isInteger(index)||!node.items[index])unsupported();
    var item=node.items[index], changes=[{start:item.start,end:item.end,value:''}];
    if(item.comma!=null)changes.push({start:item.comma,end:item.comma+1,value:''});
    return splice(doc.text,changes);
}
function getList(text,path,key){var doc=parse(text),node=array(doc,path,key);return node?strings(node):[];}
function addList(text,path,key,item){
    var doc=parse(text),node=array(doc,path,key),raw=name(item);
    if(!node)return put(doc,path,key,'['+raw+']');
    if(strings(node).indexOf(item)>=0)return text;
    return append(doc,node,raw);
}
function removeList(text,path,key,index){
    var doc=parse(text),node=array(doc,path,key);if(!node)unsupported();
    return remove(doc,node,index);
}
function readValue(text,path,key,type){
    var doc=parse(text), e=findEntry(doc,path,key);
    if(!e)return null;
    if(e.value.type!==type)unsupported();
    return type==='array'?strings(e.value):e.value.value;
}
function setValue(text,path,key,type,v){
    var doc=parse(text),e=findEntry(doc,path,key),raw;
    if(e&&e.value.type!==type)unsupported();
    if(type==='string')raw=quote(v);
    else if(type==='bool'&&(v==='true'||v==='false'))raw=v;
    else if(type==='int'&&/^-?\d+$/.test(v)&&Number.isSafeInteger(Number(v)))raw=String(Number(v));
    else unsupported();
    if(e&&e.value.value===v)return text;
    return put(doc,path,key,raw);
}
// Remove only a supported assignment, leaving preceding and inline comments intact.
function unsetValue(text,path,key,type){
    var doc=parse(text),e=findEntry(doc,path,key);
    if(!e)return text;
    if(e.value.type!==type)unsupported();
    if(type==='array')strings(e.value);
    return splice(doc.text,[{start:e.start,end:e.end,value:''}]);
}
var routePath=['anonymized_dns'];
function routes(doc){
    var e=findEntry(doc,routePath,'routes');
    if(!e)return {node:null,rows:[]};
    if(e.value.type!=='array')unsupported();
    return {node:e.value,rows:e.value.items.map(function(item){
        if(item.type!=='table')unsupported();
        function field(key){
            var list=item.fields.filter(function(f){return f.key[0].toLowerCase()===key;});
            if(list.length!==1||!same(list[0].key,[key]))unsupported();return list[0].value;
        }
        var server=field('server_name'),via=field('via');
        if(server.type!=='string')unsupported();
        return {server:server.value,via:strings(via),serverNode:server,viaNode:via};
    })};
}
function getRoutes(text){return routes(parse(text)).rows.map(function(r){return {server:r.server,via:r.via};});}
function addRoute(text,server,relay){
    var doc=parse(text),r=routes(doc);
    if(r.rows.some(function(x){return x.server===server;}))throw new Error('Duplicate route');
    var raw='{ server_name = '+name(server)+', via = ['+name(relay)+'] }';
    return r.node?append(doc,r.node,raw):put(doc,routePath,'routes','['+raw+']');
}
function routeChange(text,index,op,item){
    var doc=parse(text),r=routes(doc),row=r.rows[index];if(!row)unsupported();
    if(op==='remove')return remove(doc,r.node,index);
    if(op==='rename'){
        if(r.rows.some(function(x,i){return i!==index&&x.server===item;}))throw new Error('Duplicate route');
        return item===row.server?text:replace(doc,row.serverNode,name(item));
    }
    if(op==='addRelay')return row.via.indexOf(item)>=0?text:append(doc,row.viaNode,name(item));
    if(op==='removeRelay'){
        if(row.via.length<=1)throw new Error('A route needs a relay');
        return remove(doc,row.viaNode,item);
    }
    unsupported();
}
function tables(text,kind){
    var doc=parse(text),paths=[];
    findSection(doc,[kind]);
    if(doc.entries.some(function(e){return e.path[0]===kind&&(e.section.path.length!==2||e.key.length!==1);}))unsupported();
    doc.sections.forEach(function(s){
        if(s.path[0]!==kind||s.path.length===1)return;
        if(s.path.length!==2||s.multiple||paths.indexOf(s.path[1])>=0)unsupported();
        paths.push(s.path[1]);
    });
    return paths;
}
function createTable(text,kind,key,fields){
    var doc=parse(text),path=[kind,key];name(key);
    if(tables(text,kind).indexOf(key)>=0||findSection(doc,path)||doc.entries.some(function(e){return related(e.path,path);}))throw new Error('Duplicate table');
    var content=Object.keys(fields).map(function(k){
        var v=fields[k];
        if(!/^[a-z_]+$/.test(k))unsupported();
        return k+' = '+(Array.isArray(v)?'['+v.map(quote).join(', ')+']':typeof v==='number'&&Number.isSafeInteger(v)?String(v):quote(v));
    }).join(doc.nl);
    return text+finishLine(text,text.length,doc.nl)+doc.nl+header(path)+doc.nl+content+doc.nl;
}
function removeTable(text,kind,key){
    tables(text,kind);
    var doc=parse(text),s=findSection(doc,[kind,key]);
    if(!s||!s.header)unsupported();
    // Only delete this explicit table's header and assignments. Unrelated text and
    // standalone comments survive, even when the table is the final one.
    var changes=[{start:s.header.start,end:s.header.end,value:''}];
    s.entries.forEach(function(e){changes.push({start:e.start,end:e.end,value:''});});
    return splice(text,changes);
}
return baseclass.extend({parse:parse,getList:getList,addList:addList,removeList:removeList,
    readValue:readValue,setValue:setValue,unsetValue:unsetValue,getRoutes:getRoutes,addRoute:addRoute,routeChange:routeChange,
    tables:tables,createTable:createTable,removeTable:removeTable});
