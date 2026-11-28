// ---- backend (Supabase Edge Functions): holds the Helius secret, caches + indexes ----
const backendOn=()=>!!(window.EDCFG&&EDCFG.API_URL&&EDCFG.ANON_KEY);
const hasRpc=()=>backendOn()||!!$('rpc').value.trim();
async function backend(fn,body){
  const r=await throttled(()=>fetch(`${EDCFG.API_URL.replace(/\/$/,'')}/functions/v1/${fn}`,{method:'POST',
    headers:{'content-type':'application/json',apikey:EDCFG.ANON_KEY,authorization:'Bearer '+EDCFG.ANON_KEY},body:JSON.stringify(body)}));
  const j=await r.json().catch(()=>({}));
  if(!r.ok||j.error)throw new Error(j.error||('API HTTP '+r.status));
  return j;
}
// Backend tx indexer: loops until the server reports the requested history is fully indexed.
async function backendTxs(address,limit,since,onProg){
  let j;
  for(let i=0;i<10;i++){
    j=await backend('txs',{address,limit,since});
    onProg&&onProg(j.txs.length,limit,(j.state&&j.state.oldest_time)||0);
    if(j.complete)break;
  }
  return j.txs;
}
// Cached third-party GET (game API, Magic Eden, ...) via the backend; falls back to a direct fetch.
async function cfetch(url,opts){
  if(!backendOn()||opts)return fetch(url,opts);
  try{const j=await backend('proxy',{url});
    return new Response(j.data==null?'null':JSON.stringify(j.data),{status:j.status||502})}
  catch{return fetch(url)}
}
// RPC
async function das(method,params){
  if(backendOn())return (await backend('rpc',{method,params})).result;
  const url=$('rpc').value.trim();
  if(!url) throw new Error('Set a DAS RPC URL (e.g. Helius) in the header first');
  const r=await throttled(()=>fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:'ed',method,params})}));
  if(!r.ok) throw new Error('RPC HTTP '+r.status);
  const j=await r.json(); if(j.error) throw new Error(j.error.message||JSON.stringify(j.error));
  return j.result;
}
async function pageAll(method,params,onPage){
  let page=1,all=[];
  while(true){
    const res=await das(method,{...params,page,limit:1000});
    const items=res.items||[]; all=all.concat(items); onPage&&onPage(all.length);
    if(items.length<1000) break; page++;
  }
  return all;
}

// ---- rate-limited HTTP with 429 backoff ----
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const RATE={rps:4,last:0}; // stay well under Helius free tier (10 rps)
async function throttled(fn){
  const gap=1000/RATE.rps,wait=RATE.last+gap-Date.now();if(wait>0)await sleep(wait);RATE.last=Date.now();
  for(let tries=0;;tries++){
    const r=await fn();
    if(r.status!==429)return r;
    if(tries>=6)throw new Error('Rate limited (429) — wait a minute or lower the tx count');
    const ra=parseFloat(r.headers.get('retry-after'));const back=ra?ra*1000:Math.min(15000,1000*2**tries)+Math.random()*300;
    setRateMsg(`Rate limited — retrying in ${(back/1000).toFixed(1)}s…`);await sleep(back);RATE.last=Date.now();
  }
}
let rateMsgEl=null;const setRateMsg=m=>{if(rateMsgEl){rateMsgEl.className='status';rateMsgEl.textContent=m}};
async function rpc1(method,params){
  if(backendOn())return (await backend('rpc',{method,params})).result;
  const url=$('rpc').value.trim();if(!url)throw new Error('Set an RPC URL in the header first');
  const r=await throttled(()=>fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));
  if(!r.ok)throw new Error('RPC HTTP '+r.status);const j=await r.json();if(j.error)throw new Error(j.error.message);return j.result;
}
// ---- tx cache (session memory) ----
const TXCACHE=new Map();
// ---- Helius Enhanced Transactions API: 100 txs per request ----
function heliusKey(){if(backendOn())return 'server';try{const u=new URL($('rpc').value.trim());return /helius/.test(u.hostname)?u.searchParams.get('api-key'):null}catch{return null}}
function fromHelius(t){ // convert enhanced tx -> shape used by buildRuns
  const ixs=(t.instructions||[]).map(i=>({programId:i.programId,accounts:i.accounts||[],data:i.data||''}));
  const inner=(t.instructions||[]).flatMap(i=>(i.innerInstructions||[]).map(x=>({programId:x.programId,accounts:x.accounts||[],data:x.data||''})));
  return{blockTime:t.timestamp,transaction:{message:{instructions:ixs}},meta:{innerInstructions:[{index:0,instructions:inner}]}};
}
async function heliusAddrTxs(addr,limit,key,onProg,cutoff=0){
  const out=[];let before='';
  while(out.length<limit){
    const url=`https://api.helius.xyz/v0/addresses/${addr}/transactions?api-key=${encodeURIComponent(key)}&limit=100${before?'&before='+before:''}`;
    const r=await throttled(()=>fetch(url));if(!r.ok)throw new Error('Helius API HTTP '+r.status);
    const arr=await r.json();if(!Array.isArray(arr)||!arr.length)break;
    let past=false;
    for(const t of arr){if(cutoff&&t.timestamp<cutoff){past=true;continue}if(t.transactionError)continue;const tx=fromHelius(t);TXCACHE.set(t.signature,tx);out.push({sig:t.signature,tx})}
    before=arr[arr.length-1].signature;onProg&&onProg(out.length,limit,arr[arr.length-1].timestamp);
    if(arr.length<100||past)break;
  }
  return out.slice(0,limit);
}
// ---- standard RPC fallback (any provider), sequential + cached ----
async function rpcAddrTxs(addr,limit,onProg,cutoff=0){
  let sigs=[],before;
  while(sigs.length<limit){
    const res=await rpc1('getSignaturesForAddress',[addr,{limit:Math.min(1000,limit-sigs.length),...(before?{before}:{})}]);
    if(!res||!res.length)break;sigs=sigs.concat(res);before=res[res.length-1].signature;
    if(res.length<1000||(cutoff&&res[res.length-1].blockTime<cutoff))break;
  }
  sigs=sigs.filter(s=>!s.err&&!(cutoff&&s.blockTime<cutoff));const out=[];
  for(let i=0;i<sigs.length;i++){
    const s=sigs[i].signature;let tx=TXCACHE.get(s);
    if(!tx){tx=await rpc1('getTransaction',[s,{encoding:'jsonParsed',maxSupportedTransactionVersion:0}]);if(tx)TXCACHE.set(s,tx)}
    if(tx)out.push({sig:s,tx});onProg&&onProg(i+1,sigs.length);
  }
  return out;
}
async function addrTxs(addr,limit,onProg,cutoff=0){
  if(backendOn())return backendTxs(addr,limit,cutoff,onProg);
  const key=heliusKey();
  if(key){try{return await heliusAddrTxs(addr,limit,key,onProg,cutoff)}catch(e){if(/429|Rate/.test(e.message))throw e;console.warn('Helius API failed, falling back to RPC',e)}}
  return rpcAddrTxs(addr,limit,onProg,cutoff);
}
// incremental cache of quest-program txs: newest fetched first; reuse what we already have
const PROG_TXS=new Map(); // sig -> {sig,tx}
async function programTxsSince(cutoff,onProg,cap=30000){
  if(backendOn()){ // delta-fetch: only ask the server for what is newer than our local cache
    const have=[...PROG_TXS.values()],newest=have.reduce((m,x)=>Math.max(m,x.tx.blockTime||0),0),oldest=have.reduce((m,x)=>Math.min(m,x.tx.blockTime||Infinity),Infinity);
    const since=(!have.length||oldest>cutoff+60)?cutoff:Math.max(cutoff,newest-120);
    (await backendTxs(QUEST_PROGRAM,cap,since,onProg)).forEach(x=>PROG_TXS.set(x.sig,x));
    return [...PROG_TXS.values()].filter(x=>x.tx.blockTime>=cutoff).sort((a,b)=>b.tx.blockTime-a.tx.blockTime);
  }
  const key=heliusKey();
  if(!key) return addrTxs(QUEST_PROGRAM,Math.min(cap,500),onProg,cutoff); // non-Helius: keep it small
  const newest=[...PROG_TXS.values()].reduce((m,x)=>Math.max(m,x.tx.blockTime||0),0);
  const oldest=[...PROG_TXS.values()].reduce((m,x)=>Math.min(m,x.tx.blockTime||Infinity),Infinity);
  // fetch new txs down to what we already have (or to cutoff)
  const stopAt=PROG_TXS.size?Math.max(cutoff,newest-60):cutoff;
  (await heliusAddrTxs(QUEST_PROGRAM,cap,key,onProg,stopAt)).forEach(x=>PROG_TXS.set(x.sig,x));
  // extend further back if cache doesn't reach cutoff yet
  if(PROG_TXS.size&&oldest>cutoff&&oldest!==Infinity){
    let before=[...PROG_TXS.values()].sort((a,b)=>a.tx.blockTime-b.tx.blockTime)[0].sig;
    while(true){
      const url=`https://api.helius.xyz/v0/addresses/${QUEST_PROGRAM}/transactions?api-key=${encodeURIComponent(key)}&limit=100&before=${before}`;
      const r=await throttled(()=>fetch(url));if(!r.ok)throw new Error('Helius API HTTP '+r.status);
      const arr=await r.json();if(!Array.isArray(arr)||!arr.length)break;
      let past=false;
      for(const t of arr){if(t.timestamp<cutoff){past=true;continue}if(!t.transactionError)PROG_TXS.set(t.signature,{sig:t.signature,tx:fromHelius(t)})}
      before=arr[arr.length-1].signature;onProg&&onProg(PROG_TXS.size,cap,arr[arr.length-1].timestamp);
      if(arr.length<100||past||PROG_TXS.size>=cap)break;
    }
  }
  return [...PROG_TXS.values()].filter(x=>x.tx.blockTime>=cutoff);
}
