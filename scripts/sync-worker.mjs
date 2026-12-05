// Ubacuje sadržaj worker.js u public/index.html (<script id="wsrc">), da dugme
// „Kopiraj kod za Worker“ u aplikaciji uvek daje istu verziju kao worker.js.
// Pokretanje: npm run sync   (proveri bez izmene: npm run check)
import {readFileSync,writeFileSync} from 'node:fs';
const check=process.argv.includes('--check');
const w=readFileSync('worker.js','utf8').trim();
if(/<\/script/i.test(w))throw new Error('worker.js ne sme sadržati </script');
let h=readFileSync('public/index.html','utf8');
const re=/(<script type="text\/plain" id="wsrc">\n)([\s\S]*?)(\n<\/script>)/;
if(!re.test(h))throw new Error('wsrc blok nije nađen u public/index.html');
const n=h.replace(re,(_,a,_b,c)=>a+w+c);
if(n===h){console.log('✔ aplikacija već sadrži aktuelni worker.js');process.exit(0)}
if(check){console.error('✖ public/index.html ima staru kopiju worker.js — pokreni: npm run sync');process.exit(1)}
writeFileSync('public/index.html',n);console.log('✔ worker.js ubačen u public/index.html');
