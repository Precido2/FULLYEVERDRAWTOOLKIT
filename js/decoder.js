// ---------- ON-CHAIN QUEST DECODER ----------
const B58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58dec(s){let n=0n;for(const c of s){const i=B58.indexOf(c);if(i<0)throw 0;n=n*58n+BigInt(i)}
  const out=[];while(n>0n){out.unshift(Number(n&255n));n>>=8n}for(const c of s){if(c==='1')out.unshift(0);else break}return new Uint8Array(out)}
function b58enc(b){let n=0n;for(const x of b)n=(n<<8n)+BigInt(x);let s='';while(n>0n){s=B58[Number(n%58n)]+s;n/=58n}for(const x of b){if(x===0)s='1'+s;else break}return s}
const hex=(b,a=0,e=b.length)=>Array.from(b.slice(a,e)).map(x=>x.toString(16).padStart(2,'0')).join('');
const u16=(b,o)=>b[o]|b[o+1]<<8, u32=(b,o)=>(b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0;
const ascii=(b,a,e)=>String.fromCharCode(...b.slice(a,e));

function decodeQuestIx(dataB58,accounts){
  let b;try{b=b58dec(dataB58)}catch{return null}
  const name=DISC[hex(b,0,8)];if(!name)return{name:'unknown:'+hex(b,0,8)};
  if(name==='start_quest'||name==='start_quest_alt'){ // two start variants, same data layout, different account order. disc | operation_id[32 ascii] | quest_id u32 | vec<(hero u32, equip u32)> | rules_hash[32] | u64
    let o=8;const op=ascii(b,o,o+32);o+=32;const quest=u32(b,o);o+=4;const n=u32(b,o);o+=4;const party=[];
    for(let i=0;i<n&&o+8<=b.length;i++){party.push({hero:u32(b,o),equip:u32(b,o+4)});o+=8}
    const rules=hex(b,o,o+32);
    const alt=name==='start_quest_alt'; // alt: player=accounts[0], run=accounts[4]; standard: player=accounts[1], run=accounts[6]
    return{name:'start_quest',op,quest,party,rules,player:accounts[alt?0:1],run:accounts[alt?4:6]};
  }
  if(name==='resolve_quest'){const draws=[];for(let i=0;i<5;i++)draws.push(u16(b,8+i*2));return{name,draws,run:accounts[2],resolver:accounts[0]}}
  if(name==='settle_quest') return{name,player:accounts[0],run:accounts[4]};
  return{name};
}
function decodeInvIx(dataB58){
  let b;try{b=b58dec(dataB58)}catch{return null}
  const name=INV_DISC[hex(b,0,8)];if(!name)return null;
  if(name==='lock_items'){const n=u32(b,8),items=[];let o=12;for(let i=0;i<n;i++){items.push({slot:u32(b,o),amt:u16(b,o+4)});o+=6}return{name,items}}
  if(name==='return_items'){const player=b58enc(b.slice(8,40));const n=u32(b,40),items=[];let o=44;for(let i=0;i<n&&o+6<=b.length;i++){items.push({slot:u32(b,o),amt:u16(b,o+4)});o+=6}return{name,player,items}}
  if(name==='grant'){const player=b58enc(b.slice(8,40));const vals=[];for(let o=40;o+4<=b.length;o+=4)vals.push(u32(b,o));return{name,player,vals}}
}
