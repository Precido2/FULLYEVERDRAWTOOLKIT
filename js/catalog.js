// ---------- CARD CATALOG (assets.everdraw.io) ----------
const CARD_IMG=id=>`https://assets.everdraw.io/v1/cards/${id}.png`;
const CARD_JSON=id=>`https://assets.everdraw.io/packs/v1/cards/${id}.json`;
let CATALOG={};
try{const c=JSON.parse(store.get('ed_cards_v1')||'null');if(c&&Date.now()-c.t<7*864e5)CATALOG=c.cards||{}}catch{}
const card=id=>CATALOG[id]||null;
function parseCard(j,id){const a={};(j.attributes||[]).forEach(x=>a[x.trait_type]=x.value);
  return{id:+id,name:j.name||('#'+id),img:j.image||CARD_IMG(id),rarity:a.rarity||'',kind:a.kind||'',skill:a.skill||'',trait:a.trait||'',desc:j.description||''}}
let catLoading=null;
function catStatus(m){document.querySelectorAll('.catStatus').forEach(e=>e.textContent=m);setRateMsg&&0}
async function loadCatalog(force=false){
  if(catLoading)return catLoading;
  if(!force&&Object.keys(CATALOG).length>100){fillPickers();return}
  catLoading=(async()=>{
    if(backendOn()){ // the server keeps the catalog in the database: ONE request instead of ~600
      try{const j=await backend('catalog',{refresh:force});
        if(j.cards&&Object.keys(j.cards).length>20){CATALOG=j.cards;store.set('ed_cards_v1',JSON.stringify({t:Date.now(),cards:CATALOG}));
          catStatus(`Catalog: ${Object.keys(CATALOG).length} cards`);fillPickers();emit('ed:catalog');if(lastCutoff)renderFeed(lastCutoff);return}
      }catch(e){}
    }
    const found={};let miss=0,id=1,fails=0,maxSeen=0;const CONC=16;
    while(true){
      const ids=Array.from({length:CONC},(_,k)=>id+k);id+=CONC;
      const res=await Promise.all(ids.map(async i=>{try{const r=await fetch(CARD_JSON(i));if(!r.ok)return null;return parseCard(await r.json(),i)}catch(e){fails++;return null}}));
      res.forEach((c,k)=>{if(c){found[ids[k]]=c;maxSeen=ids[k];miss=0}else miss++});
      catStatus(`Catalog: ${Object.keys(found).length} cards (scanning #${id})…`);
      if(fails>=CONC&&!Object.keys(found).length)throw new Error('Card JSON blocked by browser (CORS) — images still show, names unavailable');
      if((maxSeen>500&&miss>=64)||id>2000)break;
    }
    CATALOG=found;store.set('ed_cards_v1',JSON.stringify({t:Date.now(),cards:found}));
    catStatus(`Catalog: ${Object.keys(found).length} cards loaded`);fillPickers();emit('ed:catalog');
    if(lastCutoff)renderFeed(lastCutoff);
  })().catch(e=>catStatus(e.message)).finally(()=>catLoading=null);
  return catLoading;
}
document.querySelectorAll('.catBtn').forEach(b=>b.onclick=()=>loadCatalog(true));
const RANK={Legendary:3,Epic:2,Rare:1,Common:0};
function optList(kindTest){
  return Object.values(CATALOG).filter(c=>kindTest(c.kind)).sort((a,b)=>(RANK[b.rarity]??-1)-(RANK[a.rarity]??-1)||a.name.localeCompare(b.name))
    .map(c=>`<option value="${c.id}">${esc(c.name)} · ${c.rarity} · #${c.id}${c.skill?` · ${esc(c.skill)}/${esc(c.trait)}`:''}</option>`).join('');
}
function fillPickers(){
  if(!Object.keys(CATALOG).length)return;
  const keep=s=>s.value;
  const q=$('qCard'),qv=keep(q);q.innerHTML='<option value="">— pick a quest —</option>'+optList(k=>/quest/i.test(k));q.value=qv;
  document.querySelectorAll('.heroPick').forEach(s=>{const v=s.value;s.innerHTML='<option value="">— any —</option>'+optList(k=>/^hero$/i.test(k));s.value=v});
  document.querySelectorAll('.equipPick').forEach(s=>{const v=s.value;s.innerHTML='<option value="">— none / manual —</option>'+optList(k=>/equip/i.test(k));s.value=v});
  catStatus(`Catalog: ${Object.keys(CATALOG).length} cards`);
}
function setImg(el,id,cls){if(!id){el.style.display='none';return}el.src=CARD_IMG(id);el.style.display='';el.className=(cls||'')+' r-'+(card(id)?.rarity||'')}
function applyPicks(){
  const qid=$('qCard').value,q=card(qid);
  setImg($('qImg'),qid);
  if(q){if(RAR.includes(q.rarity))$('qRar').value=q.rarity;$('qMeta').innerHTML=`<b>${esc(q.name)}</b> · ${q.rarity} ${esc(q.kind)} · needs skill <b>${esc(q.skill)}</b>, trait <b>${esc(q.trait)}</b>`}
  else $('qMeta').textContent=qid?'#'+qid:'';
  for(const i of [1,2,3]){
    const hid=$(`h${i}card`).value,h=card(hid),eid=$(`h${i}ecard`).value,e=card(eid);
    setImg($(`h${i}img`),hid);setImg($(`h${i}eimg`),eid,'eq');
    if(h){if(RAR.includes(h.rarity))$(`h${i}r`).value=h.rarity;
      if(q){$(`h${i}s`).checked=!!h.skill&&h.skill===q.skill;$(`h${i}t`).checked=!!h.trait&&h.trait===q.trait}}
    if(e&&RAR.includes(e.rarity))$(`h${i}e`).value=e.rarity;
    $(`h${i}meta`).innerHTML=h?`<b>${esc(h.name)}</b> · ${h.rarity} · ${esc(h.skill)}/${esc(h.trait)}${q?` ${h.skill===q.skill?'✅skill':''} ${h.trait===q.trait?'✅trait':''}`:''}${e?`<br>⚔ ${esc(e.name)} (${e.rarity})`:''}`:(e?`⚔ ${esc(e.name)} (${e.rarity})`:'');
  }
  calcQuest();
}
$('qCard').addEventListener('change',applyPicks);
document.querySelectorAll('.heroPick,.equipPick').forEach(s=>s.addEventListener('change',applyPicks));
fillPickers();
document.querySelector('[data-t=quest]').addEventListener('click',()=>{if(!Object.keys(CATALOG).length)loadCatalog()});
// send a feed party into the calculator
function partyToCalc(runId){
  const r=RUNS[runId];if(!r||!r.party)return;
  if(r.quest)$('qCard').value=String(r.quest);
  r.party.slice(0,3).forEach((p,k)=>{const i=k+1;$(`h${i}on`).checked=true;$(`h${i}card`).value=String(p.hero);$(`h${i}ecard`).value=p.equip?String(p.equip):'';$(`h${i}rec`).checked=false});
  for(let i=r.party.length+1;i<=3;i++)$(`h${i}on`).checked=false;
  document.querySelector('[data-t=quest]').click();applyPicks();
}

