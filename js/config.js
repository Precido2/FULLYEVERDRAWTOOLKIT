const CORE_PROGRAM='CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d';
const COLS=[
 {id:'grimoire',name:'Grimoire',key:'EeV6ryEzptbJpCdUNznqt52QhYaRAytE1pZMFUAjwFxm',me:'grimoire_',os:'https://opensea.io/collection/grimoire-324808527',creator:'E1Qdyqev6VhxfEGySf4v925yoZ4RarCB3Ub1kx2TszVv',sample:'CZ46HGyePaxTpG46zrNtag4XTXzg6XtHyoRqa6ChvbNp'},
 {id:'pfp',name:'Everdraw PFP',key:'CjhpNNUFGiFU8oF6kCLajySuHBEura8qsQTVLpUeSahW',me:'everdraw',os:'https://opensea.io/collection/everdraw',creator:'6qjaMqS5xMRJ8pKuc4RkUSc9iTAvXADc3afvwtvEzva8',sample:'Pfh7SEhYaD3GaTgoY1UyvuY59CEHmDBwk3hWtLJEmiV'},
 {id:'origin',name:'Origin Box',key:'6et4FAaW5YHVjAjptyKM35CQNEDU5WJzXBqieP1UqRDM',me:'origin_box',os:'https://opensea.io/collection/origin-box-481439463',sample:'98v4Tns6kF63s2Av4DwGceJb3564EX5wfaAtevqpcDMR'},
 {id:'bundle',name:'Pack Bundle',key:'VCMAdYXzhCkbnQSFvnai93Q2FP4D59P9pS2PRTx9LU8',me:'pack_bundle',os:'https://opensea.io/collection/pack-bundle-942787183',sample:'AWgCQnVkMofm9HFZttXCK13r7wJWDkiDb7Tfy8GN5Ps9'},
 {id:'pack',name:'Pack',key:'29R7LZ83naymUzHZGu7Z3vRdF5bVLAMx9eDBTRBHE99S',me:'pack',os:'https://opensea.io/collection/pack-343383060',sample:'7BcLm5GCd2KbzMVUwQ7FzTnNUqHwruhLk8HA2CadBXao'},
 {id:'premium',name:'Premium Pack',key:'BgU7uzoCmdZajpuMHP1Qi6vZ16YTN5qf9z9wcV9SMJQX',me:'premium_pack',os:'https://opensea.io/collection/premium-pack-307275323',sample:'Hwk5hNsr1xRhM8ATS85GL4vkbhCxsCFFENj5Np39WNXs'},
 {id:'cards',name:'Everdraw Cards (serialized)',key:'pMfBJosWNHNu41vYjEvwcY3UoY8RennRYXC4MBDtN2E',me:'everdraw_cards',os:'https://magiceden.io/marketplace/everdraw_cards',sample:'3TRo19PQfKqwGGHN8ayWbc6Q3xGScPSeLgrUErHBYfHn'},
];
// Game programs (Anchor). Discriminators verified against live txs.
const QUEST_PROGRAM='GtsS1APAxL2bEfQQeQ7pg1WCKu9Xjdd8cvV7sgJjw1rc';
const INV_PROGRAM='EaWSGGSZcScR4H8UQaY6EThML5MZNZD4gjC7rWiskZzj';
const GAME_ACCOUNTS=[
 ['Quest program',QUEST_PROGRAM],['Inventory program (CPI from quest)',INV_PROGRAM],
 ['Global config (in every quest ix)','GnGySc9afBjbTUtdyJnPWaEDjpowm7tU9Dk9DtrnsWcS'],
 ['Game authority / PFP creator','GU74DbFiNd2QZM2W3BYEhq6fGrFXqCubBxHXu15aMAqU'],
 ['Resolver (signs resolve_quest)','67jPo1qQFCKFhbAAeQ1K9vd7Pboz5nwNbdz2XUd6ShHu'],
 ['Lighthouse (wallet guard, not Everdraw)','L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95'],
];
const DISC={f161b4f540169465:'start_quest',f4b276818122063a:'resolve_quest','9ec05ea4f575ac1f':'settle_quest','465caa26932ba5b0':'prepare',d4b54f2cc8f20d69:'start_quest_alt'};
const INV_DISC={b16931d70376711f:'lock_items','0cd82c296aea68a0':'return_items','07d855ee364ff591':'grant'};
const KEYMAP=Object.fromEntries(COLS.map(c=>[c.key,c]));
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const short=a=>a?a.slice(0,4)+'…'+a.slice(-4):'';
const fmt=n=>Number(n||0).toLocaleString();

