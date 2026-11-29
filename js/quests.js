// Build quest runs from decoded txs
// Card ids are TYPES (copies allowed): the chain says how many copies of a slot came back, not WHICH copy lived.
// Among identical copies the LOWEST draws lived (a hero survives when draws[i+1] < its chance). If the draws are
// missing we fall back to the old behaviour (first copies). Exact when copies carry identical gear, best guess otherwise.
function pickSurvivors(party,left,draws){
  const by={};party.forEach((p,i)=>{(by[p.hero-1]=by[p.hero-1]||[]).push(i)});
  const out=new Array(party.length).fill(false);
  for(const s of Object.keys(by)){
    const idx=by[s],m=Math.min(left[s]||0,idx.length);
    const ok=idx.length>1&&Array.isArray(draws)&&idx.every(i=>typeof draws[i+1]==='number');
    const order=ok?[...idx].sort((a,b)=>draws[a+1]-draws[b+1]||a-b):idx;
    for(let k=0;k<m;k++)out[order[k]]=true;
    left[s]=(left[s]||0)-m;
  }
  return out;
}
function buildRuns(txs,runs={}){
  for(const {sig,tx} of txs){
    const t=tx.blockTime,ixs=tx.transaction.message.instructions||[],inner=tx.meta?.innerInstructions||[];
    const invIxs=inner.flatMap(g=>g.instructions).filter(x=>x.programId===INV_PROGRAM).map(x=>decodeInvIx(x.data)).filter(Boolean);
    for(const ix of ixs){
      if(ix.programId!==QUEST_PROGRAM||!ix.data)continue;
      const d=decodeQuestIx(ix.data,ix.accounts||[]);if(!d||!d.run)continue;
      const r=runs[d.run]=runs[d.run]||{run:d.run};
      if(d.name==='start_quest'){Object.assign(r,{player:d.player,quest:d.quest,party:d.party,op:d.op,rules:d.rules,started:t,startSig:sig})}
      if(d.name==='resolve_quest'){Object.assign(r,{draws:d.draws,resolved:t,resolveSig:sig})}
      if(d.name==='settle_quest'){
        r.player=r.player||d.player;r.settled=t;r.settleSig=sig;
        const ret=invIxs.find(x=>x.name==='return_items');r.returned=ret?ret.items:[];
        const gr=invIxs.filter(x=>x.name==='grant');r.grants=gr.map(g=>g.vals);
      }
    }
  }
  // derive survivors where possible
  for(const r of Object.values(runs)){
    if(r.party&&r.returned){
      // ids are card TYPES (copies allowed) -> count returned amounts per slot
      const left={};r.returned.forEach(x=>left[x.slot]=(left[x.slot]||0)+x.amt);
      r.survivors=pickSurvivors(r.party,left,r.draws);
      r.party.forEach(p=>{if(p.equip){const s=p.equip-1;if(left[s]>0)left[s]--}}); // surviving gear
      const partySlots=new Set(r.party.flatMap(p=>[p.hero-1,p.equip-1]));
      r.loot=Object.entries(left).filter(([s,a])=>a>0&&!partySlots.has(+s)).map(([s,a])=>({slot:+s,amt:a}));
    }
    r.status=r.settled?'settled':r.resolved?'resolved':r.started?'running':'partial';
  }
  return runs;
}
const ago=t=>{if(!t)return'–';const s=Math.floor(Date.now()/1000-t);return s<60?s+'s':s<3600?Math.floor(s/60)+'m':s<86400?Math.floor(s/3600)+'h':Math.floor(s/86400)+'d'};
const sx=s=>s?`<a class="mono" href="https://solscan.io/tx/${s}" target="_blank" rel="noopener">${s.slice(0,6)}</a>`:'';
function cardTip(id){const c=typeof card==='function'?card(id):null;return c?`${c.name} · ${c.rarity} ${c.kind}${c.skill?` · ${c.skill}/${c.trait}`:''} (#${id})`:'#'+id}
function partyCell(r){
  if(!r.party)return'–';
  return `<div class="party">${r.party.map((p,i)=>{const s=r.survivors?r.survivors[i]:null;const c=typeof card==='function'?card(p.hero):null;
    return `<div class="cc${s===false?' dead':''}" title="${esc(cardTip(p.hero))}${p.equip?'\n⚔ '+esc(cardTip(p.equip)):''}">
      <img class="h r-${c?.rarity||''}" loading="lazy" src="${CARD_IMG(p.hero)}" alt="H${p.hero}" onerror="this.style.opacity=.3">
      ${p.equip?`<img class="e" loading="lazy" src="${CARD_IMG(p.equip)}" alt="E${p.equip}" onerror="this.style.display='none'">`:''}
      ${s===null?'':`<span class="x">${s?'🟢':'💀'}</span>`}</div>`}).join('')}
    <a href="#" class="mut" data-calc="${esc(r.run)}" title="Open in Quest Odds">🧮</a></div>`;
}
function questCell(r){
  if(r.quest==null)return'–';const c=typeof card==='function'?card(r.quest):null;
  return `<div class="qc" title="${esc(cardTip(r.quest))}"><img class="r-${c?.rarity||''}" loading="lazy" src="${CARD_IMG(r.quest)}" alt="" onerror="this.style.display='none'"><div>${c?esc(c.name):'#'+r.quest}<div class="meta">${c?`${c.rarity} · ${esc(c.skill)}/${esc(c.trait)}`:''}</div></div></div>`;
}
function runRow(r,showPlayer=true){
  const surv=r.survivors?`${r.survivors.filter(Boolean).length}/${r.survivors.length}`:(r.party?'⏳':'');
  const ok=r.survivors?(r.survivors.some(Boolean)?'<span class="tag ok">WIN</span>':'<span class="tag bad">LOSS</span>'):`<span class="tag">${r.status}</span>`;
  return `<tr>${showPlayer?`<td class="mono">${r.player?`<a href="#" data-w="${esc(r.player)}">${short(r.player)}</a>`:'–'}</td>`:''}
   <td>${questCell(r)}</td><td>${partyCell(r)}</td>
   <td>${surv}</td><td>${ok}</td><td class="mono">${r.draws?r.draws.join(','):'–'}</td>
   <td>${r.loot&&r.loot.length?r.loot.map(x=>{const c=typeof card==='function'?card(x.slot+1):null;return `<span title="${esc(cardTip(x.slot+1))}">${c?esc(c.name):'#'+(x.slot+1)}×${x.amt}</span>`}).join(' '):'–'}</td>
   <td>${ago(r.settled||r.resolved||r.started)}</td><td>${sx(r.startSig)} ${sx(r.resolveSig)} ${sx(r.settleSig)}</td></tr>`;
}
const RUN_HEAD=(p=true)=>`<tr>${p?'<th>Player</th>':''}<th>Quest</th><th>Party (hero + equipment)</th><th>Survived</th><th>Result</th><th>Draws</th><th>Loot</th><th>Age</th><th>Txs (start/resolve/settle)</th></tr>`;
function hookWalletLinks(el){el.querySelectorAll('a[data-w]').forEach(x=>x.onclick=e=>{e.preventDefault();$('wqWallet').value=x.dataset.w;document.querySelector('[data-t=wquests]').click();$('wqBtn').click()});
  el.querySelectorAll('a[data-calc]').forEach(x=>x.onclick=e=>{e.preventDefault();partyToCalc(x.dataset.calc)})}
function runStats(list){
  const s=list.filter(r=>r.survivors);const wins=s.filter(r=>r.survivors.some(Boolean)).length;
  const heroes=s.reduce((a,r)=>a+r.party.length,0),lost=s.reduce((a,r)=>a+r.survivors.filter(x=>!x).length,0);
  return{total:list.length,settled:s.length,wins,losses:s.length-wins,heroes,lost,running:list.filter(r=>r.status!=='settled').length};
}

// QUEST FEED
let feedTimer=null;
const RUNS={};          // persistent run map (merged across loads)
const FILLED=new Set(); // runs whose history we already looked up
async function fillPartial(list,statusEl,max=40){
  const need=list.filter(r=>!r.party&&(r.resolved||r.settled)&&!FILLED.has(r.run)).slice(0,max);
  for(let i=0;i<need.length;i++){
    statusEl.textContent=`Filling partial runs ${i+1}/${need.length}…`;FILLED.add(need[i].run);
    try{buildRuns(await addrTxs(need[i].run,10),RUNS)}catch(e){if(/429|Rate/.test(e.message))throw e}
  }
  return need.length;
}
const runTime=r=>r.settled||r.resolved||r.started||0;
function filterRuns(list,f,player){
  if(player)list=list.filter(r=>r.player===player);
  if(f==='complete')return list.filter(r=>r.party&&(r.draws||r.settled));
  if(f==='running')return list.filter(r=>r.status==='running');
  if(f==='resolved')return list.filter(r=>r.status==='resolved');
  if(f==='settled')return list.filter(r=>r.status==='settled');
  if(f==='loss')return list.filter(r=>r.survivors&&!r.survivors.some(Boolean));
  return list;
}
function renderFeed(cutoff){
  const all=Object.values(RUNS).filter(r=>runTime(r)>=cutoff).sort((a,b)=>runTime(b)-runTime(a));
  const list=filterRuns(all,$('feedFilter').value,$('feedPlayer').value.trim());
  const st=runStats(all);const players=new Set(all.map(r=>r.player).filter(Boolean));
  const partial=all.filter(r=>!r.party).length;
  $('fSummary').innerHTML=`
   <div class="card"><h3>Quest runs</h3><div class="big">${st.total}</div><span class="mut">${partial} still partial</span></div>
   <div class="card"><h3>Active players</h3><div class="big">${players.size}</div></div>
   <div class="card"><h3>Settled W / L</h3><div class="big">${st.wins} / ${st.losses}</div><span class="mut">${st.settled?(st.wins/st.settled*100).toFixed(0):0}% win</span></div>
   <div class="card"><h3>Hero death rate</h3><div class="big">${st.heroes?(st.lost/st.heroes*100).toFixed(1):0}%</div><span class="mut">${st.lost}/${st.heroes} heroes</span></div>
   <div class="card"><h3>Running / resolved</h3><div class="big">${all.filter(r=>r.status==='running').length} / ${all.filter(r=>r.status==='resolved').length}</div></div>`;
  $('fTable').innerHTML=RUN_HEAD()+(list.slice(0,feedShow).map(r=>runRow(r)).join('')||'<tr><td colspan="9" class="mut">No runs match this filter.</td></tr>')+(list.length>feedShow?`<tr><td colspan="9"><button class="sec" id="feedMore">Show ${Math.min(500,list.length-feedShow)} more (${list.length-feedShow} hidden)</button></td></tr>`:'');
  const fm=$('feedMore');if(fm)fm.onclick=()=>{feedShow+=500;renderFeed(cutoff)};
  hookWalletLinks($('fTable'));
  return list.length;
}
let lastCutoff=0;
let feedShow=300;
async function loadFeed(){
  const btn=$('feedBtn');if(btn.disabled)return;btn.disabled=true;$('fStatus').className='status';rateMsgEl=$('fStatus');
  try{
    const cutoff=Math.floor(Date.now()/1000)-(+$('feedWin').value);lastCutoff=cutoff;
    if(!Object.keys(CATALOG).length)loadCatalog(); // names/rarity for the card images
    if(backendOn()){
      await RUNS_READY;renderFeed(cutoff);                     // saved data first: instant
      $('fStatus').textContent='Syncing…';
      await loadRuns(cutoff,(a,b)=>$('fStatus').textContent=`Loading runs ${a}${b?'/'+b:''}…`);
      const shown=renderFeed(cutoff);
      $('fStatus').textContent=`${shown} runs · served from the saved database · updated ${new Date().toLocaleTimeString()}`;
    }else{
      const txs=await programTxsSince(cutoff,(a,b,t)=>$('fStatus').textContent=`Loading txs ${a}${t?` · back to ${new Date(t*1000).toLocaleTimeString()}`:''}…`);
      buildRuns(txs,RUNS);renderFeed(cutoff);
      let filled=0;
      if($('feedFill')&&$('feedFill').checked){filled=await fillPartial(Object.values(RUNS).filter(r=>runTime(r)>=cutoff),$('fStatus'));buildRuns([],RUNS)}
      const shown=renderFeed(cutoff);
      $('fStatus').textContent=`${txs.length} txs in window · ${shown} runs shown${filled?` · filled ${filled} partial`:''} · updated ${new Date().toLocaleTimeString()}`;
    }
  }catch(e){$('fStatus').className='status err';$('fStatus').textContent=e.message}
  btn.disabled=false;
}
$('feedFilter').onchange=$('feedPlayer').oninput=()=>{if(lastCutoff)renderFeed(lastCutoff)};
$('feedBtn').onclick=loadFeed;
$('feedAuto').onchange=()=>{clearInterval(feedTimer);if($('feedAuto').checked){loadFeed();feedTimer=setInterval(loadFeed,60000)}};

// WALLET QUESTS (on-chain)
$('wqWallet').value=store.get('ed_wallet')||'';
$('wqBtn').onclick=async()=>{
  const w=$('wqWallet').value.trim();if(!w)return;store.set('ed_wallet',w);
  const btn=$('wqBtn');btn.disabled=true;$('wqStatus').className='status';rateMsgEl=$('wqStatus');$('wqSummary').innerHTML='';$('wqTable').innerHTML='';
  try{
    let list,scanned;
    if(backendOn()){
      const win=$('wqWin').value,since=win==='week'?weeklyReset():win==='0'?0:Math.floor(Date.now()/1000)-(+win);
      list=await loadPlayerRuns(w,since,(a,b)=>$('wqStatus').textContent=`Loading runs ${a}${b?'/'+b:''}…`);scanned='from the saved database';
    }else{
      const txs=await addrTxs(w,+($('wqN')?$('wqN').value:300),(a,b)=>$('wqStatus').textContent=`Scanning txs ${a}/${b}…`);
      const runs=buildRuns(txs);
      const need=($('wqDraws')&&$('wqDraws').checked)?Object.values(runs).filter(r=>!r.draws&&r.run&&r.player===w):[];
      for(let i=0;i<need.length;i++){$('wqStatus').textContent=`Fetching draws ${i+1}/${need.length}…`;buildRuns(await addrTxs(need[i].run,10),runs)}
      list=Object.values(runs).filter(r=>r.player===w).sort((a,b)=>(b.started||b.settled||0)-(a.started||a.settled||0));scanned=txs.length+' wallet txs scanned';
    }
    const st=runStats(list);
    $('wqSummary').innerHTML=`
     <div class="card"><h3>Quests found</h3><div class="big">${st.total}</div></div>
     <div class="card"><h3>Wins / Losses</h3><div class="big">${st.wins} / ${st.losses}</div><span class="mut">${st.settled?(st.wins/st.settled*100).toFixed(0):0}% win rate</span></div>
     <div class="card"><h3>Heroes lost</h3><div class="big">${st.lost}</div><span class="mut">of ${st.heroes} sent</span></div>
     <div class="card"><h3>Open runs</h3><div class="big">${st.running}</div></div>
     <div class="card" id="wqOfficial"><h3>Official score (week)</h3><div class="big">…</div></div>`;
    officialTickets(w).then(d=>{const el=$('wqOfficial');if(!el)return;const c=d?.current;
      el.innerHTML=c?`<h3>Official score (week ${c.week})</h3><div class="big">${fmt(c.score)}</div><span class="mut">rank ${c.rank??'–'} of ${c.entrants} · raffle ${(c.raffle_chance*100).toFixed(2)}%</span>`:'<h3>Official score</h3><div class="big">–</div>'});
    $('wqTable').innerHTML=RUN_HEAD(false)+list.map(r=>runRow(r,false)).join('')||'<tr><td>No quest txs in this range.</td></tr>';
    $('wqStatus').textContent=`${list.length} quests · ${scanned}`;
  }catch(e){$('wqStatus').className='status err';$('wqStatus').textContent=e.message}
  btn.disabled=false;
};
const COMMUNITY='https://www.everdraw-assistant.xyz/api';
$('wqCom').onclick=async()=>{
  const w=$('wqWallet').value.trim();if(!w)return;$('wqStatus').className='status';$('wqStatus').textContent='Loading community stats…';
  try{
    const r=await cfetch(`${COMMUNITY}/quest-stats?wallet=${encodeURIComponent(w)}`);if(!r.ok)throw new Error('HTTP '+r.status);const j=await r.json();const s=j.stats||{};
    $('wqSummary').innerHTML=`
     <div class="card"><h3>Quests (week)</h3><div class="big">${s.quests??'–'}</div><span class="mut">${s.running??0} running</span></div>
     <div class="card"><h3>Win rate</h3><div class="big">${s.winRate!=null?(s.winRate*100).toFixed(1)+'%':'–'}</div><span class="mut">${s.wins}W / ${s.losses}L</span></div>
     <div class="card"><h3>Tickets</h3><div class="big">${fmt(s.tickets)}</div></div>
     <div class="card"><h3>Altar points</h3><div class="big">${fmt(s.altarPoints)}</div></div>
     <div class="card"><h3>Packs won</h3><div class="big">${fmt(s.packs)}</div></div>
     <div class="card"><h3>Heroes lost</h3><div class="big">${fmt(s.heroesLost)}</div></div>
     <div class="card"><h3>By rarity C/R/E/L</h3><div class="big">${(s.byRarity||[]).join(' / ')}</div></div>`;
    const R=['C','R','E','L'];
    $('wqTable').innerHTML='<tr><th>Quest</th><th>Rarity</th><th>Party (bps)</th><th>Survivors</th><th>Result</th><th>Tickets</th><th>Materials</th><th>Pack</th><th>Status</th><th>Run</th></tr>'+(j.recent||[]).map(q=>{
      const sv=(q.party||[]).map((p,i)=>(q.survivor_mask>>i)&1?'🟢':'💀').join('');
      return `<tr><td>${q.quest_id}</td><td>${R[q.rarity]??q.rarity}</td><td>${(q.party||[]).map(p=>`H${p.hero_id} ${(p.survival_bps/100).toFixed(0)}%`).join(' · ')}</td><td>${sv}</td>
      <td>${q.success?'<span class="tag ok">WIN</span>':'<span class="tag bad">LOSS</span>'}</td><td>${fmt(q.tickets_granted??q.tickets)}</td><td>${q.material_amount??''}</td><td>${q.pack_won?'✓':''}</td><td>${esc(q.status)}</td>
      <td class="mono"><a href="https://solscan.io/account/${esc(q.run)}" target="_blank" rel="noopener">${short(q.run)}</a></td></tr>`}).join('');
    $('wqStatus').textContent='Community indexer data (everdraw-assistant.xyz) · survival rule: hero i survives if draws[i+1] < survival_bps[i]';
  }catch(e){$('wqStatus').className='status err';$('wqStatus').textContent='Community API blocked or down ('+e.message+'). Use "Load on-chain".'}
};

