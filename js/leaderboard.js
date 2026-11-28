// LEADERBOARD (on-chain)
function weeklyReset(){ // last Wednesday 18:00 UTC
  const n=new Date(),d=new Date(Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate(),18));
  while(d.getUTCDay()!==3||d>n)d.setUTCDate(d.getUTCDate()-1);return Math.floor(d/1000);
}
let LB_ROWS=[];
function renderBoard(){
  const s=$('lbSort').value;const rows=[...LB_ROWS];
  const wr=x=>x.settled?x.wins/x.settled:0;
  if(s==='wins')rows.sort((a,b)=>b.wins-a.wins||b.quests-a.quests);
  if(s==='quests')rows.sort((a,b)=>b.quests-a.quests||b.wins-a.wins);
  if(s==='winrate')rows.sort((a,b)=>(b.settled>=5)-(a.settled>=5)||wr(b)-wr(a)||b.wins-a.wins);
  if(s==='lost')rows.sort((a,b)=>b.lost-a.lost);
  $('lbTable').innerHTML='<tr><th>#</th><th>Wallet</th><th>Quests</th><th>Settled</th><th>Wins</th><th>Losses</th><th>Win %</th><th>Heroes sent / lost</th><th>Open</th><th>Last active</th></tr>'+rows.slice(0,200).map((x,i)=>
    `<tr><td>${i+1}</td><td class="mono"><a href="#" data-w="${esc(x.player)}">${short(x.player)}</a></td><td>${x.quests}</td><td>${x.settled}</td><td>${x.wins}</td><td>${x.losses}</td><td>${x.settled?(wr(x)*100).toFixed(0):'–'}</td><td>${x.heroes} / ${x.lost}</td><td>${x.open}</td><td>${ago(x.last)}</td></tr>`).join('');
  hookWalletLinks($('lbTable'));
}
$('lbSort').onchange=renderBoard;
$('lbBtn').onclick=async()=>{
  const btn=$('lbBtn');btn.disabled=true;$('lbStatus').className='status';rateMsgEl=$('lbStatus');
  try{
    const w=$('lbWin').value,cutoff=w==='week'?weeklyReset():w==='0'?0:Math.floor(Date.now()/1000)-(+w);
    let T0=null;
    if(backendOn()){ // aggregated by SQL on the server over the saved runs
      $('lbStatus').textContent='Loading…';
      const j=await backend('runs',{leaderboard:true,since:cutoff,limit:2000});
      LB_ROWS=j.rows.map(x=>({...x}));T0=j.totals;
    }else{
    const txs=await programTxsSince(cutoff,(a,b,t)=>$('lbStatus').textContent=`Scanning quest txs: ${a}${t?` · reached ${new Date(t*1000).toLocaleString()}`:''}…`);
    buildRuns(txs,RUNS);
    const by={};
    for(const r of Object.values(RUNS)){
      if(!r.player||!r.started||r.started<cutoff)continue; // count runs started in window
      const x=by[r.player]=by[r.player]||{player:r.player,quests:0,settled:0,wins:0,losses:0,heroes:0,lost:0,open:0,last:0};
      x.quests++;x.last=Math.max(x.last,runTime(r));
      if(r.survivors){x.settled++;const win=r.survivors.some(Boolean);win?x.wins++:x.losses++;x.heroes+=r.party.length;x.lost+=r.survivors.filter(v=>!v).length}
      else x.open++;
    }
    LB_ROWS=Object.values(by);}

    renderBoard();
    const T=LB_ROWS.reduce((a,x)=>({q:a.q+x.quests,w:a.w+x.wins,l:a.l+x.losses,h:a.h+x.heroes,d:a.d+x.lost}),{q:0,w:0,l:0,h:0,d:0});
    $('lbSummary').innerHTML=`
     <div class="card"><h3>Players</h3><div class="big">${LB_ROWS.length}</div></div>
     <div class="card"><h3>Quests started</h3><div class="big">${fmt(T.q)}</div></div>
     <div class="card"><h3>Global win rate</h3><div class="big">${T.w+T.l?(T.w/(T.w+T.l)*100).toFixed(1):0}%</div></div>
     <div class="card"><h3>Heroes lost</h3><div class="big">${fmt(T.d)}</div><span class="mut">of ${fmt(T.h)} sent</span></div>`;
    $('lbStatus').textContent=`${backendOn()?'computed on the server from saved runs':'scanned on-chain'} · since ${cutoff?new Date(cutoff*1000).toLocaleString():'the beginning'} · ${new Date().toLocaleTimeString()}`;
  }catch(e){$('lbStatus').className='status err';$('lbStatus').textContent=e.message}
  btn.disabled=false;
};

// LEADERBOARD (official Everdraw game API — CORS open)
const GAME_API='https://everdraw-game-api-mainnet-production.up.railway.app/v1';
$('lbCom').onclick=async()=>{
  const btn=$('lbCom');btn.disabled=true;$('lbStatus').className='status';$('lbStatus').textContent='Loading official leaderboard…';
  try{
    let entries=[],meta=null;
    for(let off=0;off<5000;off+=100){
      const r=await cfetch(`${GAME_API}/leaderboard/current/participants?limit=100&offset=${off}`);if(!r.ok)throw new Error('HTTP '+r.status);
      const j=await r.json();if(!meta||(j.data?.entries||[]).length)meta=meta?{...meta,...j.data,entrants:Math.max(meta.entrants,j.data.entrants||0)}:j.data;entries=entries.concat(j.data?.entries||[]);
      $('lbStatus').textContent=`Loaded ${entries.length}/${meta.entrants}…`;
      if(!j.data.entries||j.data.entries.length<100||entries.length>=meta.entrants)break;
    }
    const oc=Object.fromEntries(LB_ROWS.map(x=>[x.player,x]));
    const totalScore=entries.reduce((a,e)=>a+Number(e.score||0),0);
    $('lbSummary').innerHTML=`
     <div class="card"><h3>Entrants</h3><div class="big">${meta.entrants}</div><span class="mut">week ${meta.week} · ${esc(meta.status)}</span></div>
     <div class="card"><h3>Total score (tickets)</h3><div class="big">${fmt(totalScore)}</div></div>
     <div class="card"><h3>Raffle weight</h3><div class="big">${fmt(meta.raffle_weight)}</div></div>
     <div class="card"><h3>Week ends</h3><div class="big" style="font-size:16px">${new Date(meta.end*1000).toLocaleString()}</div></div>`;
    $('lbTable').innerHTML='<tr><th>#</th><th>Wallet</th><th>Score</th><th>Share</th><th>Raffle-only</th><th>Quests*</th><th>W/L*</th><th>Heroes lost*</th></tr>'+entries.map(e=>{const s=oc[e.owner];
      return `<tr><td>${e.rank}${e.tied?'=':''}</td><td class="mono"><a href="#" data-w="${esc(e.owner)}">${short(e.owner)}</a></td><td>${fmt(e.score)}</td><td>${totalScore?(Number(e.score)/totalScore*100).toFixed(2):0}%</td><td>${fmt(e.raffle_only)}</td>
      <td>${s?s.quests:'–'}</td><td>${s?`${s.wins}/${s.losses}`:'–'}</td><td>${s?s.lost:'–'}</td></tr>`}).join('');
    hookWalletLinks($('lbTable'));
    $('lbStatus').textContent=`Official API · scanned ${new Date(meta.scanned_at).toLocaleTimeString()} · *on-chain columns fill after "Build on-chain leaderboard"`;
  }catch(e){$('lbStatus').className='status err';$('lbStatus').textContent='Official game API error: '+e.message}
  btn.disabled=false;
};
async function officialTickets(w){
  try{const r=await cfetch(`${GAME_API}/wallet/${w}/tickets`);if(!r.ok)return null;return (await r.json()).data}catch{return null}
}

