import w from '../worker.js';
import assert from 'node:assert';
const kv=new Map();let failPut=false;
const env={KEY:'k123',RADAR:{async get(k){return kv.get(k)??null},async put(k,v){if(failPut)throw new Error('KV put() limit exceeded');kv.set(k,v)}}};
let price='100',sent=[],calls=[],status=200;
globalThis.fetch=async(u,o)=>{u=String(u);calls.push(u);
  if(u.startsWith('https://api.telegram.org')){sent.push(JSON.parse(o.body));return new Response(JSON.stringify({ok:true}))}
  if(u.startsWith('https://r.jina.ai/'))return new Response('{"price":"'+price+'"}');
  if(u.includes('shop.test')){return new Response('{"price":"'+price+'"}',{status})}
  return new Response('nf',{status:404})};
const ctx={waitUntil(p){this.p=p}};
const call=async(path,body)=>{const r=await w.fetch(new Request('https://x.workers.dev'+path+(path.includes('?')?'&':'?')+'k=k123',body?{method:'POST',body:JSON.stringify(body)}:{}),env,ctx);return r.json()};
const mon={id:'a1',name:'Test',mode:'json',url:'https://shop.test/p',selector:'price',kind:'le',val:'90',val2:'',iv:1,rep:0,tg:true,on:true,cloud:true};
let h=await call('/health');assert.equal(h.render,false,'render must be false without ACC/TOK');
await call('/sync',{mons:[mon],set:{tgT:'T',tgC:'1',cmd:false,tz:'Europe/Belgrade'}});
const tick=async()=>{await w.scheduled({},env,ctx);await ctx.p};
const age=()=>{const st=JSON.parse(kv.get('st'));st.mons.forEach(m=>m.t=0);kv.set('st',JSON.stringify(st))};
await tick();assert.equal(sent.length,0);
price='80';age();await tick();assert.equal(sent.length,1,'alarm once');assert.match(sent[0].text,/uslov ispunjen/);
age();await tick();assert.equal(sent.length,1,'no duplicate alarm');
// KV failure -> no alert spam
price='70';let st=JSON.parse(kv.get('st'));st.mons[0].armed=true;st.mons[0].hit=false;st.mons[0].t=0;kv.set('st',JSON.stringify(st));
const before=sent.length;failPut=true;await tick();assert.equal(sent.length,before,'no telegram when KV write fails');failPut=false;
await tick().catch(()=>{});
// 403 fallback to render (jina)
status=403;price='60';age();calls=[];await tick();assert.ok(calls.some(c=>c.startsWith('https://r.jina.ai/')),'jina fallback used');
// change kind: no "clear" notice
status=200;
const m2={...mon,id:'b2',name:'Chg',kind:'change',url:'https://shop.test/q'};
await call('/sync',{mons:[mon,m2],set:{tgT:'T',tgC:'1',cmd:false,tz:'Europe/Belgrade'}});
price='50';age();await tick();sent.length=0;price='51';age();await tick();price='51';age();await tick();
assert.ok(!sent.some(s=>/više nije ispunjen/.test(s.text)&&/Chg/.test(s.text)),'no clear msg for change');
// subrequest budget: 25 monitors
const many=Array.from({length:25},(_,i)=>({...mon,id:'m'+i,name:'M'+i,url:'https://shop.test/'+i,kind:'change'}));
await call('/sync',{mons:many,set:{tgT:'T',tgC:'1',tz:'UTC'}});calls=[];await tick();
console.log('calls in one run',calls.length);assert.ok(calls.length<=48);
console.log('ALL OK');
// budget skip
env.SUBLIM='8';const st2=JSON.parse(kv.get('st'));st2.mons.forEach(m=>{m.t=0;m.fails=0;m.nf=0});kv.set('st',JSON.stringify(st2));
calls=[];await tick();const a=JSON.parse(kv.get('st'));
const checked=a.mons.filter(m=>m.t>0).length;console.log('checked with LIM 8:',checked,'fails:',a.mons.filter(m=>m.fails).length);
assert.ok(checked<25&&checked>=5);assert.equal(a.mons.filter(m=>m.fails).length,0);
await tick();const b=JSON.parse(kv.get('st'));assert.ok(b.mons.filter(m=>m.t>0).length>checked,'rest next minute');
console.log('BUDGET OK');
