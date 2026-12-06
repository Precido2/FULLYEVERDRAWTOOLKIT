// Loader: pulls the markup from views/ and the code from js/. index.html stays tiny.
// Speed: script files are preloaded IN PARALLEL with the views, then executed in order (no serial round trips).
(async () => {
  const BUILD = '20261129b'; // bump to bust browser caches
  const TABS = ['home','cards','packs','portfolio','scanner','feed','wquests','board','market','quest','upgrade','saved','refs'];
  const JS = ['env','bg','config','core','store','api','decoder','portfolio','scanner','quests','runs','leaderboard','market',
              'odds','catalog','picker','ticker','upgrade','refs','home','cards','download','packs','ui','saved','live','main'].map(n => `js/${n}.js?v=${BUILD}`);
  JS.forEach(src => { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'script'; l.href = src; document.head.appendChild(l); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  const get = async p => { const r = await fetch(`${p}?v=${BUILD}`); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.text(); };
  const app = document.getElementById('app');
  try {
    const [tick, hdr, nav, toast, ...tabs] = await Promise.all(
      ['views/ticker.html', 'views/header.html', 'views/nav.html', 'views/toast.html', ...TABS.map(t => `views/tabs/${t}.html`)].map(get));
    app.innerHTML = tick + hdr + nav + '<main>' + tabs.join('\n') + '</main>' + toast;
  } catch (e) {
    app.innerHTML = '<p class="boot">Could not load the app files. Serve this folder over http(s) (e.g. GitHub Pages) instead of opening it from disk.</p>';
    return;
  }
  // inserting all tags at once = parallel download; async=false keeps execution order
  JS.forEach(src => {
    const s = document.createElement('script'); s.src = src; s.async = false;
    s.onerror = () => console.error('failed to load ' + src); document.body.appendChild(s);
  });
})();
