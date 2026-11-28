// SCANNER
$('scanCol').innerHTML=COLS.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
let lastScan=null;
$('scanBtn').onclick=async()=>{
  const c=COLS.find(x=>x.id===$('scanCol').value);const btn=$('scanBtn');btn.disabled=true;$('scanCsv').disabled=true;
  $('sStatus').className='status';$('sStatus').textContent='Scanning…';$('sSummary').innerHTML='';$('sHolders').innerHTML='';$('sTraits').innerHTML='';
  try{
    const all=await pageAll('getAssetsByGroup',{groupKey:'collection',groupValue:c.key},n=>$('sStatus').textContent=`Fetched ${n} items…`);
    const live=all.filter(a=>!a.burnt);
    const holders={};let claimed=0,unclaimed=0,tix=0,mats=0;const traits={};
    live.forEach(a=>{const o=a.ownership?.owner||'?';holders[o]=(holders[o]||0)+1;const at=attrs(a),r=rewards(at);
      if(at['Genesis Claim Status']!=null) r.claimed?claimed++:unclaimed++;tix+=r.tickets;mats+=r.materials;
      for(const[k,v] of Object.entries(at)){if(/mint_index|sku/i.test(k))continue;traits[k]=traits[k]||{};traits[k][v]=(traits[k][v]||0)+1}});
    const hs=Object.entries(holders).sort((a,b)=>b[1]-a[1]);
    const top10=hs.slice(0,10).reduce((s,x)=>s+x[1],0);
    $('sSummary').innerHTML=`
      <div class="card"><h3>Live supply</h3><div class="big">${fmt(live.length)}</div><span class="mut">${all.length-live.length} burnt seen</span></div>
      <div class="card"><h3>Unique holders</h3><div class="big">${fmt(hs.length)}</div></div>
      <div class="card"><h3>Top 10 hold</h3><div class="big">${live.length?(top10/live.length*100).toFixed(1):0}%</div></div>
      <div class="card"><h3>Claimed / Unclaimed</h3><div class="big">${claimed} / ${unclaimed}</div></div>
      <div class="card"><h3>Unclaimed tickets</h3><div class="big">${fmt(tix)}</div></div>
      <div class="card"><h3>Unclaimed materials</h3><div class="big">${fmt(mats)}</div></div>`;
    $('sHolders').innerHTML='<tr><th>#</th><th>Wallet</th><th>Count</th><th>%</th></tr>'+hs.slice(0,50).map(([w,n],i)=>
      `<tr><td>${i+1}</td><td class="mono"><a href="#" data-w="${esc(w)}">${esc(w)}</a></td><td>${n}</td><td>${(n/live.length*100).toFixed(2)}</td></tr>`).join('');
    $('sHolders').querySelectorAll('a[data-w]').forEach(x=>x.onclick=e=>{e.preventDefault();$('wallet').value=x.dataset.w;document.querySelector('[data-t=portfolio]').click();$('loadWallet').click()});
    $('sTraits').innerHTML='<tr><th>Trait</th><th>Value</th><th>Count</th><th>%</th></tr>'+Object.entries(traits).flatMap(([k,vs])=>
      Object.entries(vs).sort((a,b)=>b[1]-a[1]).slice(0,25).map(([v,n])=>`<tr><td>${esc(k)}</td><td>${esc(v)}</td><td>${n}</td><td>${(n/live.length*100).toFixed(1)}</td></tr>`)).join('');
    lastScan={c,hs};$('scanCsv').disabled=false;
    $('sStatus').textContent=`Done · ${c.name}`;
  }catch(e){$('sStatus').className='status err';$('sStatus').textContent=e.message}
  btn.disabled=false;
};
$('scanCsv').onclick=()=>{if(!lastScan)return;const csv='wallet,count\n'+lastScan.hs.map(x=>x.join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=`everdraw-${lastScan.c.id}-holders.csv`;a.click()};

