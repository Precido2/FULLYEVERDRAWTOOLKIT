// MARKET
$('mktBtn').onclick=async()=>{
  $('mStatus').className='status';$('mStatus').textContent='Loading…';
  const rows=await Promise.all(COLS.map(async c=>{try{const r=await cfetch(`https://api-mainnet.magiceden.dev/v2/collections/${c.me}/stats`);if(!r.ok)throw 0;const j=await r.json();return{c,j}}catch{return{c,j:null}}}));
  const sol=v=>v!=null?(v/1e9).toFixed(3):'–';
  $('mTable').innerHTML='<tr><th>Collection</th><th>Floor (SOL)</th><th>Listed</th><th>Volume all (SOL)</th><th>Links</th></tr>'+rows.map(({c,j})=>
    `<tr><td>${c.name}</td><td>${j?sol(j.floorPrice):'–'}</td><td>${j?.listedCount??'–'}</td><td>${j?sol(j.volumeAll):'–'}</td>
     <td><a href="https://magiceden.io/marketplace/${c.me}" target="_blank" rel="noopener">ME</a> · <a href="${c.os}" target="_blank" rel="noopener">OS</a></td></tr>`).join('');
  $('mStatus').textContent=rows.some(r=>!r.j)?'Some stats unavailable (CORS or slug). Links still work.':'Updated '+new Date().toLocaleTimeString();
};

