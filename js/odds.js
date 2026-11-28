// QUEST ODDS
const DIFF={'Very Easy':52,'Easy':47,'Normal':37,'Hard':27,'Very Hard':22};
const RAR=['Common','Rare','Epic','Legendary'];
const GAP=[[0,-10,-35,-65],[5,0,-10,-35],[10,5,0,-10],[15,10,5,0]]; // [hero][quest]
const EQ={Common:[8,4],Rare:[12,6],Epic:[24,12],Legendary:[32,16]};
$('qDiff').innerHTML=Object.keys(DIFF).map(d=>`<option ${d==='Normal'?'selected':''}>${d}</option>`).join('');
$('qRar').innerHTML=RAR.map(r=>`<option>${r}</option>`).join('');
$('qHeroes').innerHTML=[1,2,3].map(i=>`<div class="card"><h3>Hero ${i}</h3>
  <div class="pick" style="margin-bottom:6px"><img id="h${i}img" alt="" style="display:none"><img id="h${i}eimg" class="eq" alt="" style="display:none"></div>
  <div class="meta" id="h${i}meta"></div>
  <label>Hero card</label><select id="h${i}card" class="heroPick" style="width:100%"><option value="">— any —</option></select>
  <label>Equipment card</label><select id="h${i}ecard" class="equipPick" style="width:100%"><option value="">— none / manual —</option></select>
  <label class="chk"><input type="checkbox" id="h${i}on" checked> In party</label>
  <label>Rarity</label><select id="h${i}r">${RAR.map(r=>`<option>${r}</option>`).join('')}</select>
  <label class="chk"><input type="checkbox" id="h${i}s"> Skill match (+5%)</label>
  <label class="chk"><input type="checkbox" id="h${i}t"> Trait match (+5%)</label>
  <label>Equipment</label><select id="h${i}e"><option value="">None</option>${RAR.map(r=>`<option>${r}</option>`).join('')}</select>
  <label class="chk"><input type="checkbox" id="h${i}rec" checked> Recommended item</label>
  <div class="mut" id="h${i}out" style="margin-top:6px"></div></div>`).join('');
function calcQuest(){
  const base=DIFF[$('qDiff').value],qr=RAR.indexOf($('qRar').value);let fail=1,parts=[],exp=0;
  for(const i of [1,2,3]){
    if(!$(`h${i}on`).checked){$(`h${i}out`).textContent='—';continue}
    const hr=RAR.indexOf($(`h${i}r`).value),e=$(`h${i}e`).value;
    let s=base+GAP[hr][qr]+($(`h${i}s`).checked?5:0)+($(`h${i}t`).checked?5:0)+(e?EQ[e][$(`h${i}rec`).checked?0:1]:0);
    s=Math.max(5,Math.min(95,s));fail*=1-s/100;exp+=s/100;parts.push(s);
    $(`h${i}out`).innerHTML=`Survival <b style="color:var(--acc2)">${s}%</b>${e?` · equip lost on death ${100-s}%`:''}`;
  }
  const p=parts.length?(1-fail)*100:0;
  $('qRes').textContent=p.toFixed(1)+'%';$('qBar').style.width=p+'%';
  $('qDetail').textContent=parts.length?`Expected survivors: ${exp.toFixed(2)} of ${parts.length} · all die: ${(fail*100).toFixed(1)}%`:'Add at least one hero';
}
document.getElementById('quest').addEventListener('input',calcQuest);calcQuest();

