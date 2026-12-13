// Web Radar — Cloudflare Worker: provere 24/7 + Telegram komande + proxy.
// Potrebno: KV vezivanje sa imenom RADAR i Cron Trigger "* * * * *".
let KEY="__KEY__",ACC="__ACC__",TOK="__TOK__";
let PROXY=null,SUB=0,LIM=44;/* Besplatni plan: najviše 50 spoljnih zahteva (fetch + KV) po pokretanju; Workers Paid: postavi SUBLIM=900 */
const cfg=env=>{SUB=0;if(env.KEY)KEY=String(env.KEY);if(env.ACC)ACC=String(env.ACC);if(env.TOK)TOK=String(env.TOK);LIM=+env.SUBLIM>0?+env.SUBLIM:44;PROXY=parseProxy(env.SR_PROXY)};
/* Srpski proxy (opciono, tajna SR_PROXY=http://korisnik:lozinka@host:port): sajtovi označeni sa 🇷🇸 čitaju se kroz njega (HTTP CONNECT preko TCP soketa) */
const parseProxy=v=>{if(!v||/^__[A-Z]+__$/.test(String(v)))return null;try{const u=new URL(String(v));if(!/^https?:$/.test(u.protocol))return null;return{host:u.hostname,port:+u.port||8080,auth:u.username?btoa(decodeURIComponent(u.username)+':'+decodeURIComponent(u.password)):''}}catch(e){return null}};
const cat=a=>{let n=0;for(const x of a)n+=x.length;const o=new Uint8Array(n);let i=0;for(const x of a){o.set(x,i);i+=x.length}return o};
async function readHead(rd){let buf=new Uint8Array(0);const dec=new TextDecoder();
  for(;;){const {value,done}=await rd.read();if(value)buf=cat([buf,value]);
    const t=dec.decode(buf.subarray(0,Math.min(buf.length,16384))),i=t.indexOf('\r\n\r\n');
    if(i>=0){const hl=new TextEncoder().encode(t.slice(0,i+4)).length;return{head:t.slice(0,i),rest:buf.subarray(hl)}}
    if(done||buf.length>16384)throw new Error('proxy: neispravan odgovor')}}
function dechunk(b){const out=[],dec=new TextDecoder();let i=0;while(i<b.length){let j=i;while(j<b.length-1&&!(b[j]===13&&b[j+1]===10))j++;const n=parseInt(dec.decode(b.subarray(i,j)).split(';')[0],16);if(!n)break;i=j+2;out.push(b.subarray(i,i+n));i+=n+2}return cat(out)}
async function proxyFetch(url,hd,depth){
  depth=depth||0;const {connect}=globalThis.__SOCK||await import('cloudflare:sockets');
  const u=new URL(url),tls=u.protocol==='https:',port=+u.port||(tls?443:80),enc=new TextEncoder();SUB++;
  const sock=connect({hostname:PROXY.host,port:PROXY.port},{secureTransport:tls?'starttls':'off'});let s=sock;
  try{
    let w=s.writable.getWriter(),rd=s.readable.getReader();
    await w.write(enc.encode('CONNECT '+u.hostname+':'+port+' HTTP/1.1\r\nHost: '+u.hostname+':'+port+'\r\n'+(PROXY.auth?'Proxy-Authorization: Basic '+PROXY.auth+'\r\n':'')+'\r\n'));
    const c=await readHead(rd);if(!/^HTTP\/1\.[01] 200/.test(c.head))throw new Error('proxy odbija vezu ('+c.head.split('\r\n')[0].slice(0,60)+')');
    if(tls){w.releaseLock();rd.releaseLock();s=sock.startTls({expectedServerHostname:u.hostname});w=s.writable.getWriter();rd=s.readable.getReader()}
    const extra=Object.entries(hd||{}).filter(([k])=>!/^(host|connection|accept-encoding|content-length)$/i.test(k)).map(([k,v])=>k+': '+v+'\r\n').join('');
    await w.write(enc.encode('GET '+(u.pathname||'/')+u.search+' HTTP/1.1\r\nHost: '+u.host+'\r\n'+extra+'Accept-Encoding: identity\r\nConnection: close\r\n\r\n'));
    const h=await readHead(rd),lines=h.head.split('\r\n'),st=+(lines[0].match(/ (\d{3})/)||[])[1],H={};
    for(const l of lines.slice(1)){const k=l.indexOf(':');if(k>0)H[l.slice(0,k).trim().toLowerCase()]=l.slice(k+1).trim()}
    if([301,302,303,307,308].includes(st)&&H.location&&depth<4){try{sock.close()}catch(e){}return await proxyFetch(new URL(H.location,url).href,hd,depth+1)}
    const parts=[h.rest];let n=h.rest.length;
    for(;;){const {value,done}=await rd.read();if(value){parts.push(value);n+=value.length}if(done||n>4e6)break}
    let body=cat(parts);if(/chunked/i.test(H['transfer-encoding']||''))body=dechunk(body);
    if(st<200||st>=300)throw new Error('HTTP '+st);
    let cs='utf-8';const m=(H['content-type']||'').match(/charset=([\w-]+)/i);if(m)cs=m[1];
    let tx;try{tx=new TextDecoder(cs).decode(body)}catch(e){tx=new TextDecoder().decode(body)}
    if(tx.length<6000&&BLOCK.test(tx))throw new Error('Sajt traži proveru (captcha/zaštita)');
    return tx;
  }finally{try{sock.close()}catch(e){}try{s.close()}catch(e){}}}
const isPh=v=>!v||/^__[A-Z]+__$/.test(String(v));
const canRender=()=>!isPh(ACC)&&!isPh(TOK);
/* fetch za sajtove: broji zahteve i staje pre limita (provera se tada samo preskoči, nije greška) */
const F=(u,o)=>{if(SUB>=LIM){const e=new Error('limit zahteva');e.skipSub=true;throw e}SUB++;return fetch(u,o)};
const timed=(p,ms)=>{let t;return Promise.race([p,new Promise((_,rj)=>{t=setTimeout(()=>rj(new Error('Provera traje predugo')),ms)})]).finally(()=>clearTimeout(t))};
const CORS={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS"};
const UA="Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36";
const RT=["last","hit","armed","alertT","hist","chg","seen","sig","news","err","fails","n","nf","t","log","okT","errT","errAlert","stale","vOK"];
const CFG=["id","name","mode","url","selector","label","attr","lk","lv","kind","val","val2","iv","rep","tg","render","on","ign","igd","cloud","created","cfgT","cat","own","src","hdr","relay"];
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...CORS,"content-type":"application/json"}});

/* ---------- parsing (isto kao u aplikaciji) ---------- */
const CYR={а:'a',б:'b',в:'v',г:'g',д:'d',ђ:'dj',е:'e',ж:'z',з:'z',и:'i',ј:'j',к:'k',л:'l',љ:'lj',м:'m',н:'n',њ:'nj',о:'o',п:'p',р:'r',с:'s',т:'t',ћ:'c',у:'u',ф:'f',х:'h',ц:'c',ч:'c',џ:'dz',ш:'s'};
const fold=s=>String(s).toLowerCase().replace(/đ/g,'dj').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[а-џ]/g,c=>CYR[c]||c);
const kws=v=>String(v||'').split(',').map(x=>fold(x).trim()).filter(Boolean);
const anyKw=(t,k)=>{const f=fold(t);return k.some(x=>f.includes(x))};
const fmt=n=>(Math.round(n*10000)/10000).toString().replace('.',',');
function parseNum(s){
  const m=String(s).replace(/\u00a0/g,' ').match(/-?\d[\d.,\s]*/);if(!m)return null;
  let t=m[0].replace(/\s+/g,'').replace(/[.,]+$/,'');
  const c=t.lastIndexOf(','),d=t.lastIndexOf('.');
  if(c>-1&&d>-1){t=c>d?t.replace(/\./g,'').replace(',','.'):t.replace(/,/g,'')}
  else if(c>-1){t=(t.match(/,/g).length>1)?t.replace(/,/g,''):t.replace(',','.')}
  else if(d>-1){if(/^-?\d{1,3}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'')}
  const n=parseFloat(t);return isFinite(n)?n:null;
}
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',euro:'€',copy:'©',scaron:'š',Scaron:'Š',zcaron:'ž',Zcaron:'Ž',ccaron:'č',Ccaron:'Č',cacute:'ć',Cacute:'Ć',dstrok:'đ',Dstrok:'Đ'};
const dec=s=>s.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(m,e)=>{
  if(e[0]==='#'){const n=e[1].toLowerCase()==='x'?parseInt(e.slice(2),16):+e.slice(1);try{return String.fromCodePoint(n)}catch(x){return m}}
  return ENT[e]??ENT[e.toLowerCase()]??m});
const VOL=/(posete|pregled[a-z]*:|views?:|danas je|online|\d{1,2}:\d{2}:\d{2}|©|copyright)/i;
const DATEX=/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\.?|\b\d{1,2}:\d{2}(:\d{2})?\b|\b\d{1,2}\.\s?(januar|februar|mart|april|maj|jun|jul|avgust|septembar|oktobar|novembar|decembar)[a-z]*\.?(\s?\d{4}\.?)?/gi;
const isFeed=t=>/^<\?xml|^<rss|^<feed/i.test(t)&&/<(item|entry)[\s>]/i.test(t);
function feedLines(x){const o=[],re=/<(item|entry)[\s>][\s\S]*?<\/\1>/gi;let b;while((b=re.exec(x))&&o.length<200){const tt=(b[0].match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1];if(tt)o.push(dec(tt.replace(/<!\[CDATA\[|\]\]>/g,'')).replace(/<[^>]*>/g,' '))}return o}
function jsonLines(o){const out=[];(function w(v,p){if(out.length>=300)return;if(v!==null&&typeof v==='object'){for(const k of Object.keys(v).slice(0,200))w(v[k],p?p+(Array.isArray(v)?'['+k+']':'.'+k):k)}else out.push(p+': '+v)})(o,'');return out}
function pageLines(html,m){
  const t0=html.trimStart();let pre=null;
  if(isFeed(t0))pre=feedLines(html);else if(/^[\[{]/.test(t0)){try{pre=jsonLines(JSON.parse(t0))}catch(e){}}
  let h='';
  if(!pre){h=html.replace(/<!--[\s\S]*?-->/g,' ').replace(/<(script|style|noscript|nav|footer|svg|select|button|form|head)\b[\s\S]*?<\/\1\s*>/gi,' ');
    h=h.replace(/<br\s*\/?>/gi,'\n').replace(/<\/?(p|div|li|tr|h[1-6]|article|section|ul|ol|table|dd|dt|header|aside|a)\b[^>]*>/gi,'\n').replace(/<\/(td|th)\s*>/gi,' ').replace(/<[^>]*>/g,'')}
  const loose=!!pre,seen=new Set(),out=[],k=m.ign?kws(m.ign):null;
  for(let l of (pre||dec(h).split('\n'))){
    l=l.replace(/\s+/g,' ').trim();if(m.igd)l=l.replace(DATEX,' ').replace(/\s+/g,' ').trim();
    if(!l||(k&&k.length&&anyKw(l,k))||l.length>(loose?300:220)||(!loose&&(l.length<10||VOL.test(l)||!/[A-Za-zА-Яа-яČĆŽŠĐčćžšđ]/.test(l))))continue;
    const f=fold(l);if(seen.has(f))continue;seen.add(f);out.push(l);
  }
  out.loose=loose;return out;
}
function findPrice(html){
  const pats=[/<meta[^>]+(?:property|name|itemprop)=["'](?:product:price:amount|og:price:amount|price)["'][^>]*content=["']([^"']+)["']/i,/<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name|itemprop)=["'](?:product:price:amount|og:price:amount|price)["']/i,/itemprop=["']price["'][^>]*content=["']([^"']+)["']/i,/"price"\s*:\s*"?(\d[\d.,]*)"?/i];
  for(const re of pats){const x=html.match(re);if(x&&parseNum(x[1])!=null){const c=html.match(/"priceCurrency"\s*:\s*"([A-Z]{3})"/)||html.match(/product:price:currency["'][^>]*content=["']([A-Z]{3})/i);return x[1]+(c?' '+c[1]:'')}}
  return null}
function autoSel(html,sel){
  const t=sel.slice(1);
  if(t==='title'){const x=html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);if(x)return dec(x[1]).replace(/\s+/g,' ').trim();throw new Error('Naslov nije pronađen')}
  if(t==='price'){const p=findPrice(html);if(p)return p;throw new Error('Cena nije pronađena automatski (sajt je promenio izgled?)')}
  throw new Error('Nepoznat automatski izbor')}

/* ---------- uslovi ---------- */
const needNum=k=>['le','lt','ge','gt','eq','between','outside','drop_pct','rise_pct','newmin'].includes(k);
const SYM={le:'≤',lt:'<',ge:'≥',gt:'>',eq:'='};
function condText(m){const k=m.kind,v=m.val,w=m.val2;
  if(SYM[k])return 'broj '+SYM[k]+' '+v;
  if(k==='between')return 'između '+v+' i '+w;if(k==='outside')return 'van opsega '+v+'–'+w;
  if(k==='drop_pct')return 'pad ≥ '+v+'% od maksimuma';if(k==='rise_pct')return 'rast ≥ '+v+'% od minimuma';
  if(k==='newmin')return 'nova najniža vrednost';if(k==='change')return 'bilo koja promena';
  if(k==='contains')return 'sadrži: '+v;if(k==='missing')return 'ne sadrži: '+v;
  return 'nove stavke'+(v?' ('+v+')':'')}
const histVals=m=>{const lim=Date.now()-30*864e5;return(m.hist||[]).filter(h=>h[0]>=lim).map(h=>h[1])};
function evalVal(m,val,prev){
  const k=m.kind;
  if(needNum(k)){
    const n=parseNum(val);if(n==null)return{err:'Vrednost nije broj: „'+String(val).slice(0,40)+'“'};
    const a=parseNum(m.val),b=parseNum(m.val2),h=histVals(m);let hit;
    switch(k){case'le':hit=n<=a;break;case'lt':hit=n<a;break;case'ge':hit=n>=a;break;case'gt':hit=n>a;break;case'eq':hit=n===a;break;
      case'between':hit=n>=Math.min(a,b)&&n<=Math.max(a,b);break;case'outside':hit=n<Math.min(a,b)||n>Math.max(a,b);break;
      case'drop_pct':{const r=h.length?Math.max(...h):null;hit=r>0&&(r-n)/r*100>=a;break}
      case'rise_pct':{const r=h.length?Math.min(...h):null;hit=r>0&&(n-r)/r*100>=a;break}
      case'newmin':hit=h.length>=2&&n<Math.min(...h);break}
    return{hit:!!hit,num:n};
  }
  if(k==='change')return{hit:prev!=null&&prev!==val};
  const has=anyKw(val,kws(m.val));return{hit:k==='contains'?has:!has};
}
function getPath(o,p){
  const re=/\[(\d+)\]|\["((?:[^"\\]|\\.)*)"\]|\.?([A-Za-z_$][\w$]*)/g;let m,cur=o,parent=null;
  while((m=re.exec(p))){parent=cur;const k=m[1]!==undefined?+m[1]:m[2]!==undefined?JSON.parse('"'+m[2]+'"'):m[3];
    if(cur==null||typeof cur!=='object'||!(k in cur))return{ok:false};cur=cur[k]}
  return{ok:true,v:cur,parent};
}

/* ---------- dohvatanje i izdvajanje ---------- */
const okTarget=h=>{try{const t=new URL(h);return /^https?:$/.test(t.protocol)&&!/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(t.hostname)&&!t.hostname.endsWith('.local')}catch(e){return false}};
const UAS=[UA,'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'];
const BLOCK=/just a moment|attention required|enable javascript and cookies|captcha|access denied|are you a robot|cf-chl|ddos protection/i;
async function bodyText(r){
  const u8=new Uint8Array((await r.arrayBuffer()).slice(0,4e6));
  let cs=((r.headers.get('content-type')||'').match(/charset=["']?([\w-]+)/i)||[])[1];
  if(!cs){const head=new TextDecoder('latin1').decode(u8.slice(0,3000));cs=(head.match(/<meta[^>]+charset=["']?([\w-]+)/i)||head.match(/encoding=["']([\w-]+)/i)||[])[1]}
  try{return new TextDecoder(cs||'utf-8').decode(u8)}catch(e){return new TextDecoder('utf-8').decode(u8)}
}
function hdrs(m,ua){
  const h={'user-agent':ua,accept:'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.9,*/*;q=0.8','accept-language':'sr,en;q=0.8','cache-control':'no-cache'};
  if(m.hdr)String(m.hdr).split('\n').forEach(l=>{const i=l.indexOf(':');if(i>0){const k=l.slice(0,i).trim().toLowerCase(),v=l.slice(i+1).trim();if(/^[a-z0-9-]+$/.test(k)&&!/^(host|content-length)$/.test(k))h[k]=v}});
  return h}
async function direct(m){
  let err;
  for(const ua of UAS){
    try{const ac=new AbortController(),t=setTimeout(()=>ac.abort(),15000);
      const r=await F(m.url,{redirect:'follow',signal:ac.signal,headers:hdrs(m,ua)});clearTimeout(t);
      const tx=await bodyText(r);
      if(r.ok&&!(tx.length<6000&&BLOCK.test(tx)))return tx;
      err=new Error(r.ok?'Sajt traži proveru (captcha/zaštita)':'HTTP '+r.status);
      if(!r.ok&&![401,403,429,503].includes(r.status))break;
    }catch(e){if(e.skipSub)throw e;err=new Error(e.name==='AbortError'?'Sajt ne odgovara (15 s)':'Veza sa sajtom nije uspela');}
  }
  throw err}
async function rendered(url,S){
  if(canRender()){
    const rr=await F('https://api.cloudflare.com/client/v4/accounts/'+ACC+'/browser-rendering/content',{method:'POST',headers:{authorization:'Bearer '+TOK,'content-type':'application/json'},body:JSON.stringify({url,gotoOptions:{waitUntil:'networkidle0',timeout:30000}})});
    const tx=await rr.text();let o;try{o=JSON.parse(tx)}catch(e){}
    if(!rr.ok)throw new Error('render HTTP '+rr.status);return o&&typeof o.result==='string'?o.result:tx;
  }
  const jk=(S&&S.set&&S.set.jinaKey)||'',h={'x-respond-with':'html','x-return-format':'html','x-no-cache':'true'};
  if(jk){h.authorization='Bearer '+jk;h['x-engine']='browser'}
  let r;for(let i=0;i<3;i++){r=await F('https://r.jina.ai/'+url,{headers:h});if(r.status!==429)break;if(i<2)await new Promise(x=>setTimeout(x,4000*(i+1)))} /* 429 = prebrz tempo: sačekaj i probaj ponovo */
  if(!r.ok)throw new Error('render HTTP '+r.status+(r.status===429?' (besplatni render je preopterećen — dodaj besplatan Jina ključ u podešavanjima)':''));return(await r.text()).slice(0,4e6)}
async function getText(m,S){
  if(m._pe)throw new Error(String(m._pe));
  if(m._p!==undefined)return String(m._p).slice(0,4e6); /* sadržaj poslat sa uređaja u Srbiji (relay) */
  if(!okTarget(m.url))throw new Error('Adresa nije dozvoljena');
  if(m.relay===true&&PROXY){try{return await timed(proxyFetch(m.url,hdrs(m,UAS[0])),30000)}catch(e){throw new Error('Srpski proxy: '+e.message)}}
  if(m.render&&m.mode!=='json')return await rendered(m.url,S);
  try{return await direct(m)}
  catch(e){
    if(e.skipSub)throw e;
    if(/captcha|zaštit|Veza sa sajtom|ne odgovara|HTTP (401|403|429|451|503)/.test(e.message)){try{return await rendered(m.url,S)}catch(e2){if(e2.skipSub)throw e2;throw new Error(e.message+' — ni render nije uspeo ('+e2.message+')')}}
    throw e}
}
const variants=s=>[...new Set([s,s.replace(/>tbody:nth-child\(\d+\)/g,''),s.replace(/^body>/,''),s.replace(/>tbody:nth-child\(\d+\)/g,'').replace(/^body>/,'')])];
async function grab(html,sel,attr){
  let f=false,b='',d=false;
  try{await new HTMLRewriter().on(sel,{element(e){if(f)return;f=true;if(attr)b=e.getAttribute(attr)||'';e.onEndTag(()=>{d=true})},text(t){if(f&&!d&&!attr)b+=t.text}}).transform(new Response(html)).text()}catch(e){return null}
  return f?dec(b).replace(/\s+/g,' ').trim():null;
}
async function extractEl(html,m){
  if(m.selector&&m.selector[0]==='@')return autoSel(html,m.selector);
  let val=null,used=null;
  for(const s of variants(m.selector)){val=await grab(html,s,m.attr);if(val!==null){used=s;break}}
  if(val===null)throw new Error('Element nije pronađen (sajt serveru izgleda drugačije ili je promenio izgled)');
  if(m.label){const i=used.lastIndexOf('>tr:nth-child');
    if(i>-1){const e=used.indexOf('>',i+1),tr=e>-1?used.slice(0,e):used,l=await grab(html,tr+'>:nth-child(1)');
      if(l!==null&&l.slice(0,60)!==m.label)throw new Error('Red u tabeli se promenio (očekivano „'+m.label+'“, nađeno „'+l.slice(0,60)+'“)')}}
  return val;
}
async function readOnce(m,S){
  const html=await getText(m,S);
  if(m.mode==='json'){
    let o;try{o=JSON.parse(html.trim())}catch(e){throw new Error('Odgovor nije JSON')}
    const r=getPath(o,m.selector);
    if(!r.ok||r.v==null||typeof r.v==='object')throw new Error('Podatak nije pronađen (izvor je promenio strukturu)');
    if(m.lk&&r.parent&&r.parent[m.lk]!==m.lv)throw new Error('Red u podacima se promenio (očekivano '+m.lk+'='+m.lv+')');
    const val=String(r.v);return Object.assign({val},evalVal(m,val,m.last));
  }
  if(m.mode==='page'){
    const L=pageLines(html,m);if(L.length<(L.loose?1:3))throw new Error('Na stranici nema čitljivog teksta (JavaScript stranica? uključi „renderuj“)');
    const old=new Set(m.seen||[]),fl=L.map(fold),sig=fl.slice().sort().join('|');
    if(m.kind==='newlines'){
      const items=m.seen?L.filter((l,i)=>!old.has(fl[i])):[],k=kws(m.val),m2=k.length?items.filter(x=>anyKw(x,k)):items;
      return{val:L.length+' stavki',hit:m2.length>0,items:m2,L,fl,sig,links:m2.length?linkMap(html,m.url):null};
    }
    const r=m.kind==='change'?{hit:m.sig!=null&&m.sig!==sig}:evalVal(m,L.join(' \n '),null);
    return Object.assign(r,{val:L.length+' stavki',L,fl,sig});
  }
  const val=await extractEl(html,m);return Object.assign({val},evalVal(m,val,m.last));
}

/* ---------- vreme, tihi sati, Telegram ---------- */
const hm=s=>{const[a,b]=String(s||'0:0').split(':');return(+a||0)*60+(+b||0)};
function local(tz){
  const mk=z=>new Intl.DateTimeFormat('en-GB',{timeZone:z,hour12:false,hour:'2-digit',minute:'2-digit',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  let p;try{p=mk(tz||'UTC')}catch(e){p=mk('UTC')}
  const g=t=>p.find(x=>x.type===t).value;
  return{min:(+g('hour')%24)*60+(+g('minute')),day:g('year')+'-'+g('month')+'-'+g('day')};
}
function quiet(s){if(!s.qOn)return false;const x=local(s.tz).min,f=hm(s.qFrom),t=hm(s.qTo);return f===t?false:f<t?(x>=f&&x<t):(x>=f||x<t)}
/* ---------- formatiranje poruka ---------- */
const esc=s=>String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escA=s=>esc(s).replace(/"/g,'&quot;');
const ago=t=>{if(!t)return'—';const s=Math.max(0,(Date.now()-t)/1000|0);if(s<60)return s+' s';if(s<3600)return(s/60|0)+' min';if(s<86400)return(s/3600|0)+' h '+(s%3600/60|0)+' min';return(s/86400|0)+' d '+(s%86400/3600|0)+' h'};
const tmf=(t,tz)=>{try{return new Date(t).toLocaleString('sr-RS',{timeZone:tz||'UTC',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}catch(e){return new Date(t).toISOString().slice(0,16)}};
const sg=n=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n));
const pc=(a,b)=>a?Math.round((b-a)/Math.abs(a)*10000)/100:null;
function delta(a,b){if(a==null||b==null||isNaN(a)||isNaN(b))return'';const d=b-a,p=pc(a,b);return(d>0?'▲ ':d<0?'▼ ':'= ')+sg(d)+(p!=null&&d?' ('+(p>0?'+':'−')+fmt(Math.abs(p))+'%)':'')}
function stats(m,days){const lim=Date.now()-days*864e5,v=(m.hist||[]).filter(h=>h[0]>=lim).map(h=>h[1]);if(!v.length)return null;return{min:Math.min(...v),max:Math.max(...v),avg:v.reduce((a,b)=>a+b,0)/v.length,n:v.length,first:v[0],last:v[v.length-1]}}
const SPK='▁▂▃▄▅▆▇█';
function spark(m,days,w){const now=Date.now(),a=now-days*864e5,h=(m.hist||[]).filter(x=>x[0]>=a);if(h.length<2)return'';
  const mn=Math.min(...h.map(x=>x[1])),mx=Math.max(...h.map(x=>x[1])),st=(now-a)/w;let o='',j=0,cur=h[0][1];
  for(let i=0;i<w;i++){const e=a+(i+1)*st;while(j<h.length&&h[j][0]<=e){cur=h[j][1];j++}o+=SPK[mx===mn?3:Math.round((cur-mn)/(mx-mn)*7)]}return o}
function gapText(m,n){const a=parseNum(m.val),b=parseNum(m.val2),k=m.kind;if(n==null||a==null)return'';
  if(k==='le'||k==='lt'){const d=a-n;return d>=0?'ispod praga za '+fmt(d):'iznad praga za '+fmt(-d)}
  if(k==='ge'||k==='gt'){const d=n-a;return d>=0?'iznad praga za '+fmt(d):'ispod praga za '+fmt(-d)}
  if(k==='between'&&b!=null)return(n>=Math.min(a,b)&&n<=Math.max(a,b))?'unutar opsega':'van opsega';return''}
const host=u=>{try{return new URL(u).hostname.replace(/^www\./,'')}catch(e){return u}};
const link=m=>'🔗 <a href="'+escA(m.url)+'">'+esc(host(m.url))+'</a>';
const uptime=m=>m.n?Math.round((1-(m.nf||0)/m.n)*1000)/10:null;
const muted=S=>(S.set.muteUntil||0)>Date.now();
const kb=m=>{const id=String(m.id);if(id.length>40)return{inline_keyboard:[[{text:'🔗 Otvori sajt',url:m.url}]]};
  return{inline_keyboard:[[{text:'🔗 Otvori sajt',url:m.url},{text:'ℹ️ Detalji',callback_data:'inf:'+id}],[{text:'📈 Istorija',callback_data:'his:'+id},{text:'🔄 Proveri sad',callback_data:'chk:'+id}],[{text:m.on===false?'▶ Nastavi':'⏸ Pauziraj',callback_data:'pz:'+id},{text:'🔕 Utišaj 1 h',callback_data:'mt:1'}]]}};
function brief(m,S){
  const n=parseNum(m.last),ch=m.chg||[],lc=ch[ch.length-1],pn=lc?parseNum(lc.a):null,st=m.on===false?'⏸':m.err?'⚠️':m.hit?'✅':'▫️';
  let t=st+' <b>'+esc(m.name)+'</b>\n';
  t+=m.mode==='page'?'   📄 '+esc(m.last||'—'):'   💰 <b>'+esc(m.last==null?'—':m.last)+'</b>'+(lc&&pn!=null&&n!=null?'  '+delta(pn,n):'');
  const g=gapText(m,n);t+='\n   🎯 '+esc(condText(m))+(g?' · '+g:'')+'\n';
  const s1=stats(m,1);t+='   🕒 pre '+ago(m.t)+(s1&&s1.n>1?' · 24 h: '+fmt(s1.min)+'–'+fmt(s1.max):'');
  if(m.err)t+='\n   ❗ '+esc(String(m.err).slice(0,100));return t}
function infoHtml(m,S){
  const tz=S.set.tz,ch=m.chg||[],lc=ch[ch.length-1],up=uptime(m),now=Date.now();
  let t=brief(m,S)+'\n\n';
  const row=(l,d)=>{const s=stats(m,d);return s&&s.n>1?'   '+l+': min '+fmt(s.min)+' · max '+fmt(s.max)+' · ⌀ '+fmt(s.avg)+' ('+s.n+' mer.)\n':''};
  const st=row('24 h',1)+row('7 d',7)+row('30 d',30);if(st)t+='📊 <b>Statistika</b>\n'+st;
  const sp=spark(m,7,28);if(sp)t+='📈 7 d  <code>'+sp+'</code>\n';
  t+='🔁 Promena: 24 h '+ch.filter(c=>c.t>=now-864e5).length+' · 7 d '+ch.filter(c=>c.t>=now-7*864e5).length+(lc?' · poslednja pre '+ago(lc.t)+' ('+esc(lc.a)+' → '+esc(lc.b)+')':'')+'\n';
  if(m.mode==='page'&&m.news&&m.news.length)t+='🆕 Poslednje stavke:\n'+m.news.slice(0,5).map(x=>'• '+esc(x.x.slice(0,100))).join('\n')+'\n';
  t+='🧪 Provera: '+(m.n||0)+' ukupno'+(up!=null?' · uspešnost '+fmt(up)+'%':'')+(m.nf?' · neuspešnih '+m.nf:'')+'\n';
  if(m.cat||m.own)t+='🗂 '+(m.cat?'📁 '+esc(m.cat):'')+(m.own?' · 👤 '+esc(m.own):'')+'\n';
  t+='⏱ Interval '+m.iv+' min · '+({el:'element',json:'JSON',page:'cela stranica'}[m.mode]||m.mode)+(m.render?' · render':'')+(m.relay?' · 🇷🇸 relay':'')+'\n';
  if(m.okT)t+='✔️ Poslednja uspešna: pre '+ago(m.okT)+'\n';
  if(m.created)t+='🗓 Praćeno od '+tmf(m.created,tz)+'\n';
  return t+link(m)}
function alertMsg(S,m,r,prev){
  const n=r.num,pn=parseNum(prev||''),h=stats(m,30),g=gapText(m,n);
  let t='<b>✅ '+esc(m.name)+'</b> — uslov ispunjen\n💰 <b>'+esc(r.val)+'</b>'+(prev!=null&&prev!==r.val&&m.mode!=='page'?'   (bilo '+esc(prev)+(pn!=null&&n!=null?', '+delta(pn,n):'')+')':'')+'\n🎯 '+esc(condText(m))+(g?' · '+g:'')+'\n';
  if(h&&h.n>1)t+='📊 30 d: min '+fmt(h.min)+' · max '+fmt(h.max)+' · ⌀ '+fmt(h.avg)+'\n';
  const sp=spark(m,7,22);if(sp)t+='📈 7 d  <code>'+sp+'</code>\n';
  return t+'🕒 '+tmf(Date.now(),S.set.tz)+' · provera #'+(m.n||0)+'\n'+link(m)}
function linkMap(html,base){const mp=new Map();
  if(isFeed(html.trimStart())){const re2=/<(item|entry)[\s>][\s\S]*?<\/\1>/gi;let b;while((b=re2.exec(html))){const tt=(b[0].match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1],lk=(b[0].match(/<link[^>]*href=["']([^"']+)["']/i)||b[0].match(/<link[^>]*>([^<\s]+)<\/link>/i)||[])[1];if(tt&&lk){try{mp.set(fold(dec(tt.replace(/<!\[CDATA\[|\]\]>/g,'')).replace(/<[^>]*>/g,' ').trim()),new URL(dec(lk),base).href)}catch(e){}}}return mp}
  const re=/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi;let x,n=0;
  while((x=re.exec(html))&&n++<3000){const t=dec(x[2].replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();if(t.length<5)continue;let u;try{u=new URL(dec(x[1]),base).href}catch(e){continue}if(!/^https?:/.test(u))continue;const f=fold(t);if(!mp.has(f))mp.set(f,u)}return mp}
function linkFor(mp,l){if(!mp)return null;const f=fold(l);if(mp.has(f))return mp.get(f);for(const[k,v]of mp)if(k.length>=12&&(f.includes(k)||k.includes(f)))return v;return null}

/* ---------- Telegram ---------- */
async function tgRaw(S,method,body){try{SUB++;const r=await fetch('https://api.telegram.org/bot'+S.set.tgT+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});return await r.json()}catch(e){return{ok:false,description:String(e.message||e)}}}
async function tg(S,text,silent,markup){
  if(!S.set.tgT||!S.set.tgC)return false;
  const b={chat_id:S.set.tgC,text:text.slice(0,4000),parse_mode:'HTML',disable_notification:!!silent,disable_web_page_preview:true};if(markup)b.reply_markup=markup;
  let j=await tgRaw(S,'sendMessage',b);
  if(!j.ok&&/parse|entit/i.test(j.description||'')){b.parse_mode=undefined;b.text=text.replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').slice(0,4000);j=await tgRaw(S,'sendMessage',b)}
  S.tgErr=j.ok?'':(j.description||'greška');return!!j.ok}
function splitLong(text){
  const parts=[];let cur='';for(const p of text.split('\n\n')){if(cur&&(cur+'\n\n'+p).length>3800){parts.push(cur);cur=p}else cur=cur?cur+'\n\n'+p:p}if(cur)parts.push(cur);return parts}
async function tgLong(S,text,silent,markup){
  const parts=splitLong(text);
  let ok=true;for(let i=0;i<parts.length;i++)ok=(await tg(S,parts[i],silent,i===parts.length-1?markup:undefined))&&ok;return ok}
/* Poruke se najpre stavljaju u red (S.q) i šalju TEK POSLE uspešnog upisa stanja:
   ako upis ne uspe (npr. KV kvota), alarm se ne šalje u krug svakog minuta. */
async function notify(S,m,html,markup,silent,ty){
  if(m.tg===false||muted(S))return;(S.q=S.q||[]).push({text:html,silent:!!silent||quiet(S.set),markup,ty:ty||'info'});const al=S.al=S.al||[];al.push({i:Date.now()+'-'+al.length,t:Date.now(),ty:ty||'info',n:m.name||'Web Radar',b:plain(html).slice(0,300),m:m.id});while(al.length>30)al.shift()}
/* ---------- dodatni kanali (opciono): ntfy push + WhatsApp (CallMeBot) ---------- */
const hasTg=s=>!!(s.tgT&&s.tgC);
const xOn=s=>!!((s.ntOn&&s.ntTopic)||(s.waOn&&s.waPhone&&s.waKey));
const plain=h=>String(h||'').replace(/<[^>]+>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();
function xWant(s,ty){return ty==='hit'||(ty==='dg'?!!s.xDg:s.xMode==='all')}
async function xSend(S,text,silent){
  const s=S.set,t=plain(text);let ok=true,err='';
  if(s.ntOn&&s.ntTopic){try{SUB++;
    const srv=/^https:\/\/[\w.-]+(:\d+)?$/.test(s.ntSrv||'')?s.ntSrv:'https://ntfy.sh';
    const r=await fetch(srv+'/'+encodeURIComponent(s.ntTopic),{method:'POST',body:t.slice(0,3800),headers:{Title:'Web Radar',Priority:silent?'2':'4',Tags:'satellite'}});
    if(!r.ok){ok=false;err='ntfy '+r.status}}catch(e){ok=false;err='ntfy '+e.message}}
  if(s.waOn&&s.waPhone&&s.waKey){try{SUB++;
    const r=await fetch('https://api.callmebot.com/whatsapp.php?phone='+encodeURIComponent(String(s.waPhone).replace(/[^\d+]/g,''))+'&text='+encodeURIComponent(t.slice(0,900))+'&apikey='+encodeURIComponent(s.waKey));
    if(!r.ok){ok=false;err=(err?err+'; ':'')+'WhatsApp '+r.status}}catch(e){ok=false;err=(err?err+'; ':'')+'WhatsApp '+e.message}}
  S.xErr=ok?'':err;return ok}
async function deliver(S){
  const q=S.q||[];S.q=[];let ch=await flushOut(S);
  for(const it of q){if(xOn(S.set)&&xWant(S.set,it.ty))await xSend(S,it.text,it.silent);
    if(hasTg(S.set)&&!(await tg(S,it.text,it.silent,it.markup))){S.out=S.out||[];S.out.push({t:Date.now(),text:it.text,silent:it.silent,markup:it.markup,n:1});while(S.out.length>20)S.out.shift();ch=true}}
  return ch}
async function flushOut(S){
  const q=S.out;if(!q||!q.length||!hasTg(S.set))return false;let ch=false;
  while(q.length){const it=q[0];if(Date.now()-it.t>864e5||it.n>=40){q.shift();ch=true;continue}
    if(await tg(S,it.text,it.silent,it.markup)){q.shift();ch=true}else{it.n++;ch=true;break}}
  return ch}
const lg=(m,S,s)=>{m.log=(m.log||[]).concat([tmf(Date.now(),S.set.tz)+' '+s]).slice(-10)};

/* ---------- provera jednog praćenja ---------- */
async function arm(S,m,r,prev,now){
  if(r.hit&&m.armed!==false){m.armed=false;m.alertT=now;lg(m,S,'ALARM '+r.val);await notify(S,m,alertMsg(S,m,r,prev),kb(m),false,'hit')}
  else if(!r.hit){if(m.armed===false&&m.clr!==false&&m.kind!=='change')await notify(S,m,'ℹ️ <b>'+esc(m.name)+'</b> — uslov više nije ispunjen\n💰 '+esc(r.val)+' · '+esc(condText(m))+'\n'+link(m),kb(m),true);m.armed=true}
  else if(m.rep>0&&now-(m.alertT||0)>=m.rep*60000){m.alertT=now;await notify(S,m,'⏰ <b>Podsetnik: '+esc(m.name)+'</b>\n💰 '+esc(r.val)+' · uslov je i dalje ispunjen ('+esc(condText(m))+')\n'+link(m),kb(m))}
}
/* Verzije stranice (poređenje staro → novo, kao u Web Alert-u): poslednjih 6 verzija po praćenju u KV ključu v:<id> */
const VK=id=>'v:'+id;
async function loadVers(env,id){try{SUB++;const t=await env.RADAR.get(VK(id));return t?JSON.parse(t):{v:[]}}catch(e){return{v:[]}}}
async function saveVersion(env,m,L,now){
  const d=await loadVers(env,m.id),txt=L.join('\n').slice(0,60000),last=d.v[d.v.length-1];
  if(last&&last.x===txt)return{prev:null};
  d.v.push({t:now,x:txt});while(d.v.length>6)d.v.shift();
  SUB++;await env.RADAR.put(VK(m.id),JSON.stringify(d));return{prev:last?last.x:null}}
function diffLines(a,b){const A=a.split('\n'),B=b.split('\n'),sa=new Set(A.map(fold)),sb=new Set(B.map(fold));return{removed:A.filter(x=>!sb.has(fold(x))),added:B.filter(x=>!sa.has(fold(x)))}}
function diffHtml(m,d,ta,tb,S){
  const sh=(a,sym)=>a.slice(0,8).map(x=>sym+' '+esc(x.slice(0,160))).join('\n')+(a.length>8?'\n… i još '+(a.length-8):'');
  return '🔍 <b>'+esc(m.name)+'</b> — šta se promenilo\n\n'+(d.removed.length?'<b>Uklonjeno</b>\n'+sh(d.removed,'➖')+'\n\n':'')+(d.added.length?'<b>Dodato</b>\n'+sh(d.added,'➕')+'\n\n':'')+(d.removed.length||d.added.length?'':'Nema razlike u tekstu (promenio se samo redosled).\n\n')+'🕒 '+tmf(ta,S.set.tz)+' → '+tmf(tb,S.set.tz)+'\n'+link(m)}
async function check(m,S){
  let skip=false;
  try{
    const r=await timed(readOnce(m,S),45000);if(r.err)throw new Error(r.err);
    const prev=m.last,pn=parseNum(prev||'');
    if(m.mode!=='page'&&r.num!=null&&pn&&Math.abs(r.num-pn)/Math.abs(pn)>.5){
      const r2=await timed(readOnce(m,S),45000);if(r2.err||r2.val!==r.val)throw new Error('Nestabilna vrednost ('+r.val+' / '+(r2.val||'?')+'), preskačem');
    }
    const now=Date.now(),was=m.errAlert,down=m.errT;
    m.err=null;m.fails=0;m.n=(m.n||0)+1;m.okT=now;m.errT=null;m.errAlert=false;
    if(was)await notify(S,m,'✅ <b>'+esc(m.name)+'</b> — ponovo radi\n⏱ Bio nedostupan oko '+ago(down)+'\n💰 '+esc(r.val)+'\n'+link(m),kb(m));
    if(prev!=null&&prev!==r.val){const c=m.chg||(m.chg=[]);c.push({t:now,a:String(prev).slice(0,80),b:String(r.val).slice(0,80)});while(c.length>300)c.shift()}
    m.last=r.val;m.hit=!!r.hit;
    if(m.mode==='page'){
      const had=!!m.seen,sigPrev=m.sig;m.sig=r.sig;m._hit=!!r.hit;if(sigPrev!==r.sig||!m.vOK)m._snap=r.L;
      m.seen=r.fl.concat(m.seen||[]).filter((x,i,a)=>a.indexOf(x)===i).slice(0,800);
      if(r.items&&r.items.length&&had){
        m.news=r.items.map(x=>({t:now,x})).concat(m.news||[]).slice(0,30);lg(m,S,r.items.length+' novih');
        const ln=r.items.slice(0,10).map((x,i)=>{const u=linkFor(r.links,x),tx=esc(x.slice(0,140));return(i+1)+'. '+(u?'<a href="'+escA(u)+'">'+tx+'</a>':tx)});
        await notify(S,m,'🆕 <b>'+esc(m.name)+'</b> — '+r.items.length+(r.items.length===1?' nova stavka':' nove stavke')+'\n\n'+ln.join('\n')+(r.items.length>10?'\n… i još '+(r.items.length-10):'')+'\n\n📄 Na stranici sada: '+r.L.length+' stavki · ukupno viđeno '+m.seen.length+'\n🕒 '+tmf(now,S.set.tz)+'\n'+link(m),kb(m));
        m.alertT=now;
      }else if(m.kind!=='newlines'){await arm(S,m,r,prev,now)}
    }else{
      if(r.num!=null){const h=m.hist||(m.hist=[]),l=h[h.length-1];
        if(!l||l[1]!==r.num||now-l[0]>=30*60000)h.push([now,r.num]);
        const lim=now-365*864e5;while(h.length>2500||(h.length&&h[0][0]<lim))h.shift()}
      await arm(S,m,r,prev,now);
    }
  }catch(e){
    if(e&&e.skipSub){skip=true;return}
    m.fails=(m.fails||0)+1;m.n=(m.n||0)+1;m.nf=(m.nf||0)+1;m.err=e.message;if(!m.errT)m.errT=Date.now();
    if(m.fails===3){m.errAlert=true;await notify(S,m,'⚠️ <b>'+esc(m.name)+'</b> — provera ne uspeva\n❗ '+esc(e.message)+'\n🔁 '+m.fails+' uzastopna neuspeha'+(m.okT?' · poslednja uspešna pre '+ago(m.okT):'')+'\n'+link(m),kb(m))}
  }finally{if(!skip)m.t=Date.now()}
}

/* ---------- stanje (KV) ---------- */
async function load(env){
  if(!env.RADAR)throw new Error('KV nije povezan: dodaj vezivanje (binding) sa imenom RADAR');
  SUB++;const t=await env.RADAR.get('st');let st={};try{st=t?JSON.parse(t):{}}catch(e){}
  st.mons=st.mons||[];st.set=st.set||{};st.out=st.out||[];return st;
}
const save=(env,st)=>{const d=new Date().toISOString().slice(0,10),w=st.wd&&st.wd.d===d?st.wd:{d,n:0};w.n++;st.wd=w;SUB++;return env.RADAR.put('st',JSON.stringify(st))};
const cs=m=>[m.url,m.mode,m.selector,m.attr,m.lk,m.lv,m.render,m.ign,m.igd,m.hdr].join('|');
const ks=m=>[m.kind,m.val,m.val2].join('|');
async function commit(env,st,done){
  const f=await load(env),by=new Map(f.mons.map(x=>[x.id,x]));
  for(const m of done){const x=by.get(m.id);if(x&&cs(x)===cs(m))for(const k of RT)if(m[k]!==undefined)x[k]=m[k];else delete x[k]}
  f.out=st.out;f.dgDay=st.dgDay;f.tgErr=st.tgErr;f.run=Date.now();
  const w=f.wd;if(w&&w.d===new Date().toISOString().slice(0,10)&&w.n>=800&&!w.warn){w.warn=true;(st.q=st.q||[]).push({text:'⚠️ <b>Web Radar</b>: iskorišćeno je preko 80% dnevne KV kvote upisa (1000 na besplatnom planu). Povećaj intervale praćenja (min. 5 min) ili pređi na Workers Paid, inače provere staju do ponoći (UTC).',silent:false})}
  await save(env,f);return f;
}
async function runDue(env,ids,force,pushed){
  const st=await load(env),now=Date.now();pushed=pushed||{};
  let due=st.mons.filter(m=>{
    if(m.cloud===false)return false;
    if(m.relay===true&&!PROXY)return pushed[m.id]!==undefined; /* relay: proverava se samo kad uređaj u Srbiji pošalje sadržaj */
    return ids?ids.includes(m.id):m.on!==false&&(force||now-(m.t||0)>=m.iv*60000-5000)});
  due.sort((a,b)=>(a.t||0)-(b.t||0));due=due.slice(0,25);
  due.forEach(m=>{if(m.relay===true){const x=pushed[m.id];if(x&&x.err)m._pe=x.err;else m._p=x&&x.body!=null?x.body:''}});
  const ran=[],t0=Date.now();
  for(let i=0;i<due.length;i+=5){
    if(i>0&&(SUB>LIM-15||Date.now()-t0>35000))break; /* ostatak ide u sledećem minutu (najstariji prvi) */
    const b=due.slice(i,i+5);ran.push(...b);await Promise.all(b.map(m=>check(m,st)));
  }
  for(const m of ran){if(m._snap){const L=m._snap,hit=m._hit;
    try{const sv=await saveVersion(env,m,L,Date.now());m.vOK=true;
      if(sv.prev!=null&&hit&&m.kind!=='newlines'){const d=diffLines(sv.prev,L.join('\n'));if(d.removed.length||d.added.length)await notify(st,m,diffHtml(m,d,m.t||Date.now(),Date.now(),st),kb(m),false,'hit')}
    }catch(e){console.error('verzija',e&&e.message||e)}}
    delete m._snap;delete m._hit}
  due.forEach(m=>{delete m._p;delete m._pe;if(m.relay===true&&ran.includes(m)&&!m.err)m.stale=false});
  /* relay uređaj dugo nije javio sadržaj → upozorenje (jednom) */
  if(!ids&&!PROXY)for(const m of st.mons){if(m.relay===true&&m.on!==false&&m.t>0&&!m.stale&&now-m.t>Math.max(m.iv*2,720)*60000){m.stale=true;ran.push(m);await notify(st,m,'⚠️ <b>'+esc(m.name)+'</b>: uređaj u Srbiji (relay) već dugo nije javio sadržaj. Proveri da li radi skripta (relay.py).')}}
  const dg=await digest(st);
  let f=st;
  if(ran.length||dg)f=await commit(env,st,ran);
  if(st.out.length||(st.q&&st.q.length)){
    const tgE=st.tgErr;let ch=false;try{ch=await deliver(st)}catch(e){console.error('deliver',e)}
    if(ch||st.tgErr!==tgE){try{const g=await load(env);g.out=st.out;g.tgErr=st.tgErr;await save(env,g);f=g}catch(e){console.error('save-out',e)}}
  }
  return f;
}
function statusHtml(S){
  if(!S.mons.length)return'Nema praćenja.';
  const on=S.mons.filter(m=>m.on!==false);
  return'📊 <b>Web Radar</b> · '+tmf(Date.now(),S.set.tz)+'\n✅ '+on.filter(m=>m.hit).length+' ispunjeno · ⚠️ '+on.filter(m=>m.err).length+' grešaka · ⏸ '+(S.mons.length-on.length)+' pauza'+(muted(S)?'\n🔕 utišano do '+tmf(S.set.muteUntil,S.set.tz):'')+'\n\n'+S.mons.map((m,i)=>(i+1)+'. '+brief(m,S)).join('\n\n')}
function recentHtml(S,hrs){
  const lim=Date.now()-hrs*36e5,o=[];for(const m of S.mons)for(const c of m.chg||[])if(c.t>=lim)o.push([c.t,m,c]);o.sort((a,b)=>b[0]-a[0]);
  if(!o.length)return'🕘 Nema promena u poslednjih '+hrs+' h.';
  return'🕘 <b>Promene u poslednjih '+hrs+' h</b> ('+o.length+')\n\n'+o.slice(0,25).map(([t,m,c])=>'• '+tmf(t,S.set.tz)+' <b>'+esc(m.name)+'</b>\n   '+esc(c.a)+' → '+esc(c.b)+(m.mode!=='page'?'  '+delta(parseNum(c.a),parseNum(c.b)):'')).join('\n')+(o.length>25?'\n… i još '+(o.length-25):'')}
function topHtml(S){
  const mv=[];for(const m of S.mons){const s=stats(m,7);if(s&&s.n>1&&s.first)mv.push([m,pc(s.first,s.last),s])}
  if(!mv.length)return'📈 Nema brojčanih praćenja sa istorijom.';mv.sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
  return'📈 <b>Kretanje u 7 dana</b>\n\n'+mv.slice(0,10).map(([m,p,s])=>(p>0?'▲':p<0?'▼':'=')+' <b>'+esc(m.name)+'</b>  '+(p>0?'+':p<0?'−':'')+fmt(Math.abs(p))+'%\n   '+fmt(s.first)+' → '+fmt(s.last)+' · min '+fmt(s.min)+' · max '+fmt(s.max)).join('\n\n')}
function errHtml(S){
  const b=S.mons.filter(m=>m.err&&m.on!==false);if(!b.length)return'✅ Nema grešaka — sva praćenja rade.';
  return'⚠️ <b>Praćenja sa greškom</b> ('+b.length+')\n\n'+b.map(m=>'<b>'+esc(m.name)+'</b>\n   ❗ '+esc(String(m.err).slice(0,120))+'\n   🔁 '+(m.fails||0)+' neuspeha'+(m.errT?' · od pre '+ago(m.errT):'')+(m.okT?' · poslednja uspešna pre '+ago(m.okT):'')).join('\n\n')}
function digestHtml(S){return'🧾 <b>Dnevni izveštaj</b>\n\n'+statusHtml(S)+'\n\n'+recentHtml(S,24)+(S.mons.some(m=>m.err&&m.on!==false)?'\n\n'+errHtml(S):'')}
async function digest(S){
  const s=S.set;if(!s.dgOn||!(hasTg(s)||xOn(s)))return false;
  const l=local(s.tz);if(S.dgDay===l.day||l.min<hm(s.dgAt))return false;
  S.dgDay=l.day;splitLong(digestHtml(S)).forEach(p=>(S.q=S.q||[]).push({text:p,silent:true,ty:'dg'}));return true;
}
async function sync(env,body){
  const st=await load(env),old=new Map(st.mons.map(m=>[m.id,m])),mons=[];
  const del=new Set(st.del||[]);
  for(const c of body.mons||[]){
    if(!c.id||!c.url||!okTarget(c.url)||del.has(c.id))continue;
    const o=old.get(c.id),n={};CFG.forEach(k=>{if(c[k]!==undefined)n[k]=c[k]});n.cloud=true;
    if(o){if(n.relay===undefined&&o.relay!==undefined)n.relay=o.relay;RT.forEach(k=>{if(o[k]!==undefined)n[k]=o[k]});
      if(o.src==='tg'){n.src='tg';n.ack=true}
      if(o.cfgT&&o.cfgT>(c.cfgT||0))['kind','val','val2','iv','rep','name','cat','own','relay','cfgT'].forEach(k=>{if(o[k]!==undefined)n[k]=o[k]});
      if(cs(o)!==cs(n))RT.forEach(k=>delete n[k]);else if(ks(o)!==ks(n)){n.armed=true;n.hit=false}}
    else{['hist','chg','armed','hit'].forEach(k=>{if(c[k]!==undefined)n[k]=c[k]});if(n.mode!=='page'&&c.last!==undefined)n.last=c.last}
    mons.push(n);
  }
  for(const o of st.mons)if(o.src==='tg'&&!o.ack&&!del.has(o.id)&&!mons.some(x=>x.id===o.id))mons.push(o);
  const bs=Object.assign({},body.set||{});if((st.set.muT||0)>(bs.muT||0)){bs.muteUntil=st.set.muteUntil;bs.muT=st.set.muT}
  st.mons=mons;st.set=bs;st.h=body.h||'';
  await save(env,st);return mons.length;
}

/* ---------- dodavanje sajta preko Telegrama ---------- */
const URLRE=/^(?:https?:\/\/)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:[:/?#]\S*)?$/i;
function parseAdd(text){
  const tok=String(text).replace(/^\/dodaj(@\w+)?\s*/i,'').trim().split(/\s+/);if(!tok[0]||!URLRE.test(tok[0]))return null;
  let iv=15,ivSet=false;const cat=[];
  for(const x of tok.slice(1)){if(!ivSet&&!cat.length&&/^\d{1,4}$/.test(x)){iv=Math.min(1440,Math.max(1,+x));ivSet=true}else cat.push(x)}
  return{url:/^https?:\/\//i.test(tok[0])?tok[0]:'https://'+tok[0],iv,cat:cat.join(' ')}}
function detect(html,url){
  const t=html.trimStart(),ti=(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1],nm=ti?dec(ti).replace(/\s+/g,' ').trim().slice(0,50):host(url);
  if(isFeed(t)){const ft=(t.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1];return{mode:'page',kind:'newlines',name:ft?dec(ft.replace(/<!\[CDATA\[|\]\]>/g,'')).trim().slice(0,50):host(url),cat:'Vesti',why:'📰 Prepoznat je RSS/Atom feed — javljam svaku novu objavu.'}}
  if(/^[\[{]/.test(t)){try{JSON.parse(t);return{mode:'page',kind:'change',name:host(url)+' (API)',cat:'API',why:'🧩 Prepoznat je JSON — javljam svaku promenu vrednosti.'}}catch(e){}}
  const pr=findPrice(html);if(pr)return{mode:'el',selector:'@price',kind:'change',name:nm,cat:'Cene',why:'💰 Prepoznata je cena proizvoda ('+esc(pr)+') — javljam svaku promenu cene.'};
  const n=linkMap(html,url).size;
  return n>=15?{mode:'page',kind:'newlines',name:nm,cat:'Stranice',why:'📄 Prepoznata je lista ('+n+' linkova) — javljam nove stavke.'}:{mode:'page',kind:'change',name:nm,cat:'Stranice',why:'📄 Obična stranica — javljam svaku promenu sadržaja.'}}
const addKb=m=>({inline_keyboard:[
  m.mode==='el'?[{text:'🔁 Svaka promena',callback_data:'kd:'+m.id+':change'},{text:'📉 Pad cene ≥ 5%',callback_data:'kd:'+m.id+':drop_pct'}]:[{text:'🔁 Svaka promena',callback_data:'kd:'+m.id+':change'},{text:'🆕 Samo nove stavke',callback_data:'kd:'+m.id+':newlines'}],
  [{text:'⏱ 5 min',callback_data:'iv:'+m.id+':5'},{text:'⏱ 15 min',callback_data:'iv:'+m.id+':15'},{text:'⏱ 60 min',callback_data:'iv:'+m.id+':60'}],
  [{text:'🔗 Otvori sajt',url:m.url},{text:'🗑 Ukloni',callback_data:'rm:'+m.id}]]});
async function addSite(env,a){
  let st=await load(env);const say=(t,k)=>tgLong(st,t,false,k);
  if(!okTarget(a.url))return say('❌ Ta adresa nije dozvoljena.');
  if(st.mons.length>=60)return say('❌ Dostignut je limit od 60 praćenja na Cloudflare-u.');
  const dup=st.mons.find(x=>x.url===a.url);if(dup)return say('ℹ️ Već pratiš ovaj sajt kao <b>'+esc(dup.name)+'</b>.',kb(dup));
  await tg(st,'🔎 Analiziram <b>'+esc(host(a.url))+'</b> …',true);
  let html;try{html=await getText({url:a.url,mode:'page'},st)}catch(e){return say('❌ Ne mogu da otvorim sajt: '+esc(e.message)+'\n\nAko sajt blokira inostranstvo, dodaj ga ovako: <code>/srbija '+esc(a.url)+'</code> (čita ga uređaj u Srbiji).\n\nSajt možda blokira automatske provere. Pokušaj preko aplikacije sa uključenim „renderuj“.')}
  const d=detect(html,a.url),id='tg'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  st=await load(env);
  st.mons.push({id,name:d.name,mode:d.mode,url:a.url,selector:d.selector||'',kind:d.kind,val:'',val2:'',iv:a.iv,rep:0,tg:true,on:true,cloud:true,created:Date.now(),cat:a.cat||d.cat,own:'',src:'tg'});
  await save(env,st);st=await runDue(env,[id],true);
  const x=st.mons.find(y=>y.id===id);if(!x)return;
  return say('➕ <b>Dodato praćenje</b>\n'+d.why+'\n\n'+infoHtml(x,st)+'\n\n<i>Izmene: /kat '+(st.mons.indexOf(x)+1)+' Naziv · /ime · /interval · /ukloni</i>',addKb(x))}

/* ---------- Telegram komande ---------- */
const MENU={keyboard:[['🏠 Meni','📊 Status','🔄 Proveri sve'],['📋 Lista','🕘 Zadnje','📈 Top'],['⚠️ Greške','🧾 Izveštaj'],['⏸ Pauza','▶ Nastavi','❓ Pomoć']],resize_keyboard:true,is_persistent:true};
const KEYMAP={'meni':'meni','status':'status','proveri sve':'proveri','lista':'lista','zadnje':'zadnje','top':'top','greške':'greske','izveštaj':'izvestaj','pauza':'pauza','nastavi':'nastavi','pomoć':'pomoc'};
const COMMANDS=[['meni','🏠 Glavni meni sa dugmadima'],['danas','Šta se promenilo u poslednja 24 h'],['tastatura','Prikaži donju tastaturu'],['dodaj','Dodaj sajt na praćenje: /dodaj link [min] [kategorija]'],['srbija','Sajt koji blokira inostranstvo: /srbija link ili /srbija 2'],['promena','Šta se promenilo na stranici: /promena 2'],['verzije','Sačuvane verzije stranice: /verzije 2'],['kat','Kategorija: /kat 2 Cene'],['pripada','Pripadnost: /pripada 2 Firma'],['ime','Preimenuj: /ime 2 Novi naziv'],['ukloni','Ukloni praćenje: /ukloni 2'],['grupe','Kategorije i pripadnost'],['status','Trenutne vrednosti svih praćenja'],['lista','Numerisana lista praćenja'],['info','Svi detalji jednog praćenja: /info 2'],['istorija','Poslednje promene: /istorija 2'],['grafik','Grafikon kretanja: /grafik 2 14'],['proveri','Proveri odmah: /proveri ili /proveri 2'],['zadnje','Promene u poslednjih 24 h: /zadnje 48'],['top','Najveći pad i rast u 7 dana'],['greske','Praćenja sa greškom'],['izvestaj','Izveštaj odmah'],['pauza','Pauziraj sve ili jedno: /pauza 2'],['nastavi','Nastavi sve ili jedno: /nastavi 2'],['utisaj','Utišaj obaveštenja: /utisaj 3 (sati)'],['glasno','Uključi obaveštenja'],['interval','Promeni interval: /interval 2 15'],['prag','Promeni prag: /prag 2 117.5'],['meni','Prikaži tastaturu'],['pomoc','Spisak komandi']];
const helpHtml=()=>'<b>➕ Pošalji mi bilo koji link</b> (ili <code>/dodaj link 30 Cene</code>) i odmah počinjem da ga pratim.\n\n<b>Komande</b>\n🗂 /grupe · /kat 2 Cene · /pripada 2 Firma · /ime 2 Naziv · /ukloni 2\n📊 /status — sve vrednosti\n📋 /lista — numerisana lista\nℹ️ /info 2 — svi detalji\n📈 /grafik 2 14 — grafikon (dana)\n🔁 /istorija 2 — poslednje promene\n🔄 /proveri [2] — provera odmah\n🕘 /zadnje [sati] — promene\n🏆 /top — najveći pad i rast\n⚠️ /greske — greške\n🧾 /izvestaj — izveštaj\n⏸ /pauza [2] · ▶ /nastavi [2]\n🔕 /utisaj 3 · 🔔 /glasno\n⏱ /interval 2 15 · 🎯 /prag 2 117.5\n\nBroj praćenja je iz /lista (ili deo imena).';
function pick(st,a){if(a==null||a==='')return st.mons.length===1?st.mons[0]:null;a=String(a);const ex=st.mons.find(m=>String(m.id)===a);if(ex)return ex;if(/^\d+$/.test(a))return st.mons[+a-1]||null;const f=fold(a);return st.mons.find(m=>fold(m.name).includes(f))||null}
async function handle(env,cmd,arg){
  let st=await load(env);const T=String(arg||'').trim().split(/\s+/).filter(Boolean),m=pick(st,T[0]),say=(t,k,s)=>tgLong(st,t,!!s,k);
  const need=()=>say('❓ Koje praćenje? Pošalji broj iz /lista, npr. <code>/'+cmd+' 2</code>'),nf=()=>say('❓ Ne nalazim to praćenje. Pogledaj /lista.');
  const one=T.length&&!m;
  switch(cmd){
    case'start':await say('👋 <b>Web Radar je povezan.</b>\nDonja tastatura je uključena. Pošalji link, komandu ili pitaj običnim rečima.',MENU,true);return hubSend(st);
    case'dodaj':{const a=parseAdd('/dodaj '+arg);return a?addSite(env,a):say('Upotreba: <code>/dodaj https://sajt.rs 30 Cene</code>\n(30 = provera na svakih 30 min, „Cene“ = kategorija; oboje je opciono). Možeš da pošalješ i samo link.')}
    case'promena':case'verzije':{
      if(!m)return T.length?nf():need();const d=await loadVers(env,m.id);
      if(!d.v.length)return say('ℹ️ Za <b>'+esc(m.name)+'</b> još nema sačuvanih verzija (imaju ih samo praćenja cele stranice).');
      if(cmd==='verzije')return say('🗂 <b>Verzije: '+esc(m.name)+'</b>\n'+d.v.map((x,i)=>(i+1)+'. '+tmf(x.t,st.set.tz)+' · '+x.x.split('\n').length+' redova').join('\n')+'\n\nPoređenje poslednje dve: <code>/promena '+(st.mons.indexOf(m)+1)+'</code>');
      if(d.v.length<2)return say('ℹ️ Postoji samo jedna verzija; poređenje je moguće posle prve promene stranice.');
      const a=d.v[d.v.length-2],b=d.v[d.v.length-1];return say(diffHtml(m,diffLines(a.x,b.x),a.t,b.t,st))}
    case'srbija':{
      if(/^https?:\/\//i.test(T[0]||'')){const url=T[0];if(!okTarget(url))return say('❌ Ta adresa nije dozvoljena.');if(st.mons.length>=60)return say('❌ Dostignut je limit od 60 praćenja.');
        if(st.mons.find(x=>x.url===url))return say('ℹ️ Već pratiš ovaj sajt. Za čitanje preko Srbije: <code>/srbija '+(st.mons.findIndex(x=>x.url===url)+1)+'</code>');
        const id='tg'+Date.now().toString(36)+Math.random().toString(36).slice(2,5),iv=Math.max(5,Math.min(1440,+T[1]||360));
        st.mons.push({id,name:host(url),mode:'page',url,selector:'',kind:'change',val:'',val2:'',iv,rep:0,tg:true,on:true,cloud:true,relay:true,created:Date.now(),cfgT:Date.now(),cat:'',own:'',src:'tg'});await save(env,st);
        return say(PROXY?'🇷🇸 <b>Dodato praćenje preko srpskog proxy-ja</b>: '+esc(host(url))+'\nWorker ga čita kroz tvoj proxy; prva provera je za oko minut (<code>/proveri</code>, pa <code>/greske</code> ako javi grešku).':'🇷🇸 <b>Dodato praćenje preko uređaja u Srbiji</b>: '+esc(host(url))+'\nSadržaj čita skripta <code>relay.py</code> na računaru/hostingu u Srbiji (vidi README). Prva provera stiže kad skripta prvi put pošalje stranicu.')}
      if(!m)return T.length?nf():need();m.relay=T[1]!=='off';m.cfgT=Date.now();await save(env,st);
      return say(m.relay?'🇷🇸 <b>'+esc(m.name)+'</b> se sada čita '+(PROXY?'kroz srpski proxy.':'preko uređaja u Srbiji (skripta <code>relay.py</code>). Cloudflare ga više ne otvara sam.'):'☁️ <b>'+esc(m.name)+'</b> se opet čita direktno sa Cloudflare-a.')}
    case'ukloni':{if(!m)return T.length?nf():need();st.mons.splice(st.mons.indexOf(m),1);st.del=(st.del||[]).concat(m.id).slice(-80);await save(env,st);env.RADAR.delete(VK(m.id)).catch(()=>{});return say('🗑 Uklonjeno: <b>'+esc(m.name)+'</b>. U aplikaciji nestaje pri sledećem osvežavanju.')}
    case'kat':case'pripada':case'ime':{const v=T.slice(1).join(' ').trim();if(!m||!v)return say('Upotreba: <code>/'+cmd+' 2 '+(cmd==='ime'?'Novi naziv':cmd==='kat'?'Cene':'Firma')+'</code>');
      m[cmd==='kat'?'cat':cmd==='pripada'?'own':'name']=v.slice(0,60);m.cfgT=Date.now();await save(env,st);return say('✅ <b>'+esc(m.name)+'</b>'+(m.cat?' · 📁 '+esc(m.cat):'')+(m.own?' · 👤 '+esc(m.own):''))}
    case'grupe':{const g=new Map();for(const x of st.mons){const k=(x.cat||'Bez kategorije')+(x.own?' · '+x.own:'');(g.get(k)||g.set(k,[]).get(k)).push(x)}
      return say('🗂 <b>Grupe</b>\n\n'+([...g].map(([k,a])=>'📁 <b>'+esc(k)+'</b> — '+a.length+' ('+a.filter(x=>x.hit&&x.on!==false).length+' ✅ · '+a.filter(x=>x.err&&x.on!==false).length+' ⚠️)').join('\n')||'Nema praćenja.'))}
    case'meni':return hubSend(st);
    case'tastatura':return say('⌨️ Tastatura je uključena.',MENU);
    case'danas':return say(recentHtml(st,24));
    case'pomoc':return say(helpHtml(),MENU);
    case'status':return say(statusHtml(st));
    case'lista':{const g=new Map();st.mons.forEach((x,i)=>{const k=x.cat||'Bez kategorije';(g.get(k)||g.set(k,[]).get(k)).push([x,i])});
      return say('📋 <b>Praćenja</b> ('+st.mons.length+')\n\n'+([...g].map(([k,a])=>'📁 <b>'+esc(k)+'</b>\n'+a.map(([x,i])=>(i+1)+'. '+(x.on===false?'⏸':x.err?'⚠️':x.hit?'✅':'▫️')+' '+esc(x.name)+' — '+esc(String(x.last==null?'—':x.last).slice(0,30))+(x.own?' · 👤'+esc(x.own):'')).join('\n')).join('\n\n')||'Nema praćenja.')+'\n\nDetalji: <code>/info 1</code> · dodaj sajt: samo pošalji link')}
    case'info':if(!m)return T.length?nf():need();return say(infoHtml(m,st),kb(m));
    case'istorija':{if(!m)return T.length?nf():need();const ch=(m.chg||[]).slice(-12).reverse();
      return say('🔁 <b>'+esc(m.name)+'</b> — poslednje promene\n\n'+(ch.length?ch.map(c=>'• '+tmf(c.t,st.set.tz)+'  '+esc(c.a)+' → '+esc(c.b)+(m.mode!=='page'?'  '+delta(parseNum(c.a),parseNum(c.b)):'')).join('\n'):'Još nema promena.'),kb(m))}
    case'grafik':{if(!m)return T.length?nf():need();const d=Math.min(90,Math.max(1,+T[1]||7)),s=stats(m,d);
      return say(!s||s.n<2?'📈 Nema dovoljno merenja za '+d+' d.':'📈 <b>'+esc(m.name)+'</b> — '+d+' d\n\n<code>'+spark(m,d,32)+'</code>\nmin <b>'+fmt(s.min)+'</b> · max <b>'+fmt(s.max)+'</b> · ⌀ '+fmt(s.avg)+'\n'+fmt(s.first)+' → <b>'+fmt(s.last)+'</b>  '+delta(s.first,s.last)+'\nMerenja: '+s.n,kb(m))}
    case'proveri':{if(one)return nf();st=await runDue(env,m?[m.id]:null,true);
      if(m){const x=st.mons.find(y=>y.id===m.id);return say('🔄 <b>Provereno</b>\n\n'+infoHtml(x,st),kb(x))}return say('🔄 <b>Provereno sve</b>\n\n'+statusHtml(st))}
    case'zadnje':return say(recentHtml(st,Math.min(720,Math.max(1,+T[0]||24))));
    case'top':return say(topHtml(st));
    case'greske':return say(errHtml(st));
    case'izvestaj':return say(digestHtml(st));
    case'pauza':case'nastavi':{if(one)return nf();const on=cmd==='nastavi';(m?[m]:st.mons).forEach(x=>x.on=on);await save(env,st);
      return say((on?'▶ Nastavljeno: ':'⏸ Pauzirano: ')+(m?'<b>'+esc(m.name)+'</b>':'sva praćenja ('+st.mons.length+')'))}
    case'utisaj':{const h=parseFloat(String(T[0]||'1').replace(',','.'));if(!(h>0&&h<=720))return say('Upiši broj sati, npr. <code>/utisaj 3</code>');
      st.set.muteUntil=Date.now()+h*36e5;st.set.muT=Date.now();await save(env,st);return say('🔕 Obaveštenja utišana do <b>'+tmf(st.set.muteUntil,st.set.tz)+'</b> ('+fmt(h)+' h). Povratak: /glasno')}
    case'glasno':st.set.muteUntil=0;st.set.muT=Date.now();await save(env,st);return say('🔔 Obaveštenja su ponovo uključena.');
    case'interval':{const v=Math.round(+String(T[1]||'').replace(',','.'));if(!m||!(v>=1&&v<=1440))return say('Upotreba: <code>/interval 2 15</code> (minuta, 1–1440)');
      m.iv=v;m.cfgT=Date.now();await save(env,st);return say('⏱ <b>'+esc(m.name)+'</b>: provera na svakih '+v+' min.')}
    case'prag':{if(!m||T[1]==null||parseNum(T[1])==null)return say('Upotreba: <code>/prag 2 117.5</code> (za opseg: <code>/prag 2 100 120</code>)');
      m.val=String(T[1]);if(T[2]!=null&&parseNum(T[2])!=null)m.val2=String(T[2]);m.armed=true;m.hit=false;m.cfgT=Date.now();await save(env,st);
      return say('🎯 <b>'+esc(m.name)+'</b>: novi uslov — '+esc(condText(m))+'\nPrimenjuje se na sledećoj proveri (<code>/proveri '+(st.mons.indexOf(m)+1)+'</code>).')}
    default:return say('Nepoznata komanda. '+helpHtml(),MENU);
  }
}
/* ---------- interaktivni meni: jedna poruka koja se menja (inline dugmad) ---------- */
const BT=(t,d)=>({text:t,callback_data:d}),PG=5,RULE='━━━━━━━━━━━━━━━━';
const mIcon=m=>m.on===false?'⏸':m.err?'⚠️':m.hit?'✅':'🟢';
const NAVR=[BT('🏠 Meni','nv:home')];
function hubHome(S){
  const on=S.mons.filter(m=>m.on!==false),hit=on.filter(m=>m.hit).length,er=on.filter(m=>m.err).length,now=Date.now();
  const last=Math.max(0,...S.mons.map(m=>m.t||0)),day=S.mons.reduce((n,m)=>n+(m.chg||[]).filter(c=>c.t>=now-864e5).length,0);
  let t='📡 <b>Web Radar</b>\n'+RULE+'\n';
  if(!S.mons.length)t+='Još nema praćenja.\nPošalji mi link sajta i počinjem da ga pratim.\n';
  else t+=(er?'🟠':'🟢')+' <b>'+on.length+'</b> aktivnih'+(S.mons.length>on.length?' · ⏸ '+(S.mons.length-on.length)+' pauzirano':'')+'\n✅ Uslov ispunjen: <b>'+hit+'</b>\n🔁 Promena u 24 h: <b>'+day+'</b>\n'+(er?'⚠️ Greške: <b>'+er+'</b>\n':'')+'🕒 Zadnja provera: '+(last?'pre '+ago(last):'—')+'\n';
  if(muted(S))t+='🔕 Utišano do '+tmf(S.set.muteUntil,S.set.tz)+'\n';
  t+=RULE+'\n<i>Šta želiš?</i>';
  return{text:t,markup:{inline_keyboard:[
    [BT('📊 Pregled','nx:status'),BT('📋 Praćenja','nl:a:0')],
    [BT('✅ Ispunjeno'+(hit?' ('+hit+')':''),'nl:h:0'),BT('⚠️ Greške'+(er?' ('+er+')':''),'nl:e:0')],
    [BT('🕘 Šta je novo','nx:zadnje'),BT('🏆 Top 7 dana','nx:top')],
    [BT('🔄 Proveri sve','nx:proveri'),BT('🧾 Izveštaj','nx:izvestaj')],
    [BT('➕ Dodaj sajt','nh:add'),BT('⚙️ Podešavanja','ns:0')],
    [BT('❓ Pomoć','nh:help'),BT('⌨️ Tastatura','nx:tastatura')]]}}}
function hubList(S,f,p){
  const F={a:['📋 Sva praćenja',()=>true],h:['✅ Uslov ispunjen',m=>m.on!==false&&m.hit],e:['⚠️ Greške',m=>m.on!==false&&m.err],p:['⏸ Pauzirano',m=>m.on===false],c:['🔁 Promenjeno (24 h)',m=>(m.chg||[]).some(c=>c.t>=Date.now()-864e5)]};
  f=F[f]?f:'a';const L=S.mons.filter(F[f][1]),pages=Math.max(1,Math.ceil(L.length/PG));p=Math.min(Math.max(0,p|0),pages-1);
  const rows=L.slice(p*PG,p*PG+PG).map(m=>[BT(mIcon(m)+' '+String(m.name).slice(0,24)+(m.last!=null&&m.mode!=='page'?' · '+String(m.last).slice(0,12):''),'nm:'+m.id)]);
  const nav=[];if(p>0)nav.push(BT('◀','nl:'+f+':'+(p-1)));nav.push(BT((p+1)+' / '+pages,'nl:'+f+':'+p));if(p<pages-1)nav.push(BT('▶','nl:'+f+':'+(p+1)));
  const fr=Object.keys(F).map(k=>BT((k===f?'● ':'')+{a:'Sve',h:'✅',e:'⚠️',p:'⏸',c:'🔁'}[k],'nl:'+k+':0'));
  const t=F[f][0]+' · <b>'+L.length+'</b>\n'+RULE+'\n'+(L.length?'<i>Dodirni praćenje za detalje i radnje.</i>':'Nema ništa u ovoj grupi.');
  return{text:t,markup:{inline_keyboard:rows.concat([fr,nav,NAVR])}}}
function hubMon(S,m){
  const k=kb(m).inline_keyboard.slice();
  return{text:infoHtml(m,S),markup:{inline_keyboard:k.concat([[BT('🎯 Uslov i interval','nc:'+m.id)],[BT('‹ Lista','nl:a:0'),...NAVR]])}}}
function hubCond(S,m){
  const rows=addKb(m).inline_keyboard.slice(0,3);
  return{text:'🎯 <b>'+esc(m.name)+'</b>\n'+RULE+'\nUslov: <b>'+esc(condText(m))+'</b>\n⏱ Provera na <b>'+m.iv+' min</b>\n\n<i>Brza promena ispod. Tačan prag: <code>/prag '+esc(String(m.id).length<20?m.id:'1')+' 117.5</code>, ili napiši: „javi kad '+esc(String(m.name).slice(0,18))+' bude ispod 100“.</i>',markup:{inline_keyboard:rows.concat([[BT('‹ Nazad','nm:'+m.id),...NAVR]])}}}
function hubSet(S){
  const on=S.mons.filter(m=>m.on!==false).length;
  return{text:'⚙️ <b>Podešavanja</b>\n'+RULE+'\n'+(muted(S)?'🔕 Utišano do '+tmf(S.set.muteUntil,S.set.tz):'🔔 Obaveštenja su uključena')+'\n⏯ Aktivno: '+on+' / '+S.mons.length+'\n\n<i>Alarmi se i dalje beleže; utišavanje samo gasi zvuk i poruke.</i>',
    markup:{inline_keyboard:[[BT('🔕 1 h','mt:1'),BT('🔕 8 h','mt:8'),BT('🔕 24 h','mt:24')],[BT('🔔 Uključi obaveštenja','nx:glasno')],[BT('⏸ Pauziraj sve','nx:pauza'),BT('▶ Nastavi sve','nx:nastavi')],[BT('🧾 Izveštaj odmah','nx:izvestaj')],NAVR]}}}
function hubHelp(w){
  if(w==='add')return{text:'➕ <b>Dodaj sajt</b>\n'+RULE+'\n1️⃣ Samo pošalji link, ili\n2️⃣ <code>/dodaj link 30 Cene</code> (na 30 min, kategorija Cene)\n3️⃣ <code>/srbija link</code> za sajtove koji blokiraju inostranstvo 🇷🇸\n\nPosle dodavanja biraš šta da te obavesti: svaka promena, pad cene, nove stavke…',markup:{inline_keyboard:[NAVR]}};
  return{text:'❓ <b>Pomoć</b>\n'+RULE+'\n<b>Pitaj prirodno</b>\n• „koliko je evro“ → detalji\n• „šta ima novo“ / „šta je bilo danas“\n• „javi kad evro bude ispod 115“\n• „pauziraj evro“ · „proveri evro“\n\n<b>Komande</b>\n📊 /status · 📋 /lista · ℹ️ /info 2\n📈 /grafik 2 14 · 🔁 /istorija 2\n🔄 /proveri [2] · 🕘 /zadnje [sati] · 🏆 /top\n⏸ /pauza [2] · ▶ /nastavi [2]\n🎯 /prag 2 117.5 · ⏱ /interval 2 15\n🔕 /utisaj 3 · 🔔 /glasno\n🗂 /grupe · /kat · /pripada · /ime · /ukloni\n\n<i>Broj praćenja je iz /lista, ili deo imena.</i>',markup:{inline_keyboard:[NAVR]}}}
function findText(S,t){
  const q=fold(t).replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>=3&&!STOPW.has(w));if(!q.length)return null;let best=null,bs=0;
  for(const m of S.mons){const n=fold(m.name);const sc=q.filter(w=>n.includes(w)).length;if(sc>bs){bs=sc;best=m}}return best}
const STOPW=new Set(['koliko','kolika','kolike','javi','kad','kada','kako','sta','ima','novo','bude','ispod','iznad','preko','manje','vise','pauziraj','nastavi','proveri','mi','je','su','cena','cene','kurs','pokazi','daj','za','ako','da','pada','pase','prede','predje','vrednost','trenutno','sad','sada','danas','molim']);
async function smartText(env,st,t){
  const f=fold(t).replace(/[^a-z0-9., ]/g,' ').replace(/\s+/g,' ').trim(),say=(x,k,s)=>tgLong(st,x,!!s,k);
  const num=(f.match(/(\d+(?:[.,]\d+)?)\s*(?:%|procenat\w*)?\s*$/)||[])[1];
  let m=findText(st,t);
  if(/^(javi|obavesti|alarm|upozori)/.test(f)&&m&&num!=null){
    const k=/(ispod|manje od|padne|pad)/.test(f)?'le':/(iznad|preko|vise od|pre?de|poraste|raste)/.test(f)?'ge':null;
    if(!k)return say('🤔 Ispod ili iznad koje vrednosti? Npr. <i>javi kad '+esc(m.name.slice(0,20))+' bude ispod '+esc(num)+'</i>');
    m.kind=k;m.val=num.replace(',','.');m.cfgT=Date.now();m.armed=true;m.hit=false;await save(env,st);
    return say('✅ Javiću ti: <b>'+esc(m.name)+'</b>\n🎯 '+esc(condText(m))+' · provera na '+m.iv+' min',addKb(m))}
  if(/^(pauziraj|pauza|zaustavi)/.test(f)&&m)return handle(env,'pauza',String(m.id));
  if(/^(nastavi|pokreni|ukljuci)/.test(f)&&m)return handle(env,'nastavi',String(m.id));
  if(/^(proveri|osvezi)/.test(f)&&m)return handle(env,'proveri',String(m.id));
  if(/(sta ima novo|sta je novo|novosti|sta se promenilo|sta je bilo|promene)/.test(f))return handle(env,'zadnje',/(nedelj|7 dana|sedmic)/.test(f)?'168':'24');
  if(/(greske|greska|problem|ne radi)/.test(f)&&!m)return handle(env,'greske','');
  if(/(izvestaj|rezime|pregled)/.test(f)&&!m)return handle(env,'izvestaj','');
  if(/^(pomoc|help|uputstvo)/.test(f))return say(hubHelp('help').text,hubHelp('help').markup);
  if(/^(meni|menu|start|pocetna|home)$/.test(f))return hubSend(st);
  if(f==='status'||/^kako stoji/.test(f))return handle(env,'status','');
  if(m&&f.length<60){const h=hubMon(st,m);return say(h.text,h.markup)}
  return say('🤔 Nisam siguran šta misliš.\n\nProbaj: <i>„koliko je '+esc((st.mons[0]&&st.mons[0].name.split(' ')[0])||'evro')+'“</i>, <i>„šta ima novo“</i> ili pošalji link sajta.',{inline_keyboard:[NAVR,[BT('❓ Pomoć','nh:help')]]},true)}
const hubSend=st=>{const h=hubHome(st);return tgLong(st,h.text,false,h.markup)};
async function hubShow(st,cb,h){
  const r=await tgRaw(st,'editMessageText',{chat_id:cb.message.chat.id,message_id:cb.message.message_id,text:h.text.slice(0,4000),parse_mode:'HTML',disable_web_page_preview:true,reply_markup:h.markup});
  if(!r.ok&&!/not modified/i.test(r.description||''))await tg(st,h.text,true,h.markup)}
async function hubCb(env,st,cb,a,arg){
  const m=()=>pick(st,arg);
  if(a==='nv')return hubShow(st,cb,hubHome(st));
  if(a==='nl'){const[f,p]=arg.split(':');return hubShow(st,cb,hubList(st,f,+p))}
  if(a==='nm'){const x=m();return x?hubShow(st,cb,hubMon(st,x)):hubShow(st,cb,hubList(st,'a',0))}
  if(a==='nc'){const x=m();return x?hubShow(st,cb,hubCond(st,x)):undefined}
  if(a==='ns')return hubShow(st,cb,hubSet(st));
  if(a==='nh')return hubShow(st,cb,hubHelp(arg));
  if(a==='nx')return handle(env,arg==='tastatura'?'tastatura':arg,'')}
async function handleCb(env,cb){
  const st=await load(env),i=String(cb.data||'').indexOf(':'),a=String(cb.data||'').slice(0,i),arg=String(cb.data||'').slice(i+1);
  await tgRaw(st,'answerCallbackQuery',{callback_query_id:cb.id});
  if(/^n[vlmcshx]$/.test(a))return hubCb(env,st,cb,a,arg);
  if(a==='mt')return handle(env,'utisaj',arg);
  if(a==='pz'){const m=pick(st,arg);return m?handle(env,m.on===false?'nastavi':'pauza',String(m.id)):undefined}
  const setK=(id,fn)=>async()=>{const x=pick(st,id);if(!x)return;fn(x);x.cfgT=Date.now();x.armed=true;x.hit=false;await save(env,st);return tgLong(st,'✅ <b>'+esc(x.name)+'</b>: '+esc(condText(x))+' · provera na '+x.iv+' min.',false,addKb(x))};
  if(a==='kd'){const[id,k]=[arg.slice(0,arg.indexOf(':')),arg.slice(arg.indexOf(':')+1)];return setK(id,x=>{x.kind=k;x.val=k==='drop_pct'?'5':''})()}
  if(a==='iv'){const[id,v]=[arg.slice(0,arg.indexOf(':')),arg.slice(arg.indexOf(':')+1)];return setK(id,x=>{x.iv=+v})()}
  if(a==='rm')return handle(env,'ukloni',arg);
  const cmd={inf:'info',chk:'proveri',his:'istorija'}[a];return cmd?handle(env,cmd,arg):undefined;
}
async function tgHook(req,env,ctx){
  const OK=new Response('ok');
  if(req.headers.get('x-telegram-bot-api-secret-token')!==KEY)return new Response('forbidden',{status:403});
  const u=await req.json().catch(()=>null);if(!u)return OK;
  const st=await load(env),own=c=>String(c)===String(st.set.tgC);if(!st.set.cmd)return OK;
  if(u.callback_query){const cb=u.callback_query;if(cb.message&&own(cb.message.chat.id))ctx.waitUntil(handleCb(env,cb).catch(()=>{}));return OK}
  const msg=u.message;if(!msg||!(msg.text||msg.caption)||!own(msg.chat.id))return OK;
  const t=(msg.text||msg.caption||'').trim();let cmd,arg='';
  if(t[0]==='/'){const mm=t.match(/^\/([a-zA-Z0-9_]+)(?:@\w+)?\s*([\s\S]*)$/);if(mm){cmd=mm[1].toLowerCase();arg=mm[2]}}
  else cmd=KEYMAP[t.replace(/[^a-zA-ZčćžšđČĆŽŠĐ ]/g,'').trim().toLowerCase()];
  if(!cmd&&t[0]!=='/'){const ad=parseAdd(t);if(ad){ctx.waitUntil(addSite(env,ad).catch(e=>tg(st,'⚠️ Greška: '+esc(e.message))));return OK}}
  if(cmd)ctx.waitUntil(handle(env,cmd,arg).catch(e=>tg(st,'⚠️ Greška: '+esc(e.message))));
  else if(t[0]!=='/'&&t.length<200)ctx.waitUntil(smartText(env,st,t).catch(e=>tg(st,'⚠️ Greška: '+esc(e.message))));
  return OK;
}

/* ---------- proxy (kao ranije) ---------- */
async function proxy(u){
  let t;try{t=new URL(u.searchParams.get('u'))}catch(e){return new Response('bad url',{status:400,headers:CORS})}
  if(!okTarget(t.href))return new Response('blocked',{status:400,headers:CORS});
  if(u.searchParams.get('r')==='1'){
    if(!canRender())return new Response('render nije podešen',{status:501,headers:CORS});
    const rr=await fetch('https://api.cloudflare.com/client/v4/accounts/'+ACC+'/browser-rendering/content',{method:'POST',headers:{authorization:'Bearer '+TOK,'content-type':'application/json'},body:JSON.stringify({url:t.href,gotoOptions:{waitUntil:'networkidle0',timeout:30000}})});
    const tx=await rr.text();let o;try{o=JSON.parse(tx)}catch(e){}
    return new Response(o&&typeof o.result==='string'?o.result:tx,{status:rr.ok?200:rr.status,headers:{...CORS,'content-type':'text/html'}});
  }
  const r=await fetch(t,{redirect:'follow',headers:{'user-agent':UA,accept:'text/html,application/xhtml+xml,*/*','accept-language':'sr,en;q=0.8'}});
  return new Response(r.body,{status:r.status,headers:{...CORS,'content-type':r.headers.get('content-type')||'text/html'}});
}

export default{
  async fetch(req,env,ctx){
    const u=new URL(req.url),p=u.pathname;
    if(req.method==='OPTIONS')return new Response(null,{headers:CORS});
    cfg(env);if(!KEY||KEY.startsWith('__'))return json({ok:false,err:'KEY nije podešen u Workeru'},500);
    if(p==='/tg')return tgHook(req,env,ctx);
    if((u.searchParams.get('k')||req.headers.get('x-key'))!==KEY)return new Response('forbidden',{status:403,headers:CORS});
    try{
      if(p==='/health'){let run=0,st=null;if(env.RADAR){st=await load(env);run=st.run||0}return json({ok:true,kv:!!env.RADAR,render:canRender(),proxy:!!PROXY,run,wd:(st&&st.wd)||null,now:Date.now()})}
      if(p==='/sync'){const b=await req.json();return json({ok:true,n:await sync(env,b)})}
      if(p==='/state'){
        const st=await load(env),since=+u.searchParams.get('since')||0;
        return json({ok:true,now:Date.now(),run:st.run||0,h:st.h||'',tgErr:st.tgErr||'',ids:st.mons.map(m=>m.id),
          mu:{u:st.set.muteUntil||0,t:st.set.muT||0},del:st.del||[],
          imp:st.mons.filter(m=>m.src==='tg'&&!m.ack).map(m=>{const o={};CFG.forEach(k=>{if(m[k]!==undefined)o[k]=m[k]});RT.forEach(k=>{if(k!=='seen'&&k!=='sig'&&m[k]!==undefined)o[k]=m[k]});return o}),
          mons:st.mons.filter(m=>!since||(m.t||0)>since||(m.cfgT||0)>since).map(m=>{const o={id:m.id,on:m.on};if(m.cfgT){o.cfgT=m.cfgT;o.cfg={kind:m.kind,val:m.val,val2:m.val2,iv:m.iv,rep:m.rep,name:m.name,cat:m.cat,own:m.own}}RT.forEach(k=>{if(k!=='seen'&&k!=='sig'&&m[k]!==undefined)o[k]=m[k]});return o})});
      }
      if(p==='/rm'){const b=await req.json(),st=await load(env);env.RADAR.delete(VK(b.id)).catch(()=>{});st.mons=st.mons.filter(m=>m.id!==b.id);st.del=(st.del||[]).concat(b.id).slice(-80);await save(env,st);return json({ok:true})}
      if(p==='/versions'){const d=await loadVers(env,String(u.searchParams.get('id')||''));return json({ok:true,v:d.v})}
      if(p==='/relay'){const st=await load(env),now=Date.now(),all=u.searchParams.get('all');
        return json({ok:true,mons:st.mons.filter(m=>m.relay===true&&m.on!==false&&(all||now-(m.t||0)>=m.iv*60000-5000)).map(m=>({id:m.id,name:m.name,url:m.url,mode:m.mode,iv:m.iv,hdr:m.hdr||'',render:!!m.render}))})}
      if(p==='/ingest'){const b=await req.json().catch(()=>null);
        if(!b||!b.id||(b.body==null&&!b.err))return json({ok:false,err:'treba id i body (ili err)'},400);
        const f=await runDue(env,[b.id],true,{[b.id]:{body:b.body,err:b.err}});const x=(f.mons||[]).find(y=>y.id===b.id);
        if(!x||x.relay!==true)return json({ok:false,err:'nepoznato relay praćenje'},404);
        return json({ok:true,val:x.last==null?null:String(x.last).slice(0,100),err:x.err||''})}
      if(p==='/run'){const b=await req.json().catch(()=>({}));await runDue(env,b.ids||null,true);return json({ok:true})}
      if(p==='/alerts'){const st=await load(env),since=+u.searchParams.get('since')||0;
        return json({ok:true,now:Date.now(),al:(st.al||[]).filter(a=>a.t>since&&(a.ty==='hit'||st.set.appAll)).slice(-8)})}
      if(p==='/xtest'){
        const st=await load(env),b=await req.json().catch(()=>({}));if(b.set)st.set=Object.assign({},st.set,b.set);
        if(!xOn(st.set))return json({ok:false,err:'Nije podešen nijedan dodatni kanal'});
        const ok=await xSend(st,'✅ Web Radar: test obaveštenja radi.',false);return json({ok,err:st.xErr||''});
      }
      if(p==='/test'){
        const b=await req.json(),m=Object.assign({},b.mon||{});
        if(!m.url||!okTarget(m.url))return json({ok:false,err:'Neispravan link'},400);
        const st=await load(env),r=await readOnce(m,st);
        return json({ok:true,val:r.val,num:r.num??null,sample:r.L?r.L.slice(0,3):undefined});
      }
      if(p==='/setup'){
        const st=await load(env);if(!st.set.tgT)throw new Error('Token nije sinhronizovan');
        const a=await tgRaw(st,'setWebhook',{url:u.origin+'/tg',secret_token:KEY,allowed_updates:['message','callback_query']});
        if(!a.ok)throw new Error(a.description||'setWebhook nije uspeo');
        await tgRaw(st,'setMyCommands',{commands:COMMANDS.map(([command,description])=>({command,description}))});
        if(st.set.cmd)await tg(st,'✅ <b>Web Radar</b> je povezan sa Cloudflare-om. Provere rade 24/7.\n\n'+helpHtml(),true,MENU);
        return json({ok:true,webhook:true});
      }
      return await proxy(u);
    }catch(e){console.error(p,e&&e.message||e);return json({ok:false,err:String(e.message||e)},500)}
  },
  async scheduled(ev,env,ctx){cfg(env);ctx.waitUntil(runDue(env,null,false).catch(e=>console.error('cron',e&&e.message||e)))}
};
