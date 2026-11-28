// when the Supabase API is configured the manual RPC box is not needed
if(backendOn()){const b=$('rpc').closest('.rpc');if(b)b.style.display='none'}
// --- Global wallet, routing, shareable links ---
function getWallet(){return $('gWallet').value.trim()}
function go(t){const b=document.querySelector(`#tabs button[data-t="${t}"]`);if(b&&!b.classList.contains('on'))b.click()}
function updateHash(){const t=document.querySelector('#tabs button.on')?.dataset.t||'home',w=getWallet();try{history.replaceState(null,'',`#${t}${w?'?wallet='+w:''}`)}catch{}}
function setWallet(w,silent){w=(w||'').trim();$('gWallet').value=w;$('wallet').value=w;$('wqWallet').value=w;store.set('ed_wallet',w);updateHash();if(w)trackWallet(w);if(!silent)loadHomeYou()}
document.querySelectorAll('#tabs button').forEach(b=>b.addEventListener('click',()=>{updateHash();
  if(b.dataset.t==='cards'){renderCards();if(!Object.keys(CATALOG).length)loadCatalog()}
  if(b.dataset.t==='packs'&&!$('pkGrid').innerHTML&&hasRpc())$('pkBtn').click();
  window.scrollTo({top:0})}));
$('gGo').onclick=()=>setWallet(getWallet());
$('gWallet').addEventListener('keydown',e=>{if(e.key==='Enter')setWallet(getWallet())});
$('gShare').onclick=()=>{updateHash();const u=location.href;(navigator.clipboard?navigator.clipboard.writeText(u):Promise.reject()).then(()=>toast('Link copied'),()=>prompt('Copy link',u))};
['wallet','wqWallet'].forEach(id=>$(id).addEventListener('change',()=>{const v=$(id).value.trim();$('gWallet').value=v;store.set('ed_wallet',v);updateHash()}));
$('saveRpc').addEventListener('click',()=>{loadSeason();if(getWallet())loadHomeYou()});
(function init(){
  const m=location.hash.match(/^#(\w+)(?:\?wallet=([1-9A-HJ-NP-Za-km-z]{32,44}))?/);
  const w=(m&&m[2])||store.get('ed_wallet')||'';if(w)setWallet(w,true);
  if(m&&m[1]&&m[1]!=='home')go(m[1]);
  renderSeason();loadSeason();loadHomeTop();loadFloors();loadHomeYou();
  if(heliusKey())loadHomeLive();
})();
