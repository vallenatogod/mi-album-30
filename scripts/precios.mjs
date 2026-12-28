// Actualiza precios.json una vez al día. Lee solo catálogos públicos y precios de TCGdex.
import fs from 'node:fs';
const cards=JSON.parse(fs.readFileSync('cartas.json','utf8')), by=Object.fromEntries(cards.map(c=>[c.id,c]));
let old={};try{old=JSON.parse(fs.readFileSync('precios.json','utf8'))}catch{}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function get(u,n=2){for(;;){try{const r=await fetch(u,{headers:{'user-agent':'mi-album-30 (album personal; github.com/vallenatogod/mi-album-30)',accept:'application/json'},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(r.status+' '+u);return await r.json()}catch(e){if(n--<=0)throw e;await wait(3000)}}}
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota'}).format(new Date());
const plain=s=>s.replace(/&[#\w]+;/g,' ').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g,' ').trim();
// "Pikachu 42/128 | 30th Celebration" -> 042; exige que también coincida el nombre
function cardOf(title){let m=title.match(/\b([RGB])\/RGB\b/),id;if(m)id='mew'+m[1];else{m=title.match(/\b0*(\d+)\/0*(\d+)\b/);if(!m)return;id=m[2]=='128'?m[1].padStart(3,'0'):`c${m[1]}-${m[2]}`}
 const c=by[id];if(!c)return;const t=plain(title).split(' '),w=plain(c.en).split(' ').filter(x=>x.length>2);return w.length&&!w.slice(0,2).some(x=>t.includes(x))?undefined:id}
const add=(o,id,p,url,v)=>{if(id&&p>0&&(!o[id]||p<o[id][0]))o[id]=v?[p,url,v]:[p,url]};
async function shopify(host,path,ok){const o={};for(let n=1;n<30;n++){const{products:L}=await get(`https://${host}${path}?limit=250&page=${n}`);if(!L?.length)break;
  for(const p of L)if(ok(p))for(const v of p.variants)if(v.available)add(o,cardOf(p.title),Math.round(+v.price),`https://${host}/products/${p.handle}`,v.id);if(L.length<250)break;await wait(1200)}return o}
async function woo(){const o={},api='https://tcgcolombia.com/wp-json/wc/store/v1/products';let tags=[617];
 try{const T=await get(api+'/tags?per_page=100&search=30th');const f=T.filter(t=>t.slug?.startsWith('me-30th-celebration')).map(t=>t.id);if(f.length)tags=[...new Set([617,...f])]}catch(e){console.log('etiquetas:',e.message)}
 for(const tag of tags)for(let n=1;n<10;n++){const L=await get(`${api}?category=singles&tag=${tag}&per_page=100&page=${n}&_fields=id,name,permalink,prices,is_in_stock`);
  for(const p of L)if(p.is_in_stock)add(o,cardOf(p.name),+p.prices.price/10**(p.prices.currency_minor_unit||0),p.permalink);if(L.length<100)break;await wait(1200)}return o}
const out={date:today,trm:old.trm,eurusd:old.eurusd,usd:old.usd||{},eur:old.eur||{},shops:old.shops||{}};
const shop=async(k,f)=>{try{const items=await f();const n=Object.keys(items).length;if(!n)throw Error('sin cartas');out.shops[k]={date:today,items};console.log(k,n)}catch(e){console.log(k,'se conserva lo anterior:',e.message)}};
const set30=p=>/30th/i.test(p.title);
await shop('php',()=>shopify('www.phptcg.com','/products.json',set30));
await shop('nick',()=>shopify('lacuevadenick.com','/collections/30th-celebration/products.json',()=>true));
await shop('cop',woo);
try{const[r]=await get('https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1');if(+r.valor>1000)out.trm=+r.valor}catch(e){console.log('TRM:',e.message)}
try{const r=await get('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD');if(r.rates?.USD>0)out.eurusd=r.rates.USD}catch(e){console.log('euro:',e.message)}
const usd={},eur={},Q=[...cards];
await Promise.all(Array.from({length:4},async()=>{for(let c;c=Q.shift();){try{const p=(await get('https://api.tcgdex.net/v2/en/cards/'+c.dex)).pricing||{};
  const a=Object.values(p.tcgplayer||{}).map(x=>x?.marketPrice).filter(x=>x>0);if(a.length)usd[c.id]=Math.min(...a);const e=p.cardmarket?.trend||p.cardmarket?.avg30;if(e>0)eur[c.id]=e}catch(e){console.log(c.id,e.message)}await wait(120)}}));
Object.assign(out.usd,usd);Object.assign(out.eur,eur);console.log('TCGplayer',Object.keys(usd).length,'Cardmarket',Object.keys(eur).length,'TRM',out.trm,'EUR/USD',out.eurusd);
fs.writeFileSync('precios.json',JSON.stringify(out));
