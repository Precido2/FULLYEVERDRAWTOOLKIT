// REFS
$('refTable').innerHTML='<tr><th>Collection</th><th>Collection key (Core)</th><th>ME symbol</th><th>Sample asset</th><th>Links</th></tr>'+COLS.map(c=>
  `<tr><td>${c.name}${c.creator?`<div class="mut mono">creator ${short(c.creator)}</div>`:''}</td><td class="mono">${c.key}</td><td class="mono">${c.me}</td><td class="mono">${short(c.sample)}</td>
  <td><a href="https://solscan.io/account/${c.key}" target="_blank" rel="noopener">Solscan</a> · <a href="${c.os}" target="_blank" rel="noopener">OpenSea</a></td></tr>`).join('')
  +'<tr><th colspan="5" style="padding-top:16px">Game programs & accounts</th></tr>'+GAME_ACCOUNTS.map(([n,a])=>
  `<tr><td>${n}</td><td class="mono" colspan="3">${a}</td><td><a href="https://solscan.io/account/${a}" target="_blank" rel="noopener">Solscan</a></td></tr>`).join('');

