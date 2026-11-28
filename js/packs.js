// --- Packs (on-chain definitions) ---
function lenStrings(b,from){const out=[];let p=from;
  while(p+4<=b.length&&out.length<4){const L=u32(b,p);
    if(L>=3&&L<=200&&p+4+L<=b.length){let ok=true;for(let i=0;i<L;i++){const ch=b[p+4+i];if(ch<32||ch>126){ok=false;break}}
      if(ok){out.push({s:ascii(b,p+4,p+4+L),at:p});p+=4+L;continue}}
    p++}
  return out}
$('pkBtn').onclick=async()=>{
  const btn=$('pkBtn');btn.disabled=true;$('pkStatus').className='status';$('pkStatus').textContent='Reading pack accounts…';rateMsgEl=$('pkStatus');
  try{
    const res=await rpc1('getProgramAccounts',[QUEST_PROGRAM,{encoding:'base64',filters:[{memcmp:{offset:0,bytes:'5dAE62Jw9sv',encoding:'base58'}}]}]);
    const packs=(res||[]).map(a=>{const b=b64bytes(a.account.data[0]);const st=lenStrings(b,42);
      return{addr:a.pubkey,id:u16(b,8),name:st[0]?.s||'?',uri:(st.find(x=>/^https?:/.test(x.s))||{}).s||''}}).sort((a,b)=>a.id-b.id);
    $('pkGrid').innerHTML=packs.map(p=>`<div class="ccard" id="pk${p.id}"><img alt="" style="aspect-ratio:1"><div class="n">${esc(p.name)}</div>
      <div><span class="pill">pack #${p.id}</span></div><div class="d"></div><a class="mono" href="https://solscan.io/account/${p.addr}" target="_blank" rel="noopener">${short(p.addr)}</a></div>`).join('')||'<div class="empty">No pack accounts found</div>';
    $('pkStatus').textContent=`${packs.length} packs defined on-chain`;
    packs.forEach(async p=>{if(!p.uri)return;try{const j=await (await fetch(p.uri)).json();const el=$('pk'+p.id);if(!el)return;
      if(j.image)el.querySelector('img').src=j.image;el.querySelector('.d').textContent=j.description||''}catch{}});
  }catch(e){$('pkStatus').className='status err';$('pkStatus').textContent=e.message}
  btn.disabled=false;
};

