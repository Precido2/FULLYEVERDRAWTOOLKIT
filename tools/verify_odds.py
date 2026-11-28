#!/usr/bin/env python3
"""Back-test the Quest Odds formula against real, settled quest runs.

  python3 tools/verify_odds.py                 # pull runs + catalog from your Supabase (reads js/env.js)
  python3 tools/verify_odds.py --days 30       # only runs from the last 30 days
  python3 tools/verify_odds.py --dump d.json   # save what was pulled
  python3 tools/verify_odds.py --file d.json   # re-analyse offline
  python3 tools/verify_odds.py --rows mine.jsonl   # score rows you pasted from the Supabase table

Only SETTLED runs (survivors known) are scored; runs that are merely 'resolved' have draws but no outcome yet.

Formula under test (js/odds.js):
  s = clamp(base(difficulty) + GAP[hero][quest] + 5*skill + 5*trait + equip, 5, 95)
  quest success = 1 - prod(1 - s_i)
Difficulty is NOT stored on-chain, so each quest id's base is estimated by maximum likelihood and
compared with the five documented values. If the formula is right, those estimates cluster on
52 / 47 / 37 / 27 / 22. Stdlib only.
"""
import argparse, json, math, re, sys, time, urllib.request
from collections import defaultdict

DIFF = {'Very Easy': 52, 'Easy': 47, 'Normal': 37, 'Hard': 27, 'Very Hard': 22}
RAR = ['Common', 'Rare', 'Epic', 'Legendary']
GAP = [[0, -10, -35, -65], [5, 0, -10, -35], [10, 5, 0, -10], [15, 10, 5, 0]]  # [hero][quest]
EQ = {'Common': (8, 4), 'Rare': (12, 6), 'Epic': (24, 12), 'Legendary': (32, 16)}  # (recommended, not)
clamp = lambda v: max(5, min(95, v))

# ------------------------------------------------------------------ data
def backend(cfg, fn, body):
    req = urllib.request.Request(f"{cfg['API_URL'].rstrip('/')}/functions/v1/{fn}", json.dumps(body).encode(),
        {'content-type': 'application/json', 'apikey': cfg['ANON_KEY'], 'authorization': 'Bearer ' + cfg['ANON_KEY']})
    for a in range(4):
        try:
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:
            if a == 3: raise
            time.sleep(1.5 * 2 ** a)

def load_cfg(path='js/env.js'):
    s = open(path).read()
    return {k: re.search(k + r"\s*:\s*'([^']+)'", s).group(1) for k in ('API_URL', 'ANON_KEY')}

def read_rows(path):  # rows copied from the Supabase table, one JSON object per line (junk before the first '{' is ignored)
    out = []
    for line in open(path):
        if '{' in line:
            try: out.append(json.loads(line[line.index('{'):]))
            except ValueError: print('skipped an unreadable line', file=sys.stderr)
    return out

def fetch(days, rows_file=None):
    cfg = load_cfg()
    cards = backend(cfg, 'catalog', {})['cards']
    if rows_file: return {'cards': cards, 'runs': read_rows(rows_file)}
    since = int(time.time() - days * 86400) if days else 0
    runs, off = [], 0
    while True:
        j = backend(cfg, 'runs', {'since': since, 'limit': 1000, 'offset': off, 'status': 'settled'})
        runs += j['runs']; print(f'\rpulled {len(runs)} runs', end='', file=sys.stderr)
        if not j.get('more'): break
        off = j['nextOffset']
    print(file=sys.stderr)
    return {'cards': cards, 'runs': runs}

# ------------------------------------------------------------------ model
def equip_bonus(rar, rec): return EQ[rar][0 if rec else 1] if rar in EQ else 0

def pred(base, hr, qr, skill, trait, er, rec=True):
    return clamp(base + GAP[hr][qr] + 5 * skill + 5 * trait + equip_bonus(er, rec))

def ll(p, y):  # log-likelihood of one outcome at probability p (percent)
    p = min(max(p / 100, 1e-6), 1 - 1e-6)
    return math.log(p if y else 1 - p)

def observations(data):
    cards = {int(k): v for k, v in data['cards'].items()}
    obs, runs = [], []
    js = lambda x: json.loads(x) if isinstance(x, str) else x
    for r in data['runs']:
        party, surv, draws, q = js(r.get('party')), js(r.get('survivors')), js(r.get('draws')), cards.get(r.get('quest'))
        if not party or not surv or len(party) != len(surv) or not q or q.get('rarity') not in RAR: continue
        rows = []
        for i, (p, alive) in enumerate(zip(party, surv)):
            h = cards.get(p['hero']); e = cards.get(p['equip']) if p.get('equip') else None
            if not h or h.get('rarity') not in RAR: rows = None; break
            rows.append(dict(quest=r['quest'], qr=RAR.index(q['rarity']), hr=RAR.index(h['rarity']),
                skill=int(bool(h.get('skill')) and h['skill'] == q.get('skill')),
                trait=int(bool(h.get('trait')) and h['trait'] == q.get('trait')),
                er=e['rarity'] if e and e.get('rarity') in RAR else '', y=int(bool(alive)), run=r['run'], di=i, dr=draws, hid=p['hero']))
        if rows:
            cnt = defaultdict(int)
            for o in rows: cnt[o['hid']] += 1
            for o in rows: o['dup'] = cnt[o['hid']]   # >1: same hero card used several times in one party
            obs += rows; runs.append(rows)
    return obs, runs

def run_viol(rows, k, b, rec):
    """Mismatches of 'draws[i+k] < s*100' for ONE run. When the same hero card is in the party several times the
    decoder cannot say WHICH copy lived (it marks the first copies), so each such group takes its best assignment."""
    from itertools import combinations
    groups = defaultdict(list)
    for o in rows: groups[o['hid']].append(o)
    tot = 0
    for g in groups.values():
        lives = []
        for o in g:
            if len(o['dr']) <= o['di'] + k: lives.append(None); continue
            lives.append(o['dr'][o['di'] + k] < pred(b, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec) * 100)
        if None in lives: continue
        alive = sum(o['y'] for o in g)
        tot += min(sum(lives[i] != (i in S) for i in range(len(g))) for S in combinations(range(len(g)), alive))
    return tot

def draw_runs(runs, k=1): return [rs for rs in runs if rs[0]['dr'] and all(len(o['dr']) > o['di'] + k for o in rs)]

def draw_total(runs, rec, k=1):
    byq = defaultdict(list)
    for rs in draw_runs(runs, k): byq[rs[0]['quest']].append(rs)
    return sum(min(sum(run_viol(rs, k, d, rec) for rs in rr) for d in DIFF.values()) for rr in byq.values())

def fit_base(rows, rec):
    best = max(range(0, 101), key=lambda b: sum(ll(pred(b, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec), o['y']) for o in rows))
    return best

# ------------------------------------------------------------------ report
def table(rows, head):
    w = [max(len(str(x)) for x in col) for col in zip(head, *rows)]
    f = lambda r: '  '.join(str(x).ljust(w[i]) for i, x in enumerate(r))
    print(f(head)); print(f(['-' * x for x in w]))
    for r in rows: print(f(r))

def analyse(data, min_n):
    allobs, runs = observations(data)
    obs = [o for o in allobs if o['dup'] == 1]
    ndup = len(allobs) - len(obs)
    if ndup: print(f'NOTE: {ndup} hero slots are repeated copies of the same card in one party; the stored survivor order is unreliable for them, '
                   f'so they are excluded from hero-level sections 1-4 (section 4b handles them exactly) and kept for section 5.\n')
    if len(obs) < 30: sys.exit(f'only {len(obs)} usable hero outcomes - need more settled runs')
    rules = defaultdict(int)
    for r in data['runs']: rules[(r.get('rules') or '?')[:8]] += 1
    if len(rules) > 1: print('NOTE: runs span', len(rules), 'different rule hashes', dict(rules), '- the formula may differ between them; compare separately.\n')
    print(f'{len(runs)} settled runs, {len(obs)} hero outcomes, {len({o["quest"] for o in obs})} distinct quests\n')

    # 1. per-quest base estimate under both equipment assumptions
    for rec, label in ((True, 'equipment = "recommended" bonus'), (False, 'equipment = non-recommended bonus')):
        print(f'== 1. Estimated base per quest ({label}) ==')
        byq = defaultdict(list)
        for o in obs: byq[o['quest']].append(o)
        out, hits, tot = [], 0, 0
        for q, rows in sorted(byq.items(), key=lambda kv: -len(kv[1])):
            if len(rows) < min_n: continue
            b = fit_base(rows, rec); near = min(DIFF.items(), key=lambda kv: abs(kv[1] - b))
            se = math.sqrt(sum(pred(b, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec) / 100 * (1 - pred(b, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec) / 100) for o in rows)) / len(rows) * 100
            ok = abs(near[1] - b) <= max(3, 2 * se)
            hits += ok; tot += 1
            out.append([q, len(rows), f'{100 * sum(o["y"] for o in rows) / len(rows):.0f}%', b, f'{near[0]} ({near[1]})', 'yes' if ok else 'NO'])
        if out:
            table(out[:25], ['quest', 'n', 'observed', 'fitted base', 'nearest difficulty', 'on a documented value'])
            print(f'-> {hits}/{tot} quests fit a documented base within ~2 SE\n')
        else: print(f'(no quest has >= {min_n} hero outcomes; lower --min-n)\n')

    # choose the equipment assumption that explains the data better, using each quest's own fitted documented base
    def total_ll(rec):
        t = 0; byq = defaultdict(list)
        for o in obs: byq[o['quest']].append(o)
        for rows in byq.values():
            b = min(DIFF.values(), key=lambda d: -sum(ll(pred(d, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec), o['y']) for o in rows))
            t += sum(ll(pred(b, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec), o['y']) for o in rows)
        return t
    la, lb = total_ll(True), total_ll(False)
    rec = la >= lb
    if len(draw_runs(runs)) >= 20:
        va, vb = draw_total(runs, True), draw_total(runs, False)
        print(f'draw-test mismatches: recommended={va}  non-recommended={vb}  (this hard test decides when draws exist)')
        rec = va <= vb
    print(f'== 2. Equipment assumption ==\nlog-likelihood with documented bases: recommended={la:.1f}  non-recommended={lb:.1f}  -> using {"recommended" if rec else "non-recommended"}\n')

    # snap each quest to its best documented base; this is the "formula as documented" prediction
    byq = defaultdict(list)
    for o in obs: byq[o['quest']].append(o)
    base = {q: min(DIFF.values(), key=lambda d: -sum(ll(pred(d, o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec), o['y']) for o in rows)) for q, rows in byq.items()}
    for rs in runs:
        for o in rs:
            if o['quest'] in base: o['p'] = pred(base[o['quest']], o['hr'], o['qr'], o['skill'], o['trait'], o['er'], rec)

    # 3. calibration
    print('== 3. Calibration: predicted vs actual hero survival ==')
    bk = defaultdict(list)
    for o in obs: bk[min(int(o['p'] // 10), 9)].append(o)
    rows = []
    for k in sorted(bk):
        g = bk[k]; pm = sum(o['p'] for o in g) / len(g); am = 100 * sum(o['y'] for o in g) / len(g)
        se = 100 * math.sqrt(max(pm / 100 * (1 - pm / 100), 1e-9) / len(g))
        rows.append([f'{k * 10}-{k * 10 + 10}%', len(g), f'{pm:.1f}%', f'{am:.1f}%', f'{am - pm:+.1f}', 'ok' if abs(am - pm) <= 2 * se else 'OFF'])
    table(rows, ['predicted bucket', 'n', 'mean predicted', 'actual', 'gap (pts)', 'within 2 SE'])
    brier = sum((o['p'] / 100 - o['y']) ** 2 for o in obs) / len(obs)
    mean_y = sum(o['y'] for o in obs) / len(obs)
    print(f'Brier score {brier:.4f} (always guessing the overall rate {mean_y:.0%} would give {mean_y * (1 - mean_y):.4f}; lower = better)\n')

    # 4. term isolation: residual (actual - predicted) by feature
    print('== 4. Term check: residual = actual - predicted survival, in points (should be ~0) ==')
    def resid(name, pick):
        g = [o for o in obs if pick(o)]
        if len(g) < 15: return None
        pm = sum(o['p'] for o in g) / len(g); am = 100 * sum(o['y'] for o in g) / len(g)
        se = 100 * math.sqrt(sum(o['p'] / 100 * (1 - o['p'] / 100) for o in g)) / len(g)
        return [name, len(g), f'{pm:.1f}%', f'{am:.1f}%', f'{am - pm:+.1f}', 'ok' if abs(am - pm) <= 2 * se else 'OFF']
    rows = [resid('skill matched', lambda o: o['skill']), resid('skill not matched', lambda o: not o['skill']),
            resid('trait matched', lambda o: o['trait']), resid('trait not matched', lambda o: not o['trait']),
            resid('no equipment', lambda o: not o['er'])]
    rows += [resid(f'equip {r}', lambda o, r=r: o['er'] == r) for r in RAR]
    rows += [resid(f'hero {RAR[h]} on {RAR[q]} quest', lambda o, h=h, q=q: o['hr'] == h and o['qr'] == q) for h in range(4) for q in range(4)]
    rows += [resid('prediction hit the 95% clamp', lambda o: o['p'] >= 95), resid('prediction hit the 5% clamp', lambda o: o['p'] <= 5)]
    table([r for r in rows if r], ['group', 'n', 'predicted', 'actual', 'gap (pts)', 'within 2 SE'])

    # 4b. deterministic test: hero i survives iff draws[i+k] < s*100 (k=1 per the community docs)
    print('\n== 4b. Draw test: does draws[i+k] < s*100 reproduce every survivor? (hard yes/no, no statistics) ==')
    DR = draw_runs(runs, 1)
    if len(DR) < 20: print('(too few runs with on-chain draws)')
    else:
        rows_out = []
        for k in (0, 1, 2):
            R = draw_runs(runs, k); n = sum(len(rs) for rs in R); tot = draw_total(runs, rec, k)
            rows_out.append([f'draws[i+{k}]', n, tot, f'{100 * (1 - tot / max(n, 1)):.1f}%'])
        table(rows_out, ['rule', 'heroes', 'mismatches (best documented base per quest)', 'exact agreement'])
        print('A correct rule + correct formula gives ~100%; wrong index ~60%. Quests that still mismatch:')
        byq = defaultdict(list)
        for rs in DR: byq[rs[0]['quest']].append(rs)
        bad = []
        for q, rr in byq.items():
            v_ = {d: sum(run_viol(rs, 1, d, rec) for rs in rr) for d in DIFF.values()}; bd = min(v_, key=v_.get)
            if v_[bd]:
                free = min(range(0, 101), key=lambda bb: sum(run_viol(rs, 1, bb, rec) for rs in rr))
                bad.append([q, sum(len(rs) for rs in rr), bd, v_[bd], free, sum(run_viol(rs, 1, free, rec) for rs in rr)])
        table(sorted(bad, key=lambda r: -r[3])[:20], ['quest', 'heroes', 'best doc. base', 'mismatches', 'best any base', 'mismatches']) if bad else print('none - every hero outcome matches')
        hi = sum(1 for rs in DR for o in rs if o['dup'] == 1 and o['y'] and o['dr'][o['di'] + 1] >= 9500)
        lo = sum(1 for rs in DR for o in rs if o['dup'] == 1 and not o['y'] and o['dr'][o['di'] + 1] < 500)
        print(f'Outcomes impossible under the 5-95% clamp (non-duplicate heroes): survived with draw >= 95%: {hi}, died with draw < 5%: {lo}')

    # 5. quest-level: success rule and independence
    print('\n== 5. Quest level: success = 1 - prod(1 - s) and independence ==')
    runs = [rs for rs in runs if all('p' in o for o in rs)]
    pw = aw = pall = 0; allp = []
    for rs in runs:
        ps = [o['p'] / 100 for o in rs]; f = math.prod(1 - p for p in ps)
        pw += 1 - f; aw += any(o['y'] for o in rs); allp.append(f)
    n = len(runs)
    print(f'predicted success {100 * pw / n:.1f}%  vs  actual {100 * aw / n:.1f}%   (n={n})')
    multi = [rs for rs in runs if len(rs) > 1]
    if multi:
        exp_wipe = sum(math.prod(1 - o['p'] / 100 for o in rs) for rs in multi); act_wipe = sum(not any(o['y'] for o in rs) for rs in multi)
        exp_clean = sum(math.prod(o['p'] / 100 for o in rs) for rs in multi); act_clean = sum(all(o['y'] for o in rs) for rs in multi)
        print(f'party wipes (multi-hero parties, n={len(multi)}): expected {exp_wipe:.1f}, actual {act_wipe}')
        print(f'everyone survives:                               expected {exp_clean:.1f}, actual {act_clean}')
        print('(far more wipes AND clean sweeps than expected => hero fates are correlated, not independent)')
    print('\nNotes: bases are fitted per quest from the same data, so section 1 is the main test of the base/gap numbers; '
          'sections 3-5 check the remaining terms. Small groups are noisy - trust gaps only where n is large and "OFF" repeats.')

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--days', type=int, default=0, help='only runs from the last N days (0 = all)')
    ap.add_argument('--file'); ap.add_argument('--rows', help='file of pasted quest_runs rows (JSON per line); cards still come from your catalog'); ap.add_argument('--dump'); ap.add_argument('--min-n', type=int, default=30)
    a = ap.parse_args()
    data = json.load(open(a.file)) if a.file else fetch(a.days, a.rows)
    if a.dump: json.dump(data, open(a.dump, 'w')); print('saved', a.dump, file=sys.stderr)
    analyse(data, a.min_n)
