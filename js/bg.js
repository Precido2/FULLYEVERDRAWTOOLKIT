// Page background: slowly drifting columns of Everdraw card art, dimmed so the UI stays readable.
(function () {
  const el = document.getElementById('bg'); if (!el) return;
  const IMG = id => `https://assets.everdraw.io/v1/cards/${id}.png`;
  const pool = () => {
    let ids = []; try { ids = Object.keys(CATALOG || {}); } catch (e) {}
    return ids.length > 20 ? ids : Array.from({ length: 160 }, (_, i) => String(i + 1));
  };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function build() {
    const ids = shuffle(pool().slice());
    const cols = Math.max(3, Math.min(10, Math.floor(innerWidth / 190)));
    const per = 12; let k = 0, html = '';
    for (let c = 0; c < cols; c++) {
      const set = Array.from({ length: per }, () => ids[k++ % ids.length]);
      const imgs = [...set, ...set].map(id => `<img src="${IMG(id)}" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">`).join('');
      html += `<div class="bgcol ${c % 2 ? 'up' : 'down'}" style="animation-duration:${110 + (c * 23) % 70}s">${imgs}</div>`;
    }
    el.innerHTML = html;
  }
  build();
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(build, 400); });
  addEventListener('ed:catalog', build);
  document.addEventListener('visibilitychange', () => el.classList.toggle('paused', document.hidden));
})();
