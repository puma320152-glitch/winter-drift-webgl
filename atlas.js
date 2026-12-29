'use strict';
(()=>{
const $=id=>document.getElementById(id), el=t=>document.createElement(t);
const fmt=n=>n.toLocaleString('ru-RU'),km=m=>(m/1000).toFixed(2).replace('.',',')+' км';
const regions=['Япония','Хоккайдо','Тохоку','Канто','Тюбу','Кансай','Тюгоку','Сикоку','Кюсю'];
const groups=['Перевал','К вершине','Горное шоссе'];
const climates=['rain','damp','dry'];
const normalize=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u3099\u309a]/g,'').replace(/ё/g,'е').replace(/[\s-]+/g,'');
for(let k=1;k<regions.length;k++)$('region').add(new Option(regions[k],k));
const init=new URLSearchParams(location.search),strip=matchMedia('(max-width:920px)'),normal=$('note').textContent;
let courses=[],shown=[],active,data,seq=0,loaded=0,cache,page=-1,canvas=null,profile=null,project=null,point=350,announce;
const rev=()=>$('direction').value==='1' && (active.f&1)===0;
const car=["k28z", "v20m", "s30y", "k22s", "s17x", "v62t", "k35n", "k16l", "v32s", "s45t", "s20r", "k24b", "v64x", "s50v"].includes(init.get('car'))?init.get('car'):'';
const states=()=>new URLSearchParams({route:active.id,...(car?{car}:{}),view:$('cam').value,weather:$('weather').value,...(rev()?{reverse:1}:{})});
const clickEntry=c=>{select(c);drawer(false);if(strip.matches)window.scrollTo(0,0)};
function drawer(open){
 document.body.classList.toggle('open',open);$('pick').setAttribute('aria-expanded',String(open));
 if(open){$('roads').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});$('close').focus({preventScroll:true})}
 else if(strip.matches)$('pick').focus({preventScroll:true})
}
$('pick').onclick=()=>drawer(true); $('close').onclick=()=>drawer(false);
addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('open'))drawer(false)});
strip.addEventListener?.('change',()=>drawer(false));
function append(){
 $('more')?.remove();
 const next=Math.min(shown.length,loaded+60),batch=document.createDocumentFragment();
 for(;loaded<next;loaded++){
  const c=shown[loaded],b=el('button');b.dataset.code=c.id;b.title=c.label+' · '+c.jp;
  if(active===c)b.setAttribute('aria-current','true');
  const parts=[['strong',c.label],['b',km(c.m)],['span',regions[c.r]+(c.ref?' · '+c.ref:'')+' · '+fmt(c.top)+' м'],['small','●'.repeat(c.rank)+'○'.repeat(5-c.rank)]];
  for(const [tag,t] of parts){const item=el(tag);item.textContent=t; b.append(item)}
  b.onclick=()=>clickEntry(c);batch.append(b)
 }
 if(loaded<shown.length){const b=el('button');b.id='more';b.textContent='Показать ещё';b.onclick=append;batch.append(b)}
 $('roads').append(batch)
}
function filter(){
 const q=normalize($('search').value.trim()),zone=+$('region').value,s=+$('sort').value;
 shown=courses.filter(c=>(zone===9||(zone===0?(c.f&2):zone===c.r))&&(!q||c.key.includes(q)));
 if(s>0)shown.sort((a,b)=>s===1?b.m-a.m:s===2?b.top-a.top:b.turns-a.turns);
 $('hits').textContent=fmt(shown.length)+' из '+fmt(courses.length);
 $('roads').replaceChildren();loaded=0;append();
 if(!shown.length){
  let b=el('button');b.textContent='Ничего не найдено. Сбросить фильтры';b.onclick=()=>{$('search').value='';$('region').value='9';filter()};$('roads').append(b)
 }
 $('roads').scrollTop=0;
}
$('search').oninput=()=>{$('region').value=$('search').value?'9':'0';filter()};
$('search').onkeydown=e=>{if(e.key==='Enter'&&shown.length)clickEntry(shown[0])};
$('sort').onchange=$('region').onchange=filter;
$('roads').onscroll=()=>{const box=$('roads');if(box.scrollTop+box.clientHeight>box.scrollHeight-165 && loaded<shown.length)append()};
// One short binary directory built by the exact same turn detector as the game.
// Keep a view into the shared buffer instead of 323k JS objects on a phone.
let bends=null,nearIndex=-1;
const cornerPaths=['','M9 36V22L29 4M14 4H29V19','M6 36V16Q6 11 12 11H33M25 3L33 11L25 19',
 'M6 36V13Q6 1 16 6L31 21M20 21H31V10','M7 36V16C7 0 30 0 30 16V31M23 24L30 31L37 24'];
const shapeName=['','Дуга','Поворот','Крутой','Шпилька'];
function directory(raw){
 const d=new DataView(raw),ids=new Map();
 if(d.getUint32(0,true)!==0x314d444e||d.getUint32(4,true)!==courses.length)throw Error('Map version');
 const decoder=new TextDecoder();let j=8;
 for(let i=0;i<courses.length;i++){
  const n=d.getUint8(j++),id=decoder.decode(new Uint8Array(raw,j,n));j+=n;
  const count=d.getUint16(j,true);j+=2;
  if(ids.has(id)||j+count*4>d.byteLength)throw Error('Map length');
  ids.set(id,{count,at:j});j+=count*4;
 }
 if(j!==raw.byteLength||courses.some(c=>!ids.has(c.id)))throw Error('Wrong courses');
 for(const c of courses){const row=ids.get(c.id);c.turns=row.count;c.at=row.at}
 return d;
}
function roadPoint(ratio){
 const road=data.road;
 let lo=0,hi=road.length-1;
 while(lo<hi){let j=(lo+hi)>>1;if(road[j].dist<ratio)lo=j+1;else hi=j}
 if(lo&&Math.abs(road[lo-1].dist-ratio)<Math.abs(road[lo].dist-ratio))lo--;
 return road[lo];
}
function station(i){
 const j=rev()?active.turns-1-i:i;
 const start=bends.getUint16(active.at+4*j,true)/65535;
 return rev()?1-start:start;
}
function nearTurn(t){
 let lo=0,hi=active.turns-1;
 while(lo<hi){let i=(lo+hi)>>1;if(station(i)<t)lo=i+1;else hi=i}
 return lo&&t-station(lo-1)<station(lo)-t?lo-1:lo;
}
function showCorner(ctx,t){
 const pane=$('cornerline');
 if(!bends||!active.turns){pane.hidden=true;nearIndex=-1;return}
 const back=rev(),i=nearIndex=nearTurn(t),idx=back?active.turns-1-i:i;
 const at=active.at+4*idx,s=station(i),bits=bends.getUint8(at+2),angle=bends.getUint8(at+3),kind=bits&7;
 const right=!!(bits&8)!==back;
 const label=shapeName[kind]+(right?' вправо':' влево');
 const q=states();q.set('turn',String(i+1));
 const action=$('driveCorner');
 action.href='./?'+q;
 action.setAttribute('aria-label','Тренировать вираж '+(i+1)+' · '+label);
 $('previousCorner').disabled=i===0;$('nextCorner').disabled=i+1===active.turns;
 $('cornerName').textContent=label;
 $('cornerRange').textContent='№ '+(i+1)+'  ·  '+angle+'°  ·  '+km(s*active.m);
 $('cornerArrow').setAttribute('d',cornerPaths[kind]);
 $('cornerArrow').setAttribute('transform',right?'':'translate(38 0) scale(-1 1)');
 pane.hidden=false;
 const p=roadPoint(back?1-s:s),[cx,cy]=project(p);
 circle(ctx,cx,cy,7.5,'#0d2230','#61e9ff',1.8);circle(ctx,cx,cy,2.8,'#61e9ff','#61e9ff',.1);
}
function shiftCorner(step){
 const i=nearIndex+step;
 if(!data||!bends||nearIndex<0||i<0||i>=active.turns)return;
 point=station(i)*1000;$('pointer').value=Math.round(point);mark();remember();
}
$('previousCorner').onclick=()=>shiftCorner(-1);
$('nextCorner').onclick=()=>shiftCorner(1);
function remember(){
 if(!active)return;
 const q=states();
 if(point!==350)q.set('at',String(Math.round(point*100)));
 const target='?'+q;
 if(location.search!==target)history.replaceState(null,'',target);
}
function update(){
 const a=active,back=rev(),q=states(),p=back?a.to:a.from,f=back?a.from:a.to;
 $('range').textContent=fmt(p)+' → '+fmt(f)+' м';
 const href=c=>'https://www.openstreetmap.org/?mlat='+c[0]+'&mlon='+c[1]+'#map=15/'+c[0]+'/'+c[1];
 $('start').href=href(back?a.b:a.a); $('finish').href=href(back?a.a:a.b);
 const photos=new URLSearchParams(q);
 photos.set('cam',photos.get('view'));
 photos.delete('view');
 if(point!==350)photos.set('at',String(Math.round(point*100)));
 $('collection').href='garage.html?'+photos+'&v=nd541';
 $('mycar').href='./?'+q+'&garage=1';$('lesson').href='./?'+q+'&lesson=1';
 $('go').href='./?'+q;$('preview').href='./?'+q+'&preview=1';
 remember();
 if(data&&canvas&&profile)mark();
}
function notice(s){clearTimeout(announce);$('note').textContent=s;announce=setTimeout(()=>$('note').textContent=normal,3400)}
$('share').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);notice('Ссылка на трассу скопирована')}catch(e){window.prompt('Ссылка на трассу',location.href)}};
$('direction').onchange=()=>{point=1000-point;$('pointer').value=Math.round(point);update();redraw()};$('cam').onchange=$('weather').onchange=()=>update();
function decode(c,raw){
 const dv=new DataView(raw);
 if(dv.getUint32(0,true)!==0x3250444e||c.i<4||c.n<12||c.i+c.n*8>raw.byteLength)throw Error('Bad road data');
 let i=c.i,x=0,y=0,smallX=Infinity,bigX=-Infinity,smallY=Infinity,bigY=-Infinity,sea=Infinity,top=-Infinity;
 const road=[];
 for(let j=0;j<c.n;j++,i+=8){
  x+=dv.getInt16(i,true)*.05;y+=dv.getInt16(i+2,true)*.05;
  const h=dv.getInt16(i+4,true)*.1;
  smallX=Math.min(x,smallX);bigX=Math.max(x,bigX);smallY=Math.min(y,smallY);bigY=Math.max(y,bigY);sea=Math.min(sea,h);top=Math.max(top,h);
  road.push({x,y,h,type:dv.getUint8(i+7)})
 }
 let dem=null;
 if(c.f&2){
  if(dv.getUint32(i,true)!==0x3158444e)throw Error('Bad terrain');
  const w=dv.getUint16(i+4,true),h=dv.getUint16(i+6,true),s=dv.getInt16(i+8,true),ax=dv.getInt16(i+10,true),ay=dv.getInt16(i+12,true);
  const floor=dv.getInt16(i+18,true)*.1;
  i+=22;
  const z=new Float32Array(w*h);
  for(let j=0;j<z.length;j++,i+=2){const v=dv.getInt16(i,true);z[j]=v===-32768?-1e4:v*.2+floor}
  dem={w,h,s,ax,ay,z}
 }
 let run=0;road[0].dist=0;
 for(let n=1;n<road.length;n++){run+=Math.hypot(road[n].x-road[n-1].x,road[n].y-road[n-1].y);road[n].dist=run}
 for(const k of road)k.dist/=Math.max(.00001,run);
 return {road,smallX,bigX,smallY,bigY,sea,top,dem}
}
function showError(msg,retry){
 $('err').textContent=msg+' ';const b=el('button');b.textContent='Повторить';b.onclick=retry;$('err').appendChild(b)
}
async function select(c,fromSearch=false){
 const id=++seq; active=c;data=null;nearIndex=-1;$('cornerline').hidden=true;
 point=fromSearch&&/^\d{1,6}$/.test(init.get('at')||'')?Math.min(1000,+init.get('at')/100):350;
 $('err').textContent='Читаю профиль трассы…';
 for(const b of $('roads').querySelectorAll('button')){if(b.dataset.code===c.id)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')}
 $('title').textContent=c.label;document.title=c.label+' · Night Drift';
 $('loc').textContent=regions[c.r]+'   /   '+(c.id==='xtsuno'?'Мост':(groups[c.g]||'Дорога'));
 $('native').textContent=c.jp;
 $('ref').textContent=(c.ref?'№ '+c.ref+'  ·  ':'')+fmt(c.top)+' м';
 $('km').textContent=km(c.m);$('bends').textContent=fmt(c.turns);
 $('rank').replaceChildren();$('rank').setAttribute('aria-label',c.rank+' из 5');$('rank').title=c.rank+' из 5';
 for(let n=1;n<=5;n++){let i=el('i');if(n<=c.rank)i.className='on';$('rank').append(i)}
 $('direction').disabled=!!(c.f&1);
 $('direction').options[0].textContent=(c.f&1)?'В одну сторону':'Прямое';
 $('direction').value=fromSearch&&init.get('reverse')==='1'&&!(c.f&1)?'1':'0';
 $('weather').value=(fromSearch&&climates.includes(init.get('weather'))?init.get('weather'):climates[c.weather])||'rain';
 if(fromSearch&&/^[0-4]$/.test(init.get('view')||''))$('cam').value=init.get('view');
 update();
 $('measure').textContent='';$('pointer').disabled=true;
 for(let id of ['terrain','profile']){const canvas=$(id);canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height)}
 try{
  if(page!==c.pack){
   const ref='StreamingAssets/Routes/nd-'+String(c.pack).padStart(4,'0')+'.bytes?r=nd2';
   const r=await fetch(ref);
   if(!r.ok)throw Error(r.status); const raw=await r.arrayBuffer();if(id!==seq)return;
   cache=raw;page=c.pack
  }
  data=decode(c,cache);$('err').textContent='';
  $('pointer').disabled=false;$('pointer').value=Math.round(point);redraw();
 }catch(e){if(id===seq){page=-1;showError('Не удалось прочитать дорогу.',()=>select(c))}}
}
function plate(id){
 const root=$(id),w=root.clientWidth,h=root.clientHeight,ratio=Math.min(2.5,devicePixelRatio||1);
 const c=el('canvas');root.width=c.width=Math.round(w*ratio);root.height=c.height=Math.round(h*ratio);
 const ctx=c.getContext('2d');ctx.scale(ratio,ratio);
 return {root,c,w,h,ratio,ctx}
}
function grid(ctx,w,h){
 ctx.strokeStyle='rgba(149,182,207,.08)';ctx.lineWidth=1;
 ctx.beginPath();
 for(let i=w/2%46;i<w;i+=46){ctx.moveTo(i,0);ctx.lineTo(i,h)}
 for(let j=h/2%46;j<h;j+=46){ctx.moveTo(0,j);ctx.lineTo(w,j)}
 ctx.stroke()
}
function hillshade(ctx,W,H,d,scale,x0,y0){
 const {s,w,h,z,ax,ay}=d;
 const c=el('canvas');c.width=w;c.height=h;
 const g=c.getContext('2d'),p=g.createImageData(w,h),pix=p.data;
 const low=data.sea,range=Math.max(50,data.top-low);
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=x+y*w,v=z[i],at=((h-y-1)*w+x)*4;
  const dx=z[i+1]-z[i-1],dy=z[i+w]-z[i-w],extra=Math.min(x,y,w-x,h-y,16);
  let r,b,k;
  if(v<-9000){r=14;k=52;b=75}
  else{
   const slope=Math.max(-1,Math.min(1,(dx-dy)*.41/s));
   const height=Math.max(0,Math.min(1,(v-low)/range));
   const ring=Math.floor(z[i+1]/40)!==Math.floor(v/40)||Math.floor(z[i+w]/40)!==Math.floor(v/40);
   const t=slope*31+height*18+(ring?8:0)+4;
   r=14+t*.85;k=26+t*1.2;b=37+t*1.52
  }
  pix[at]=r;pix[at+1]=k;pix[at+2]=b;pix[at+3]=Math.round(244*extra/16)
 }
 g.putImageData(p,0,0);
 ctx.drawImage(c,x0+(ax-s*.5)*scale,y0-(ay+(h-.5)*s)*scale,w*s*scale,h*s*scale);
}
function circle(ctx,x,y,r,fill,border,line=1){
 ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
 if(border){ctx.strokeStyle=border;ctx.lineWidth=line;ctx.stroke()}
}
function pin(ctx,p,letter,colour){
 circle(ctx,p[0],p[1],10,colour,'#0b141d',2);
 ctx.fillStyle='#0a111a';ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font='bold 12px system-ui';ctx.fillText(letter,p[0],p[1]+.2)
}
function map(){
 canvas=plate('terrain');
 const {w,h,ctx}=canvas, {road,smallX,bigX,smallY,bigY,dem}=data;
 const scale=Math.min((w-62)/Math.max(10,bigX-smallX),(h-84)/Math.max(10,bigY-smallY));
 const x0=w/2-(smallX+bigX)*.5*scale, y0=(h+8)/2+(smallY+bigY)*.5*scale;
 project=p=>[x0+p.x*scale,y0-p.y*scale];
 const bg=ctx.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#162637');bg.addColorStop(.7,'#0e1823');bg.addColorStop(1,'#142432');
 ctx.fillStyle=bg;ctx.fillRect(0,0,w,h);
 if(dem)hillshade(ctx,w,h,dem,scale,x0,y0);
 grid(ctx,w,h);
 const path=new Path2D();path.moveTo(...project(road[0]));
 for(const pt of road)path.lineTo(...project(pt));
 ctx.lineCap=ctx.lineJoin='round';
 const route=ctx.createLinearGradient(...project(road[0]),...project(road[road.length-1]));
 route.addColorStop(0,rev()?'#ff7742':'#63e1ff');route.addColorStop(.45,'#fffaf4');route.addColorStop(1,rev()?'#5ddff6':'#ff8659');
 for(const [line,colour] of [[8,'rgba(0,4,10,.26)'],[5,'#07111e'],[2.65,route]]){ctx.strokeStyle=colour;ctx.lineWidth=line;ctx.stroke(path)}
 for(const [i,flag] of [[0,!rev()],[road.length-1,rev()]])pin(ctx,project(road[i]),flag?'A':'B',flag?'#61dcf7':'#ff7741');
}
function graph(){
 profile=plate('profile');
 const {ctx,w,h}=profile,{sea,top,road}=data;
 const start=rev()?road.slice().reverse():road,span=top-sea||1;
 const grad=ctx.createLinearGradient(0,0,0,h);grad.addColorStop(0,'rgba(71,184,217,.36)');grad.addColorStop(1,'rgba(64,174,203,.045)');
 ctx.beginPath();ctx.moveTo(0,h);
 for(let i=0;i<start.length;i++)ctx.lineTo(w*(rev()?1-start[i].dist:start[i].dist),h-4-(h-10)*(start[i].h-sea)/span);
 ctx.lineTo(w,h);ctx.strokeStyle='#77c6de';ctx.lineWidth=1.45;ctx.lineJoin='round';ctx.fillStyle=grad;ctx.fill();ctx.stroke()
}
function blit(pic){
 const ctx=pic.root.getContext('2d');
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,pic.c.width,pic.c.height);ctx.drawImage(pic.c,0,0);ctx.scale(pic.ratio,pic.ratio);return ctx
}
function mark(){
 if(!data||!profile||!canvas)return;
 const t=point/1000,{road,top,sea}=data,p=roadPoint(rev()?1-t:t);
 const ctx=blit(canvas),[x,y]=project(p);
 if(t>.018&&t<.982){circle(ctx,x,y,10,'#ff7c5244','#ff9251cc',1);circle(ctx,x,y,4.5,'#ff7639','white',1.8)}
 showCorner(ctx,t);
 const k=blit(profile),s=profile.w*t,f=profile.h;
 k.strokeStyle='#fc8246';k.lineWidth=1.5;k.beginPath();k.moveTo(s,0);k.lineTo(s,f);k.stroke();
 circle(k,s,f-4-(f-10)*(p.h-sea)/(top-sea||1),3.5,'#ff7639','white');
 const out=km(active.m*t)+'  ·  '+fmt(Math.round(p.h))+' м'+(p.type&1?'  ·  тоннель':p.type&2?'  ·  мост':'');
 $('measure').textContent=out;$('pointer').setAttribute('aria-valuetext',out);
}
function redraw(){if(!data)return;map();graph();mark()}
$('pointer').onchange=remember;
$('pointer').oninput=()=>{point=+$('pointer').value;mark()};
$('terrain').onclick=e=>{
 if(!data)return;let ptr=0,best=Infinity;const rect=$('terrain').getBoundingClientRect();
 const dx=e.clientX-rect.left,dy=e.clientY-rect.top;
 for(let i=0;i<data.road.length;i++){const [x,y]=project(data.road[i]),dd=(dx-x)**2+(dy-y)**2;if(dd<best){best=dd;ptr=i}}
 point=1000*data.road[ptr].dist;if(rev())point=1000-point;
 $('pointer').value=Math.round(point);mark();remember()
};
let ts;addEventListener('resize',()=>{clearTimeout(ts);ts=setTimeout(redraw,99)});
async function run(){
 try{
  const resp=await fetch('book.json?v=nd2');if(!resp.ok)throw Error(resp.status);
  const table=await resp.json();courses=table.map(([id,label,jp,ref,r,g,weather,rank,f,turns,from,to,top,m,pack,i,n,lat,lon,endLat,endLon,alias])=>({id,label,jp,ref,r,g,weather,rank,f,turns,from,to,top,m,pack,i,n,a:[lat,lon],b:[endLat,endLon],key:normalize([label,id,jp,ref,alias,regions[r]].join('|'))}));
  $('all').textContent=fmt(courses.length);
  active=courses.find(c=>c.id===init.get('route'))||courses[0];
  if(!(active.f&2))$('region').value=active.r;filter();
  if(shown.indexOf(active)>=loaded){$('search').value=active.id;$('region').value=9;filter()}
  $('roads').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'});
  const request=fetch('turns.bytes?v=26').then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer()}).then(raw=>{
   bends=directory(raw);
   $('bends').textContent=fmt(active.turns);
   if(+$('sort').value===3)filter();
   mark();
  }).catch(()=>{$('cornerline').hidden=true;notice('Карта виражей недоступна. Сами трассы можно открыть.')});
  await select(active,true);await request;
 }catch(e){$('title').textContent='Атлас трасс';showError('Не удалось загрузить каталог.',run)}
}
run()
})();
