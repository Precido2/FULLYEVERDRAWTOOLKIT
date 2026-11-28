// storage (safe)
const store={get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
$('rpc').value=store.get('ed_rpc')||'';$('wallet').value=store.get('ed_wallet')||'';
$('saveRpc').onclick=()=>{store.set('ed_rpc',$('rpc').value.trim());$('saveRpc').textContent='Saved';setTimeout(()=>$('saveRpc').textContent='Save',1200)};

// tabs
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('#tabs button').forEach(x=>x.classList.toggle('on',x===b));
  document.querySelectorAll('section').forEach(s=>s.classList.toggle('on',s.id===b.dataset.t));
});

// asset helpers
function colOf(a){
  for(const g of a.grouping||[]) if(g.group_key==='collection'&&KEYMAP[g.group_value]) return KEYMAP[g.group_value];
  for(const au of a.authorities||[]) if(KEYMAP[au.address]) return KEYMAP[au.address];
  return null;
}
function attrs(a){
  const out={};
  (a.content?.metadata?.attributes||[]).forEach(x=>{if(x&&x.trait_type!=null) out[x.trait_type]=x.value});
  const pl=a.plugins?.attributes?.data?.attribute_list||[];
  pl.forEach(x=>{if(x&&x.key!=null) out[x.key]=x.value});
  return out;
}
const num=v=>{const n=parseFloat(String(v??'').replace(/,/g,''));return isNaN(n)?0:n};
function rewards(at){
  const claimed=String(at['Genesis Claim Status']||'').toLowerCase()==='claimed';
  const t=at['Genesis Tickets Remaining']!=null?num(at['Genesis Tickets Remaining']):(claimed?0:num(at['Genesis Tickets']));
  const m=at['Materials Remaining']!=null?num(at['Materials Remaining']):(claimed?0:num(at['Materials']));
  const c=claimed?0:num(at['Genesis Credits']);
  return {claimed,tickets:t,materials:m,credits:c,packs:num(at['Packs']),cards:num(at['Cards'])};
}
const img=a=>a.content?.links?.image||a.content?.files?.[0]?.uri||'';
const nm=a=>a.content?.metadata?.name||short(a.id);

