(function(){
var d=document,v=d.getElementById('v'),clip=d.getElementById('clip'),current=null, report={version:'0.2',system:{ua:navigator.userAgent,platform:navigator.platform,screen:[screen.width,screen.height],viewport:[innerWidth,innerHeight]},apis:{},syntax:{},native:{},keys:[],tests:[],errors:[],range:null};
function el(id){return d.getElementById(id);}
function log(s){el('log').textContent=(s+'\n'+el('log').textContent).slice(0,1800);}
function send(){report.mode=el('mode').value;var x=new XMLHttpRequest();x.open('POST','/report',true);x.setRequestHeader('Content-Type','application/json');x.onreadystatechange=function(){if(x.readyState===4)el('status').textContent=x.status===200?'Report saved':'Save failed '+x.status;};x.send(JSON.stringify(report));}
window.onerror=function(m,u,l){report.errors.push({message:String(m),line:l});log(m);};
var names=['Promise','fetch','WebAssembly','MediaSource','MediaKeys','WebSocket','AbortController','indexedDB','localStorage'];for(var i=0;i<names.length;i++)report.apis[names[i]]=typeof window[names[i]];
var syntax={let:'let a=1;',const:'const a=1;',arrow:'var a=()=>1;',async:'async function a(){}',optional:'var a={};a?.x;'};for(var k in syntax){try{new Function(syntax[k]);report.syntax[k]=true;}catch(e){report.syntax[k]=false;}}
function inspect(name){var o=window[name],out=[],seen={},level=0;try{while(o&&level++<4){var a=Object.getOwnPropertyNames(o);for(var j=0;j<a.length;j++){if(!seen[a[j]]){seen[a[j]]=true;var desc=Object.getOwnPropertyDescriptor(o,a[j]);out.push({name:a[j],type:desc&&'value' in desc?typeof desc.value:'accessor'});}}o=Object.getPrototypeOf(o);}}catch(e){out.push({error:String(e)});}return out;}
for(var j=0;j<3;j++){var n=['Hisense','opera','oipfObjectFactory'][j];report.native[n]=inspect(n);}
d.addEventListener('keydown',function(e){if(report.keys.length<500)report.keys.push({code:e.keyCode,key:e.key||'',which:e.which,target:e.target.tagName});log('Key '+e.keyCode);},true);
function event(e){if(!current)return;current.events.push({event:e.type,time:v.currentTime,width:v.videoWidth,height:v.videoHeight,error:v.error?v.error.code:null});log(e.type+' '+v.currentTime);if(e.type==='ended'||e.type==='error')send();}
var events=['loadstart','loadedmetadata','canplay','playing','waiting','stalled','seeking','seeked','pause','ended','error'];for(i=0;i<events.length;i++)v.addEventListener(events[i],event);
el('play').onclick=function(){v.pause();current={file:clip.value,events:[],observations:[],started:new Date().toISOString()};report.tests.push(current);v.src='media/'+clip.value;v.load();try{var p=v.play();if(p&&p.catch)p.catch(function(e){log(String(e));});}catch(e){log(String(e));}};
el('seek').onclick=function(){if(current){current.observations.push('seek requested 8s');try{v.currentTime=8;}catch(e){log(String(e));}}};el('pause').onclick=function(){v.pause();};el('sub').onclick=function(){try{v.textTracks[0].mode='showing';log('Subtitle requested');}catch(e){log(String(e));}};
var obs=['picture','sound','shape','subtitle','bad'];for(i=0;i<obs.length;i++)(function(id){el(id).onclick=function(){if(current){current.observations.push(id);log('Recorded '+id);}};})(obs[i]);el('save').onclick=send;
var x=new XMLHttpRequest();x.open('GET','media/h264-720.mp4',true);x.setRequestHeader('Range','bytes=0-1023');x.onreadystatechange=function(){if(x.readyState===4){report.range={status:x.status,contentRange:x.getResponseHeader('Content-Range')};log('Range HTTP '+x.status);send();}};x.send();
})();
