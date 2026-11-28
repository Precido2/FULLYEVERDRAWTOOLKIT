// Loader: pulls the markup from views/ and the code from js/ in order. index.html stays tiny.
(async () => {
  const BUILD = '20261128b'; // bump to bust browser caches
  const TABS = ['home','cards','packs','portfolio','scanner','feed','wquests','board','market','quest','upgrade','saved','refs'];
  const JS = ['env','bg','config','core','store','api','decoder','portfolio','scanner','quests','leaderboard','market',
              'odds','catalog','upgrade','refs','home','cards','packs','ui','saved','live','main'].map(n => `js/${n}.js`);
  const get = async p => { const r = await fetch(`${p}?v=${BUILD}`); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.text(); };
  const app = document.getElementById('app');
  try {
    const [hdr, nav, toast, ...tabs] = await Promise.all(
      ['views/header.html', 'views/nav.html', 'views/toast.html', ...TABS.map(t => `views/tabs/${t}.html`)].map(get));
    app.innerHTML = hdr + nav + '<main>' + tabs.join('\n') + '</main>' + toast;
  } catch (e) {
    app.innerHTML = '<p class="boot">Could not load the app files. Serve this folder over http(s) (e.g. GitHub Pages) instead of opening it from disk.</p>';
    return;
  }
  for (const src of JS) {
    await new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = `${src}?v=${BUILD}`; s.async = false;
      s.onload = res; s.onerror = () => rej(new Error('failed to load ' + src)); document.body.appendChild(s);
    }).catch(e => console.error(e));
  }
})();
