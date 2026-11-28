// PORTFOLIO
$('loadWallet').onclick=async()=>{
  const w=$('wallet').value.trim(); if(!w) return; store.set('ed_wallet',w);
  const btn=$('loadWallet'); btn.disabled=true; $('pStatus').className='status'; $('pStatus').textContent='Fetching assets…';
  $('pSummary').innerHTML='';$('pAssets').innerHTML='';
  try{
    const all=await pageAll('getAssetsByOwner',{ownerAddress:w,displayOptions:{showUnverifiedCollections:true}},n=>$('pStatus').textContent=`Fetched ${n} assets…`);
    const mine=all.map(a=>({a,c:colOf(a)})).filter(x=>x.c&&!x.a.burnt);
    const by={};COLS.forEach(c=>by[c.id]={c,n:0});
    let T={tickets:0,materials:0,credits:0,packs:0,cards:0,unclaimed:0};
    mine.forEach(({a,c})=>{by[c.id].n++;const r=rewards(attrs(a));
      if(['origin','bundle','pack','premium'].includes(c.id)){T.packs+=r.packs;T.cards+=r.cards}
      T.tickets+=r.tickets;T.materials+=r.materials;T.credits+=r.credits;if(!r.claimed&&(r.tickets||r.materials))T.unclaimed++});
    const holderUnits=by.grimoire.n+by.pfp.n;
    $('pSummary').innerHTML=
      COLS.map(c=>`<div class="card"><h3>${c.name}</h3><div class="big">${by[c.id].n}</div></div>`).join('')+
      `<div class="card"><h3>Unclaimed Genesis tickets</h3><div class="big">${fmt(T.tickets)}</div></div>
       <div class="card"><h3>Unclaimed materials</h3><div class="big">${fmt(T.materials)}</div></div>
       <div class="card"><h3>Genesis credits (boxes)</h3><div class="big">${fmt(T.credits)}</div></div>
       <div class="card"><h3>Unopened packs / cards</h3><div class="big">${fmt(T.packs)} / ${fmt(T.cards)}</div></div>
       <div class="card"><h3>Holder units (Grimoire+PFP)</h3><div class="big">${holderUnits}</div><span class="mut">= weekly premium pack eligibility</span></div>`;
    $('pAssets').innerHTML=mine.map(({a,c})=>{const at=attrs(a),r=rewards(at);
      return `<div class="card nft"><img loading="lazy" src="${esc(img(a))}" alt=""><div class="n">${esc(nm(a))}</div>
      <div><span class="tag">${esc(c.name)}</span>${at['Variant']?`<span class="tag">${esc(at['Variant'])}</span>`:''}${at['Family']?`<span class="tag">${esc(at['Family'])}</span>`:''}
      ${at['Genesis Claim Status']?`<span class="tag ${r.claimed?'bad':'ok'}">${esc(at['Genesis Claim Status'])}</span>`:''}</div>
      ${(r.tickets||r.materials)?`<div class="mut">🎟 ${fmt(r.tickets)} · ⚒ ${fmt(r.materials)}</div>`:''}
      <a class="mono" href="https://solscan.io/token/${esc(a.id)}" target="_blank" rel="noopener">${short(a.id)}</a></div>`}).join('')||'<p class="mut">No Everdraw assets in this wallet.</p>';
    $('pStatus').textContent=`${mine.length} Everdraw assets out of ${all.length} total.`;
  }catch(e){$('pStatus').className='status err';$('pStatus').textContent=e.message}
  btn.disabled=false;
};

