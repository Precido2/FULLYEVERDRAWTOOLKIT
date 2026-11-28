// QUEST ODDS
const DIFF={'Very Easy':52,'Easy':47,'Normal':37,'Hard':27,'Very Hard':22};
const RAR=['Common','Rare','Epic','Legendary'];
const GAP=[[0,-10,-35,-65],[5,0,-10,-35],[10,5,0,-10],[15,10,5,0]]; // [hero][quest]
const EQ={Common:[8,4],Rare:[12,6],Epic:[24,12],Legendary:[32,16]};
$('qDiff').innerHTML=Object.keys(DIFF).map(d=>`<option ${d==='Normal'?'selected':''}>${d}</option>`).join('');
$('qRar').innerHTML=RAR.map(r=>`<option>${r}</option>`).join('');
// chip controls mirror the (hidden) selects so the rest of the app keeps working with the same ids
function drawChips(){document.querySelectorAll('#quest .chips').forEach(box=>{
  const sel=$(box.dataset.for);box.innerHTML=[...sel.options].map(o=>`<button type="button" class="chip ${box.classList.contains('rar')?'c-'+o.value:''} ${o.value===sel.value?'on':''}" data-v="${esc(o.value)}">${esc(o.textContent)}</button>`).join('')})}
document.querySelectorAll('#quest .chips').forEach(box=>box.addEventListener('click',e=>{
  const b=e.target.closest('.chip');if(!b)return;const sel=$(box.dataset.for);sel.value=b.dataset.v;sel.dispatchEvent(new Event('change',{bubbles:true}));sel.dispatchEvent(new Event('input',{bubbles:true}));drawChips()}));
drawChips();
const slotHtml=i=>`<div class="slot" id="slot${i}">
  <div class="slot-top">
    <div class="slot-art"><img id="h${i}img" alt="" style="display:none"><div class="slot-empty" id="h${i}ph">＋</div><img id="h${i}eimg" class="eq" alt="" style="display:none"></div>
    <div class="slot-info"><div class="slot-title">Hero ${i}</div><div class="meta" id="h${i}meta">Pick a hero card, or set the rarity below.</div>
      <label class="sw"><input type="checkbox" id="h${i}on" checked><span class="knob"></span><span>In party</span></label></div>
  </div>
  <select id="h${i}card" class="heroPick"><option value="">Hero card — any —</option></select>
  <select id="h${i}ecard" class="equipPick"><option value="">Equipment card — none / manual —</option></select>
  <div class="slot-sel"><div><label>Hero rarity</label><select id="h${i}r">${RAR.map(r=>`<option>${r}</option>`).join('')}</select></div>
    <div><label>Equipment rarity</label><select id="h${i}e"><option value="">None</option>${RAR.map(r=>`<option>${r}</option>`).join('')}</select></div></div>
  <div class="chiprow">
    <label class="chipcb"><input type="checkbox" id="h${i}s"><span>Skill match +5%</span></label>
    <label class="chipcb"><input type="checkbox" id="h${i}t"><span>Trait match +5%</span></label>
    <label class="chipcb"><input type="checkbox" id="h${i}rec" checked><span>Recommended item</span></label>
  </div>
  <div class="surv"><div class="surv-top"><span class="mut">Survival</span><b id="h${i}out">–</b></div><div class="bar"><i id="h${i}bar" style="width:0"></i></div></div>
</div>`;
$('qHeroes').innerHTML=[1,2,3].map(slotHtml).join('');
const RING=2*Math.PI*58;
function verdict(p){return p>=90?['Near-certain','#5be3a1']:p>=70?['Strong odds','#8be36b']:p>=50?['Coin-flip plus','#ffd166']:p>=30?['Risky','#ff9d4d']:['Long shot','#ff6b8b']}
function calcQuest(){
  const base=DIFF[$('qDiff').value],qr=RAR.indexOf($('qRar').value);let fail=1,n=0,exp=0;
  for(const i of [1,2,3]){
    const on=$(`h${i}on`).checked;$(`slot${i}`).classList.toggle('off',!on);
    if(!on){$(`h${i}out`).textContent='—';$(`h${i}bar`).style.width='0';continue}
    const hr=RAR.indexOf($(`h${i}r`).value),e=$(`h${i}e`).value;
    let s=base+GAP[hr][qr]+($(`h${i}s`).checked?5:0)+($(`h${i}t`).checked?5:0)+(e?EQ[e][$(`h${i}rec`).checked?0:1]:0);
    s=Math.max(5,Math.min(95,s));fail*=1-s/100;exp+=s/100;n++;
    $(`h${i}out`).textContent=s+'%';$(`h${i}bar`).style.width=s+'%';$(`h${i}bar`).style.background=verdict(s)[1];
  }
  const p=n?(1-fail)*100:0,[word,col]=verdict(p);
  $('qRes').textContent=n?p.toFixed(1)+'%':'–';$('qBar').style.width=p+'%';
  $('qRing').style.strokeDasharray=RING;$('qRing').style.strokeDashoffset=RING*(1-p/100);$('qRing').style.stroke=col;
  $('qResult').style.setProperty('--g',col);$('qVerdict').textContent=n?word:'Add a hero';
  $('qExp').textContent=n?`${exp.toFixed(2)} of ${n}`:'–';$('qDie').textContent=n?(fail*100).toFixed(1)+'%':'–';$('qSize').textContent=n||'–';
  $('qDetail').textContent=n?'':'Switch at least one hero on to see the odds.';
  for(const i of [1,2,3]){const has=$(`h${i}img`).style.display!=='none';$(`h${i}ph`).style.display=has?'none':''}
  $('qPh').style.display=$('qImg').style.display==='none'?'':'none';
  drawChips();
}
document.getElementById('quest').addEventListener('input',calcQuest);
document.getElementById('quest').addEventListener('change',()=>{drawChips();calcQuest()});
// one-click: load the party from a recent live run
function renderRecent(){
  const box=$('qRecent');if(!box)return;
  const runs=Object.values(RUNS).filter(r=>r.party&&r.party.length).sort((a,b)=>runTime(b)-runTime(a)).slice(0,8);
  if(!runs.length)return;
  box.innerHTML=runs.map(r=>{const res=r.survivors?(r.survivors.some(Boolean)?'WIN':'LOSS'):r.status;
    return`<button type="button" class="rp-item" data-run="${esc(r.run)}" title="Load this party into the calculator">
      <span class="rp-cards">${r.party.slice(0,3).map(p=>`<img src="${CARD_IMG(p.hero)}" alt="" loading="lazy" decoding="async" width="34" height="48" onerror="this.style.visibility='hidden'">`).join('')}</span>
      <span class="rp-meta"><b class="${res}">${esc(res)}</b><small>${r.player?short(r.player):''}</small></span></button>`}).join('');
  box.querySelectorAll('.rp-item').forEach(b=>b.onclick=()=>partyToCalc(b.dataset.run));
}
window.renderRecent=renderRecent;
document.querySelector('[data-t=quest]').addEventListener('click',()=>{renderRecent()});
calcQuest();
