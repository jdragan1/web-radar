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
// geo-blocked site: direct network failure -> render fallback, with one 429 retry
let jn=0;const of=globalThis.fetch;globalThis.fetch=async(u,o)=>{u=String(u);if(u.includes('gov.test')&&!u.startsWith('https://r.jina.ai'))throw new TypeError('fetch failed');if(u.startsWith('https://r.jina.ai/https://gov.test')){jn++;if(jn===1)return new Response('busy',{status:429});return new Response('<html><body><ul>'+Array.from({length:30},(_,i)=>'<li>Oglas za radno mesto broj '+i+' u Beogradu, rok za prijavu uskoro</li>').join('')+'</ul></body></html>')}return of(u,o)};
const g=await w.fetch(new Request('https://x.workers.dev/test?k=k123',{method:'POST',body:JSON.stringify({mon:{url:'https://gov.test/p',mode:'page',kind:'change'}})}),env,ctx);
const gj=await g.json();console.log('gov test',JSON.stringify(gj).slice(0,120),'jina calls',jn);assert.ok(jn>=2,'429 retried');assert.ok(gj.ok!==false,'fallback worked');
globalThis.fetch=of;
console.log('ALL OK');
// budget skip
env.SUBLIM='8';const st2=JSON.parse(kv.get('st'));st2.mons.forEach(m=>{m.t=0;m.fails=0;m.nf=0});kv.set('st',JSON.stringify(st2));
calls=[];await tick();const a=JSON.parse(kv.get('st'));
const checked=a.mons.filter(m=>m.t>0).length;console.log('checked with LIM 8:',checked,'fails:',a.mons.filter(m=>m.fails).length);
assert.ok(checked<25&&checked>=5);assert.equal(a.mons.filter(m=>m.fails).length,0);
await tick();const b=JSON.parse(kv.get('st'));assert.ok(b.mons.filter(m=>m.t>0).length>checked,'rest next minute');
console.log('BUDGET OK');
// relay (uređaj u Srbiji)
{
  const page=n=>'<html><body><ul>'+Array.from({length:n},(_,i)=>'<li>Oglas za radno mesto broj '+i+' u Beogradu, rok za prijavu uskoro</li>').join('')+'</ul></body></html>';
  const rm={id:'r1',name:'RGZ',mode:'page',url:'https://www.rgz.gov.rs/oglasi',kind:'change',iv:360,rep:0,tg:true,on:true,cloud:true,relay:true};
  await call('/sync',{mons:[rm],set:{tgT:'T',tgC:'1',tz:'UTC'}});
  sent.length=0;calls=[];await tick();assert.equal(calls.filter(c=>c.includes('rgz.gov.rs')).length,0,'worker ne otvara relay sajt');
  let l=await call('/relay');assert.equal(l.mons.length,1);assert.equal(l.mons[0].url,rm.url);
  let r=await call('/ingest',{id:'r1',body:page(30)});assert.equal(r.ok,true,JSON.stringify(r));assert.match(r.val,/30/);
  l=await call('/relay');assert.equal(l.mons.length,0,'nije na redu dok ne istekne interval');
  sent.length=0;r=await call('/ingest',{id:'r1',body:page(31)});assert.equal(r.ok,true);
  assert.ok(sent.some(s=>/RGZ/.test(s.text)),'promena stiže na Telegram');
  r=await call('/ingest',{id:'r1',err:'relay: timeout'});assert.match(r.err,/relay: timeout/);
  const x=await call('/ingest',{id:'nema',body:'x'});assert.equal(x.ok,false);
  // stale
  const st3=JSON.parse(kv.get('st'));const q=st3.mons.find(m=>m.id==='r1');q.t=Date.now()-30*3600e3;q.stale=false;kv.set('st',JSON.stringify(st3));
  sent.length=0;await tick();assert.ok(sent.some(s=>/relay/.test(s.text)),'upozorenje kad relay ćuti');
  console.log('RELAY OK');
}
// srpski proxy (HTTP CONNECT kroz TCP soket) — lokalni lažni proxy + lažni sajt
{
  const net=await import('node:net'),http=await import('node:http'),{Readable,Writable}=await import('node:stream');
  const page='<html><body><ul>'+Array.from({length:30},(_,i)=>'<li>Oglas za radno mesto broj '+i+' u Nišu, rok za prijavu uskoro</li>').join('')+'</ul></body></html>';
  const site=http.createServer((q,r)=>{if(q.url==='/old'){r.writeHead(301,{location:'/oglasi'});return r.end()}
    r.writeHead(200,{'content-type':'text/html; charset=utf-8','transfer-encoding':'chunked'});const b=Buffer.from(page);r.write(b.subarray(0,500));setTimeout(()=>{r.write(b.subarray(500));r.end()},20)});
  await new Promise(r=>site.listen(0,'127.0.0.1',r));const sp=site.address().port;
  let sawAuth='',sawConnect='';
  const prox=net.createServer(c=>{let buf='';c.on('data',function f(d){buf+=d;if(!buf.includes('\r\n\r\n'))return;c.off('data',f);
    sawConnect=buf.split('\r\n')[0];sawAuth=(buf.match(/Proxy-Authorization: (.*)\r\n/)||[])[1]||'';
    const t=net.connect(sp,'127.0.0.1',()=>{c.write('HTTP/1.1 200 Connection established\r\n\r\n');c.pipe(t);t.pipe(c)})})});
  await new Promise(r=>prox.listen(0,'127.0.0.1',r));const pp=prox.address().port;
  globalThis.__SOCK={connect:(a)=>{const s=net.connect(a.port,a.hostname);return{readable:Readable.toWeb(s),writable:Writable.toWeb(s),close(){s.destroy()}}}};
  const penv={...env,SR_PROXY:`http://kor:lozinka@127.0.0.1:${pp}`};
  const call2=async(path,body)=>{const r=await w.fetch(new Request('https://x.workers.dev'+path+(path.includes('?')?'&':'?')+'k=k123',body?{method:'POST',body:JSON.stringify(body)}:{}),penv,ctx);return r.json()};
  assert.equal((await call2('/health')).proxy,true);
  const t1=await call2('/test',{mon:{url:'http://gov.test:'+sp+'/old',mode:'page',kind:'change',relay:true}});
  assert.equal(t1.ok,true,JSON.stringify(t1).slice(0,200));assert.match(t1.val,/30/);
  assert.match(sawConnect,/^CONNECT gov\.test:/);assert.equal(sawAuth,'Basic '+Buffer.from('kor:lozinka').toString('base64'));
  // bez proxy-ja praćenje označeno 🇷🇸 ne ide direktno
  const t2=await call('/test',{mon:{url:'http://gov.test:'+sp+'/x',mode:'page',kind:'change',relay:true}});
  site.close();prox.close();delete globalThis.__SOCK;
  console.log('PROXY OK',t1.val);
}
// verzije stranice + šta se promenilo
{
  const pg=a=>'<html><body><ul>'+a.map(x=>'<li>'+x+' - rok za prijavu uskoro, Beograd</li>').join('')+'</ul></body></html>';
  const base=Array.from({length:12},(_,i)=>'Oglas za radno mesto broj '+i);
  const vm={id:'v1',name:'Konkursi',mode:'page',url:'https://www.rgz.gov.rs/k',kind:'change',iv:360,rep:0,tg:true,on:true,cloud:true,relay:true};
  await call('/sync',{mons:[vm],set:{tgT:'T',tgC:'1',tz:'UTC'}});
  await call('/ingest',{id:'v1',body:pg(base)});
  let v=await call('/versions?id=v1');assert.equal(v.v.length,1,'baseline verzija');
  sent.length=0;
  await call('/ingest',{id:'v1',body:pg(base.slice(1).concat(['Novi konkurs za finansiranje projekata']))});
  v=await call('/versions?id=v1');assert.equal(v.v.length,2);
  const dm=sent.find(s=>/šta se promenilo/.test(s.text));assert.ok(dm,'poruka sa razlikom');
  assert.match(dm.text,/➕ Novi konkurs za finansiranje/);assert.match(dm.text,/➖ Oglas za radno mesto broj 0/);
  await call('/ingest',{id:'v1',body:pg(base.slice(1).concat(['Novi konkurs za finansiranje projekata']))});
  v=await call('/versions?id=v1');assert.equal(v.v.length,2,'bez promene nema nove verzije');
  console.log('VERZIJE OK');
}
{ /* dodatni kanali: ntfy + WhatsApp */
  const of=globalThis.fetch,ext=[];
  globalThis.fetch=async(u,o)=>{u=String(u);if(u.startsWith('https://ntfy.sh/')||u.startsWith('https://api.callmebot.com/')){ext.push({u,b:o&&o.body});return new Response('ok')}return of(u,o)};
  const m2={id:'x1',name:'Kanal',mode:'json',url:'https://shop.test/p',selector:'price',kind:'le',val:'90',val2:'',iv:1,rep:0,tg:true,on:true,cloud:true};
  await call('/sync',{mons:[m2],set:{ntOn:true,ntTopic:'radar-abc',waOn:true,waPhone:'+38164123',waKey:'555',xMode:'hit',tz:'Europe/Belgrade'}});
  const t0=sent.length;price='80';await tick();
  assert.ok(ext.some(x=>x.u==='https://ntfy.sh/radar-abc'&&/Kanal/.test(x.b)),'ntfy alarm');
  assert.ok(ext.some(x=>x.u.startsWith('https://api.callmebot.com/whatsapp.php?phone=%2B38164123')&&x.u.includes('apikey=555')),'whatsapp alarm');
  assert.equal(sent.length,t0,'bez Telegram podešavanja nema Telegram poruka');
  const r=await call('/xtest',{set:{ntOn:true,ntTopic:'t1'}});assert.equal(r.ok,true);
  globalThis.fetch=of;console.log('KANALI OK');
}
{ /* Telegram: interaktivni meni + razumevanje običnog teksta */
  const hook=async u=>{const r=await w.fetch(new Request('https://x.workers.dev/tg',{method:'POST',headers:{'x-telegram-bot-api-secret-token':'k123'},body:JSON.stringify(u)}),env,ctx);await ctx.p;return r};
  const msg=t=>hook({message:{text:t,chat:{id:42}}});
  const cbq=(d)=>hook({callback_query:{id:'c',data:d,message:{message_id:7,chat:{id:42}}}});
  await call('/sync',{mons:[{id:'ev',name:'Evro kurs NBS',mode:'json',url:'https://shop.test/e',selector:'price',kind:'le',val:'90',val2:'',iv:15,rep:0,tg:true,on:true,cloud:true,last:'117.2'},
    {id:'gr',name:'Gorivo Eurodizel',mode:'json',url:'https://shop.test/g',selector:'price',kind:'change',val:'',val2:'',iv:15,rep:0,tg:true,on:true,cloud:true,last:'201'}],
    set:{tgT:'t',tgC:'42',cmd:true,tz:'Europe/Belgrade'}});
  const last=()=>sent[sent.length-1];
  await msg('/meni');assert.match(last().text,/Web Radar/);assert.ok(last().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='nl:a:0'),'meni dugmad');
  await cbq('nl:a:0');assert.ok(last().message_id===7&&/Sva praćenja/.test(last().text),'lista menja istu poruku');
  assert.ok(last().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='nm:ev'));
  await cbq('nm:ev');assert.match(last().text,/Evro kurs/);assert.ok(last().reply_markup.inline_keyboard.flat().some(b=>b.callback_data==='nc:ev'));
  await cbq('nc:ev');assert.match(last().text,/Uslov/);
  await cbq('ns:0');assert.match(last().text,/Podešavanja/);
  await cbq('nh:help');assert.match(last().text,/Pomoć/);
  await msg('koliko je evro');assert.match(last().text,/Evro kurs/);
  await msg('javi kad evro bude ispod 115');assert.match(last().text,/Javiću/);
  const stK=()=>{for(const v of kv.values()){try{const o=JSON.parse(v);if(o&&o.mons&&o.set&&o.set.tgC==='42')return o}catch(e){}}};let s=stK();const ev=s.mons.find(x=>x.id==='ev');assert.equal(ev.kind,'le');assert.equal(String(ev.val),'115');
  await msg('pauziraj gorivo');s=stK();assert.equal(s.mons.find(x=>x.id==='gr').on,false);
  await msg('šta ima novo');assert.match(last().text,/Nema promena|Promene/);
  await msg('bla bla xyz');assert.match(last().text,/Nisam siguran/);
  console.log('MENI OK');
}
