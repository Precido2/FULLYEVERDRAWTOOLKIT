// ================= HOME · CARDS · PACKS · ROUTING =================
const toast=m=>{const t=$('toast');t.textContent=m;t.classList.add('show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),1800)};
const b64bytes=s=>{const bin=atob(s);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u};
const u64n=(b,o)=>u32(b,o)+u32(b,o+4)*4294967296;

// --- Season schedule (on-chain account: disc | u8 | u32 n | n × i64 week starts) ---
const SEASON_ACCT='2FgTCmwSssHn6iXYy5o9Jng5JJZKczyddctW4sd9C3Xp';
let SEASON={weeks:Array.from({length:9},(_,i)=>1795629600+i*604800),src:'captured schedule (add RPC for live read)'};
async function loadSeason(){
  if(hasRpc()){
    try{const v=(await rpc1('getAccountInfo',[SEASON_ACCT,{encoding:'base64'}]))?.value;
      if(v){const b=b64bytes(v.data[0]);const n=u32(b,9);const w=[];for(let i=0;i<n&&i<64;i++)w.push(u64n(b,13+i*8));
        if(w.length>1&&w.every(x=>x>1.7e9&&x<2.2e9))SEASON={weeks:w,src:'on-chain account 2FgTC…C3Xp (live)'}}}catch{}
  }
  renderSeason();
}
function seasonNow(){const now=Date.now()/1000,w=SEASON.weeks;return{idx:w.findIndex((t,k)=>k<w.length-1&&now>=t&&now<w[k+1]),now,w}}
function renderSeason(){
  const {idx,now,w}=seasonNow(),total=w.length-1;
  $('hWeek').textContent=idx<0?(now<w[0]?'Soon':'Ended'):`${idx+1} / ${total}`;
  $('hEnd').textContent=new Date(w[total]*1000).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
  $('hWeeks').innerHTML=Array.from({length:total},(_,k)=>`<i class="${k<idx||idx<0&&now>w[total]?'done':k===idx?'now':''}" title="Week ${k+1} · starts ${new Date(w[k]*1000).toLocaleString()}"></i>`).join('');
  $('hSeasonSrc').textContent='Schedule: '+SEASON.src;
}
setInterval(()=>{
  const {idx,now,w}=seasonNow();const next=idx>=0?w[idx+1]:(now<w[0]?w[0]:null);
  if(!next){$('hCountdown').textContent='—';return}
  let s=Math.max(0,Math.floor(next-now));const d=Math.floor(s/86400);s%=86400;const h=Math.floor(s/3600);s%=3600;const m=Math.floor(s/60);s%=60;
  $('hCountdown').textContent=`${d}d ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  if(next-now<1)renderSeason();
},1000);

// --- Home: top 10, you, floors, live ---
async function loadHomeTop(){
  try{const r=await cfetch(`${GAME_API}/leaderboard/current/participants?limit=10&offset=0`);if(!r.ok)throw 0;const d=(await r.json()).data;
    $('hTop').innerHTML='<tr><th>#</th><th>Wallet</th><th style="text-align:right">Score</th></tr>'+(d.entries||[]).map(e=>
      `<tr><td>${e.rank}${e.tied?'=':''}</td><td class="mono"><a href="#" data-sw="${esc(e.owner)}">${short(e.owner)}</a></td><td style="text-align:right">${fmt(e.score)}</td></tr>`).join('');
    $('hTopMeta').textContent=`${d.entrants} entrants · week ${d.week+1} · updated ${new Date(d.scanned_at).toLocaleTimeString()}`;
    hookSetWallet($('hTop'));
  }catch{$('hTopMeta').textContent='Official API unavailable right now'}
}
function hookSetWallet(el){el.querySelectorAll('a[data-sw]').forEach(a=>a.onclick=e=>{e.preventDefault();setWallet(a.dataset.sw);toast('Viewing '+short(a.dataset.sw))})}
async function loadHomeYou(){
  const w=getWallet(),body=$('hYouBody');if(!w){body.className='empty';body.textContent='Enter your wallet in the header to see your score, rank, raffle odds and holdings.';return}
  body.className='';body.innerHTML='<div class="mut">Loading…</div>';
  const [t,ref]=await Promise.all([officialTickets(w),cfetch(`${GAME_API}/wallet/${w}/referrals`).then(r=>r.ok?r.json():null).catch(()=>null)]);
  const c=t?.current,prev=t?.previous;
  let hold='<span class="mut">Add an RPC URL to see holdings.</span>';
  if(hasRpc()){
    try{const all=await pageAll('getAssetsByOwner',{ownerAddress:w});const by={};let unc=0;
      all.forEach(a=>{const col=colOf(a);if(col&&!a.burnt){by[col.name]=(by[col.name]||0)+1;unc+=rewards(attrs(a)).tickets}});
      hold=(Object.entries(by).map(([k,v])=>`<span class="pill">${esc(k)} ×${v}</span>`).join('')||'<span class="mut">No Everdraw NFTs</span>')+(unc?`<div class="meta">🎟 ${fmt(unc)} unclaimed Genesis tickets on NFTs</div>`:'');
    }catch(e){hold=`<span class="err">${esc(e.message)}</span>`}
  }
  const ev=c?c.raffle_chance*1750:0;
  body.innerHTML=`<div class="mono" style="margin-bottom:8px">${esc(w)}</div>
   <div class="kpi">
    <div><div class="mut">Score</div><div class="big">${c?fmt(c.score):'–'}</div></div>
    <div><div class="mut">Rank</div><div class="big">${c?.rank??'–'}<span class="mut" style="font-size:13px"> / ${c?.entrants??'–'}</span></div></div>
    <div><div class="mut">Raffle chance</div><div class="big">${c?(c.raffle_chance*100).toFixed(2)+'%':'–'}</div></div>
    <div><div class="mut">Raffle EV ≈</div><div class="big">$${ev.toFixed(2)}</div></div>
   </div>
   ${c?.rank&&c.rank<=20?'<span class="tag ok">In the top-20 prize zone</span>':''}${prev?`<span class="tag">Last week: ${fmt(prev.score)} pts · rank ${prev.rank??'–'}</span>`:''}
   <div style="margin-top:8px">${hold}</div>
   ${ref?.data?`<div class="meta" style="margin-top:6px">Referrals: ${ref.data.referred} · invite code ${esc(ref.data.code||'–')}</div>`:''}
   <div class="row" style="margin:10px 0 0"><button class="sec" data-go="wquests">Quest history</button><button class="sec" data-go="portfolio">Portfolio</button><button class="sec" data-go="board">Leaderboard</button></div>`;
  body.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const t=b.dataset.go;go(t);if(t==='wquests')$('wqBtn').click();if(t==='portfolio')$('loadWallet').click();if(t==='board')$('lbCom').click()});
}
async function loadFloors(){
  const rows=await Promise.all(COLS.map(async c=>{try{const r=await cfetch(`https://api-mainnet.magiceden.dev/v2/collections/${c.me}/stats`);if(!r.ok)throw 0;return{c,j:await r.json()}}catch{return{c,j:null}}}));
  $('hFloors').innerHTML=rows.map(({c,j})=>`<tr><td>${esc(c.name)}</td><td style="text-align:right">${j?.floorPrice!=null?(j.floorPrice/1e9).toFixed(3)+' ◎':'–'}</td></tr>`).join('')+
    (rows.every(r=>!r.j)?'<tr><td colspan="2" class="meta">Magic Eden blocked by browser — see Market tab links</td></tr>':'');
}
async function loadHomeLive(){
  const el=$('hLive');if(!hasRpc()){toast('Add an RPC URL first');return}
  el.className='';if(!el.dataset.ready)el.innerHTML='<div class="mut">Loading live quests…</div>';
  try{
    const cut=Math.floor(Date.now()/1000)-900;if(backendOn()){await RUNS_READY;await loadRuns(cut)}else buildRuns(await programTxsSince(cut),RUNS);
    const runs=Object.values(RUNS).filter(r=>runTime(r)>=cut).sort((a,b)=>runTime(b)-runTime(a));
    const set=runs.filter(r=>r.settled>=cut),st=runStats(set),players=new Set(runs.map(r=>r.player).filter(Boolean)).size;
    el.innerHTML=`<div class="kpi" style="margin-bottom:10px">
      <div><div class="mut">Started</div><div class="big">${runs.filter(r=>r.started>=cut).length}</div></div>
      <div><div class="mut">Resolved</div><div class="big">${runs.filter(r=>r.resolved>=cut).length}</div></div>
      <div><div class="mut">Settled W/L</div><div class="big">${st.wins}/${st.losses}</div></div>
      <div><div class="mut">Players</div><div class="big">${players}</div></div></div>
      <div class="scroll"><table class="mini">${runs.filter(r=>r.party).slice(0,6).map(r=>`<tr><td class="mono">${r.player?`<a href="#" data-sw="${esc(r.player)}">${short(r.player)}</a>`:'–'}</td><td>${questCell(r)}</td><td>${partyCell(r)}</td><td>${r.survivors?(r.survivors.some(Boolean)?'<span class="tag ok">WIN</span>':'<span class="tag bad">LOSS</span>'):`<span class="tag">${r.status}</span>`}</td><td class="mut">${ago(runTime(r))}</td></tr>`).join('')||'<tr><td class="mut">No full parties in the last 15 min yet</td></tr>'}</table></div>
      <div class="row" style="margin:8px 0 0"><button class="sec" id="hLiveMore">Open Quest Feed</button><button class="sec" id="hLiveRe">Refresh</button></div>`;
    hookSetWallet(el);el.querySelectorAll('a[data-calc]').forEach(x=>x.onclick=e=>{e.preventDefault();partyToCalc(x.dataset.calc)});
    $('hLiveMore').onclick=()=>go('feed');$('hLiveRe').onclick=loadHomeLive;el.dataset.ready='1';
    if(!Object.keys(CATALOG).length)loadCatalog();
  }catch(e){el.innerHTML=`<span class="err">${esc(e.message)}</span> <button class="sec" id="hLiveRe">Retry</button>`;$('hLiveRe').onclick=loadHomeLive}
}
$('hLiveBtn').onclick=loadHomeLive;

