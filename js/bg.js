// Page background: two illustrated scenes that crossfade by tab.
//   world  = bright cartoon landscape (browse / shop / reference tabs)
//   temple = dark glowing jungle temple (live quest / on-chain tabs)
(function () {
  const el = document.getElementById('bg'); if (!el) return;
  el.innerHTML = '<div class="scene world"></div><div class="scene temple"></div>';
  const world = el.querySelector('.world'), temple = el.querySelector('.temple');
  const TEMPLE = new Set(['feed', 'wquests', 'board', 'quest', 'scanner', 'saved']);
  const cur = () => (document.querySelector('#tabs button.on') || {}).dataset?.t || 'home';
  const set = t => {
    const dark = TEMPLE.has(t);
    world.classList.toggle('on', !dark); temple.classList.toggle('on', dark); el.classList.toggle('dark', dark);
  };
  set(cur());
  const tabs = document.getElementById('tabs');
  if (tabs) new MutationObserver(() => set(cur())).observe(tabs, { subtree: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', () => el.classList.toggle('paused', document.hidden));
})();
