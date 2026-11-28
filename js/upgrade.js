// UPGRADE
const UCOST=[[2,5],[7,17],[36,84]];
function calcUp(){
  const n=Math.max(0,parseInt($('uCount').value)||0),tgt=['Rare','Epic','Legendary'].indexOf($('uTarget').value)+1;
  const per=3**tgt,made=Math.floor(n/per),left=n%per;
  let b=0,bat=0,ups=0;for(let s=0;s<tgt;s++){const cnt=3**(tgt-1-s);b+=cnt*UCOST[s][0];bat+=cnt*UCOST[s][1];ups+=cnt}
  $('uOut').innerHTML=`<div class="grid" style="margin-top:10px">
   <div class="card"><h3>Commons per ${$('uTarget').value}</h3><div class="big">${per}</div></div>
   <div class="card"><h3>You can make</h3><div class="big">${made}</div><span class="mut">${left} commons left over</span></div>
   <div class="card"><h3>Block (per / total)</h3><div class="big">${b} / ${fmt(b*made)}</div></div>
   <div class="card"><h3>Battery (per / total)</h3><div class="big">${bat} / ${fmt(bat*made)}</div></div>
   <div class="card"><h3>Upgrade actions</h3><div class="big">${ups} / ${fmt(ups*made)}</div></div></div>`;
}
$('uCount').oninput=$('uTarget').onchange=calcUp;calcUp();

