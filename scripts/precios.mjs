// Actualiza precios.json una vez al día. Lee solo catálogos públicos y precios de TCGdex.
import fs from 'node:fs';
const cards=JSON.parse(fs.readFileSync('cartas.json','utf8')), by=Object.fromEntries(cards.map(c=>[c.id,c]));
let old={};try{old=JSON.parse(fs.readFileSync('precios.json','utf8'))}catch{}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function get(u,n=2,text){for(;;){try{const r=await fetch(u,{headers:{'user-agent':'mi-album-30 (album personal; github.com/vallenatogod/mi-album-30)',accept:'application/json'},signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error(r.status+' '+u);return text?await r.text():await r.json()}catch(e){if(n--<=0)throw e;await wait(3000)}}}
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
// Vicious TCG publica el set completo en una sola página HTML
async function vicious(){const o={},h=await get('https://vicioustcg.com/cartas/30-aniversario',2,true);
 for(const[,id,x]of h.matchAll(/<a\b[^>]*href="[^"]*\?carta=([\w-]+)"[^>]*>([\s\S]*?)<\/a>/g)){const t=x.replace(/<(del|s)\b[\s\S]*?<\/\1>/g,' ').replace(/<[^>]+>/g,' ').replace(/&#x27;|&#39;/g,"'").replace(/&amp;/g,'&').replace(/\s+/g,' ');
  if(!/30th Celebration/.test(t)||/Promos|M6a|\(CN\)|agotad/i.test(t))continue;const p=t.match(/\$\s?([\d.]+)\s*$/)||t.match(/\$\s?([\d.]+)(?!.*\$)/);if(p)add(o,cardOf(t),+p[1].replace(/\./g,''),'https://vicioustcg.com/?carta='+id)}return o}
const out={date:today,trm:old.trm,eurusd:old.eurusd,usd:old.usd||{},eur:old.eur||{},shops:{...old.shops}};
const shop=async(k,f)=>{try{const items=await f();const n=Object.keys(items).length;if(!n)throw Error('sin cartas');out.shops[k]={date:today,items};console.log(k,n)}catch(e){console.log(k,'se conserva lo anterior:',e.message)}};
const set30=p=>/30th/i.test(p.title);
await shop('php',()=>shopify('www.phptcg.com','/products.json',set30));
await shop('nick',()=>shopify('lacuevadenick.com','/collections/30th-celebration/products.json',()=>true));
await shop('cop',woo);
await shop('vic',vicious);
try{const[r]=await get('https://www.datos.gov.co/resource/32sa-8pi3.json?$order=vigenciadesde%20DESC&$limit=1');if(+r.valor>1000)out.trm=+r.valor}catch(e){console.log('TRM:',e.message)}
try{const r=await get('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD');if(r.rates?.USD>0)out.eurusd=r.rates.USD}catch(e){console.log('euro:',e.message)}
const usd={},eur={},Q=[...cards];
await Promise.all(Array.from({length:4},async()=>{for(let c;c=Q.shift();){try{const p=(await get('https://api.tcgdex.net/v2/en/cards/'+c.dex)).pricing||{};
  const a=Object.values(p.tcgplayer||{}).map(x=>x?.marketPrice).filter(x=>x>0);if(a.length)usd[c.id]=Math.min(...a);const e=p.cardmarket?.trend||p.cardmarket?.avg30;if(e>0)eur[c.id]=e}catch(e){console.log(c.id,e.message)}await wait(120)}}));
Object.assign(out.usd,usd);Object.assign(out.eur,eur);console.log('TCGplayer',Object.keys(usd).length,'Cardmarket',Object.keys(eur).length,'TRM',out.trm,'EUR/USD',out.eurusd);
fs.writeFileSync('precios.json',JSON.stringify(out));

// historial diario para la gráfica de valor (máximo un año)
let H={fechas:[],trm:[],usd:{}};try{H=JSON.parse(fs.readFileSync('historial.json','utf8'))}catch{}
let i=H.fechas.indexOf(today);if(i<0){i=H.fechas.push(today)-1}H.trm[i]=out.trm;for(const c of cards){const a=H.usd[c.id]??=[];while(a.length<i)a.push(null);a[i]=out.usd[c.id]??null}
if(H.fechas.length>365){H.fechas.shift();H.trm.shift();for(const k in H.usd)H.usd[k].shift()}
fs.writeFileSync('historial.json',JSON.stringify(H));

// avisos: una carta vigilada aparece en una tienda o baja de precio
const N={php:'PHP TCG',nick:'La Cueva de Nick',cop:'TCG Colombia',vic:'Vicious TCG'},cfg=JSON.parse(fs.readFileSync('alertas.json','utf8')),$=n=>'$'+n.toLocaleString('es-CO');
const low=(d,id)=>Object.entries(d.shops||{}).map(([k,s])=>[s.items?.[id]?.[0],k,s.items?.[id]?.[1]]).filter(x=>x[0]>0).sort((a,b)=>a[0]-b[0])[0];
const name=id=>+id>22&&+id<53?`Pikachu ${String(id-22).padStart(2,'0')}/30`:`${by[id].en} ${id}`,ev=[];
for(const id of cfg.cartas){if(!by[id])continue;const a=low(old,id),b=low(out,id);if(b&&!a)ev.push(`**${name(id)}** ya se consigue en ${N[b[1]]} a ${$(b[0])}. [Ver](${b[2]})`);else if(a&&b&&b[0]<=a[0]*(1-cfg.baja/100))ev.push(`**${name(id)}** bajó de ${$(a[0])} a ${$(b[0])} en ${N[b[1]]}. [Ver](${b[2]})`)}
console.log('avisos',ev.length);
if(ev.length&&old.shops&&process.env.GITHUB_TOKEN){const r=await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPOSITORY}/issues`,{method:'POST',headers:{authorization:'Bearer '+process.env.GITHUB_TOKEN,accept:'application/vnd.github+json'},body:JSON.stringify({title:'Aviso: '+ev[0].replace(/\*\*/g,'').replace(/ \[Ver.*/,'')+(ev.length>1?` Y ${ev.length-1} más`:''),body:`@${cfg.usuario}\n\n${ev.map(e=>'- '+e).join('\n')}\n\nPrecios sin envío, del ${today}. [Abrir tu álbum](https://${cfg.usuario}.github.io/${process.env.GITHUB_REPOSITORY.split('/')[1]}/)`,assignees:[cfg.usuario]})});console.log('aviso enviado',r.status)}
