// --- Cards browser ---
let cardFiltersBuilt=false;
function renderCards(){
  const all=Object.values(CATALOG);
  if(!all.length){$('cGrid').innerHTML='<div class="empty">Load the card catalog to browse every hero, equipment and quest card.</div>';return}
  if(!cardFiltersBuilt){
    const uniq=k=>[...new Set(all.map(c=>c[k]).filter(Boolean))].sort();
    $('cKind').innerHTML='<option value="">All kinds</option>'+uniq('kind').map(v=>`<option>${esc(v)}</option>`).join('');
    $('cSkill').innerHTML='<option value="">Any skill</option>'+uniq('skill').map(v=>`<option>${esc(v)}</option>`).join('');
    $('cTrait').innerHTML='<option value="">Any trait</option>'+uniq('trait').map(v=>`<option>${esc(v)}</option>`).join('');
    cardFiltersBuilt=true;
  }
  const q=$('cSearch').value.trim().toLowerCase(),k=$('cKind').value,r=$('cRar').value,s=$('cSkill').value,t=$('cTrait').value;
  const list=all.filter(c=>(!k||c.kind===k)&&(!r||c.rarity===r)&&(!s||c.skill===s)&&(!t||c.trait===t)&&(!q||c.name.toLowerCase().includes(q)||(c.desc||'').toLowerCase().includes(q)||String(c.id)===q))
    .sort((a,b)=>(RANK[b.rarity]??-1)-(RANK[a.rarity]??-1)||a.id-b.id);
  $('cStatus').textContent=`${list.length} of ${all.length} cards`;
  $('cGrid').innerHTML=list.slice(0,300).map(c=>`<div class="ccard"><img loading="lazy" class="r-${c.rarity}" src="${CARD_IMG(c.id)}" alt="" onerror="this.style.opacity=.2">
    <div class="n">${esc(c.name)}</div><div><span class="pill ${c.rarity}">${c.rarity}</span><span class="pill">${esc(c.kind)}</span><span class="pill">#${c.id}</span></div>
    ${c.skill?`<div class="meta">${esc(c.skill)} · ${esc(c.trait)}</div>`:''}${c.desc?`<div class="d">${esc(c.desc)}</div>`:''}</div>`).join('')+(list.length>300?`<div class="empty">+${list.length-300} more — narrow the filters</div>`:'');
}
['cSearch','cKind','cRar','cSkill','cTrait'].forEach(id=>$(id).addEventListener('input',renderCards));
const _fillPickers=fillPickers;fillPickers=function(){_fillPickers();cardFiltersBuilt=false;if($('cards').classList.contains('on'))renderCards()};

