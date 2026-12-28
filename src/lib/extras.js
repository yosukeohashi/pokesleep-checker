// 図鑑・チーム・料理・育成・手持ちなどで使う計算
import { TYPES } from './engine.js';

export function createExtras(E) {
  const M = E.M;
  const X = M.extra;
  const isFinal = p => !M.evolution[p.name];
  const evPokemon = () => M.pokemon.filter(p => p.ev);

  // 基準個体（補正なし・サブなし・最終進化まで進化）の期待値
  function baseEv(p, level, opt = {}) {
    return E.evCalc({
      pk: p, level, nature: opt.nature || E.NEUTRAL(), names: opt.names || new Set(),
      evos: opt.evos === undefined ? p.ev.evos : opt.evos, sel: opt.sel || [0, 0, 0], seeds: 0,
      mode: opt.mode || 'solo', target: opt.target || '', maxSkill: false, side: true,
      teamHB: opt.teamHB || 0, berryMult: opt.berryMult || 1, event: opt.event || null
    });
  }

  const dexCache = {};
  function dexRows(level) {
    if (dexCache[level]) return dexCache[level];
    return (dexCache[level] = evPokemon().map(p => {
      const e = baseEv(p, level);
      return { p, e, berry: e.berryE + e.skillE, ingredient: e.ingE, skill: e.skillRP, all: e.metric.all, freq: e.freq };
    }));
  }
  function ingredientHolders(ing, level, finalOnly) {
    const rows = [];
    evPokemon().forEach(p => {
      if (finalOnly && !isFinal(p)) return;
      const where = [0, 1, 2].map(k => (p.ev.slots[k] || []).findIndex(o => o.n === ing));
      if (where.every(x => x < 0)) return;
      const sel = where.map(x => Math.max(0, x));
      const e = baseEv(p, level, { sel, target: ing });
      const amt = [0, 1, 2].map(k => where[k] >= 0 ? p.ev.slots[k][where[k]].a : 0);
      rows.push({ p, e, where, amt });
    });
    return rows.sort((a, b) => b.e.target - a.e.target);
  }

  // ---------- 保存した個体 ----------
  function recSel(rec, p) {
    const find = (k, nm) => Math.max(0, (p.ev.slots[k] || []).findIndex(o => nm && String(nm).indexOf(o.n) === 0));
    return [0, find(1, rec.ing30), find(2, rec.ing60)];
  }
  function recBase(rec, lv) {
    const p = E.pokeByName(rec.pokemon);
    if (!p || !p.ev) return null;
    const evos = rec.evos !== '' && rec.evos !== undefined && rec.evos !== null && !isNaN(Number(rec.evos)) ? Math.min(Number(rec.evos), p.ev.evos) : p.ev.evos;
    return { pk: p, level: lv, evos, sel: recSel(rec, p), seeds: Number(rec.seeds) || 0, mode: 'solo', target: rec.target || '', maxSkill: false, side: true };
  }
  function recSubs(rec) { return (rec.subs || []).map(n => n ? E.subByName(n) : null).concat([null, null, null, null, null]).slice(0, 5); }
  function recEv(rec, lv, extra) {
    const b = recBase(rec, lv);
    return b ? E.evOf(Object.assign(b, extra || {}), E.natureByName(rec.nature), recSubs(rec)) : null;
  }
  function recNeutral(rec, lv) {
    const b = recBase(rec, lv);
    return b ? E.evOf(E.refBase(b), E.NEUTRAL(), E.EMPTY) : null;
  }
  const recScore = r => Number(r.total === '' || r.total === undefined || r.total === null ? r.main : r.total) || 0;
  const isOld = r => r.total === '' || r.total === null || r.total === undefined;

  // ---------- チーム ----------
  // member: { name, lv, rec(記録オブジェクトまたはnull) }
  function memberCalc(m, teamHB, berrySet, mode, event) {
    const p = E.pokeByName(m.name);
    if (!p || !p.ev) return null;
    const lv = Math.max(1, Math.min(100, Number(m.lv) || 50));
    let nature = E.NEUTRAL(), subs = E.EMPTY, sel = [0, 0, 0], evos = p.ev.evos, label = '補正なし・サブなし';
    if (m.rec) {
      nature = E.natureByName(m.rec.nature);
      subs = recSubs(m.rec);
      sel = recSel(m.rec, p);
      const b = recBase(m.rec, lv);
      evos = b.evos;
      label = `${m.rec.nature}・${(m.rec.subs || []).filter(Boolean).slice(0, 3).join('／')}${m.rec.memo ? '｜' + m.rec.memo : ''}`;
    }
    const names = E.namesAt(subs, lv);
    const own = names.has('おてつだいボーナス') ? 1 : 0;
    const e = E.evCalc({ pk: p, level: lv, nature, names, evos, sel, seeds: 0, mode, target: '', maxSkill: false, side: true,
      teamHB: Math.max(0, teamHB - own), berryMult: berrySet.has(p.ev.berry) ? X.favoredBerry : 1, event });
    return { p, e, lv, label, hb: own, rec: m.rec };
  }
  function teamResult(members, opt) {
    const isl = X.islands[opt.field] || X.islands[0];
    const berrySet = new Set(isl.berries.length ? isl.berries : (opt.berries || []));
    const pre = members.map(m => m.name ? memberCalc(m, 0, berrySet, opt.mode, opt.event) : null);
    const hb = pre.reduce((t, r) => t + (r ? r.hb : 0), 0);
    const res = members.map(m => m.name ? memberCalc(m, hb, berrySet, opt.mode, opt.event) : null);
    const ing = {};
    let berryE = 0, ingE = 0, skillE = 0, skillRP = 0, procs = 0;
    res.forEach(r => {
      if (!r) return;
      berryE += r.e.berryE; ingE += r.e.ingE; skillE += r.e.skillE; skillRP += r.e.skillRP; procs += r.e.procs;
      Object.keys(r.e.ingBreak).forEach(n => { ing[n] = (ing[n] || 0) + r.e.ingBreak[n]; });
    });
    return { res, hb, ing, berryE, ingE, skillE, skillRP, procs, isl, berrySet, ingCount: Object.values(ing).reduce((a, b) => a + b, 0) };
  }
  function autoScore(R, goal, recipeName) {
    const sumAll = R.berryE + R.ingE + R.skillRP;
    if (goal === 'berry') return R.berryE + R.skillE + sumAll * 1e-6;
    if (goal === 'ing') return R.ingE + sumAll * 1e-6;
    if (goal === 'recipe') {
      const rc = X.recipes.find(x => x.name === recipeName);
      if (!rc) return sumAll;
      const ratios = rc.ings.map(i => (R.ing[i.n] || 0) * 7 / i.a);
      const minR = Math.min(...ratios);
      const fill = ratios.reduce((t, x) => t + Math.min(x, minR + 1), 0);
      return minR * 1e6 + fill * 1e3 + sumAll * 1e-3;
    }
    return sumAll;
  }
  // 1匹ずつ一番よくなる個体を足し、そのあと入れ替えて改善する
  function searchTeam(cands, opt, goal, recipeName) {
    if (!cands.length) return null;
    const empty = { name: '', lv: 50, rec: null };
    const pad = t => t.concat(Array(5 - t.length).fill(empty));
    const evalT = t => autoScore(teamResult(pad(t), opt), goal, recipeName);
    let team = [];
    const used = new Set();
    for (let k = 0; k < 5 && used.size < cands.length; k++) {
      let best = -1, bestV = -Infinity;
      cands.forEach((c, i) => { if (used.has(i)) return; const v = evalT(team.concat([c])); if (v > bestV) { bestV = v; best = i; } });
      used.add(best); team.push(cands[best]);
    }
    let cur = evalT(team), improved = true, pass = 0;
    while (improved && pass++ < 4) {
      improved = false;
      for (let s = 0; s < team.length; s++) {
        cands.forEach((c, i) => {
          if (used.has(i)) return;
          const t2 = team.slice(); t2[s] = c;
          const v = evalT(t2);
          if (v > cur + 1e-9) { used.delete(cands.indexOf(team[s])); used.add(i); team = t2; cur = v; improved = true; }
        });
      }
    }
    const full = pad(team);
    return { team: full, R: teamResult(full, opt), n: cands.length };
  }

  // ---------- 料理 ----------
  const recipeBonus = lv => X.recipeBonus[Math.max(0, Math.min(X.recipeBonus.length - 1, lv - 1))];
  const recipeEnergy = (r, lv, event) => r.value * recipeBonus(lv) * (event ? event.cookMult : 1);
  function planMenu(pool0, cat, cap, lv, event) {
    const pool = Object.assign({}, pool0);
    const list = X.recipes.filter(r => r.type === cat).map(r => ({ r, n: r.ings.reduce((t, i) => t + i.a, 0), e: recipeEnergy(r, lv, event) }))
      .filter(o => o.n <= cap).sort((a, b) => b.e - a.e);
    const meals = [];
    for (let k = 0; k < 21; k++) {
      const o = list.find(x => x.r.ings.every(i => (pool[i.n] || 0) >= i.a));
      if (o) { o.r.ings.forEach(i => { pool[i.n] -= i.a; }); meals.push({ name: o.r.name, e: o.e }); }
      else {
        const names = Object.keys(pool).filter(n => pool[n] >= 1).sort((a, b) => (M.ev.ingEnergy[b] || 0) - (M.ev.ingEnergy[a] || 0));
        let left = cap, e = 0;
        names.forEach(n => { const use = Math.min(left, Math.floor(pool[n])); pool[n] -= use; left -= use; e += use * (M.ev.ingEnergy[n] || 0); });
        meals.push({ name: 'ごちゃまぜ' + cat.replace(/・.*/, ''), e: e * (event ? event.cookMult : 1), mixed: true });
      }
    }
    return { cat, meals, total: meals.reduce((t, m) => t + m.e, 0), left: pool };
  }
  function weekForecast(R, opt) {
    if (!R.res.some(Boolean)) return null;
    const pool = {};
    Object.keys(R.ing).forEach(n => { pool[n] = R.ing[n] * 7; });
    if (opt.useStock) Object.keys(opt.stock || {}).forEach(n => { pool[n] = (pool[n] || 0) + opt.stock[n]; });
    const cats = opt.cat === 'auto' ? X.recipeTypes : [opt.cat];
    const plans = cats.map(c => planMenu(pool, c, opt.cap, opt.lv, opt.event)).sort((a, b) => b.total - a.total);
    const plan = plans[0];
    const cook = plan.total * (opt.great ? 1.1 : 1);
    const berry = R.berryE * 7, skill = R.skillE * 7;
    const total = berry + skill + cook;
    let idx = 0;
    R.isl.th.forEach((v, i) => { if (total >= v) idx = i; });
    return { plan, plans, cook, berry, skill, total, idx, next: R.isl.th[idx + 1] };
  }

  // ---------- 育成 ----------
  function candyExp(lv, nature) {
    const base = X.candyExp.find(x => lv < x[0])[1];
    if (nature > 0) return Math.round(base * X.candyNature.up);
    if (nature < 0) return Math.round(base * X.candyNature.down);
    return base;
  }
  // G: { cur, target, type(経験値倍率), nature(1/0/-1), remain }
  function growSim(G) {
    const maxT = X.expTableMax;
    const out = { candies: 0, shards: 0, steps: [], over: null };
    let lv = G.cur;
    const tgt = Math.min(G.target, maxT);
    let need = lv < tgt ? Math.ceil(X.expTable[lv + 1] * G.type) : 0;
    if (G.remain && Number(G.remain) > 0 && lv < tgt) need = Math.min(need, Number(G.remain));
    const marks = new Set([10, 25, 30, 40, 50, 60, 65, tgt]);
    let guard = 0;
    while (lv < tgt && guard++ < 100000) {
      out.candies++;
      out.shards += X.shardTable[lv + 1];
      need -= candyExp(lv, G.nature);
      while (need <= 0 && lv < tgt) {
        lv++;
        if (marks.has(lv)) out.steps.push({ lv, candies: out.candies, shards: out.shards });
        if (lv < tgt) need += Math.ceil(X.expTable[lv + 1] * G.type);
      }
    }
    if (G.target > maxT) {
      const from = Math.max(G.cur, maxT);
      const exp = X.lv65to70Candies * 25 * G.type * (G.target - from) / 5;
      out.over = { from, to: G.target, candies: Math.ceil(exp / candyExp(65, G.nature)) };
    }
    return out;
  }
  const PLAN_STOPS = [10, 25, 30, 40, 50, 55, 60, 65];
  function planGrowth(records, opt) {
    const empty = new Set();
    const cands = records.filter(r => opt.status.includes(r.status || '候補')).map(r => {
      const p = E.pokeByName(r.pokemon);
      if (!p || !p.ev) return null;
      const nat = E.natureByName(r.nature);
      return { r, lv: Number(r.curLv) || opt.defLv, expType: X.expTypeAuto[r.pokemon] || 1, nat: nat.up === 'exp' ? 1 : (nat.down === 'exp' ? -1 : 0) };
    }).filter(Boolean);
    const val = (c, lv) => { const m = memberCalc({ name: c.r.pokemon, lv, rec: c.r }, 0, empty, 'solo'); return m ? m.e.metric.all : 0; };
    let budget = Number(opt.budget) || 0;
    const steps = [];
    let guard = 0;
    while (guard++ < 200) {
      let best = null;
      cands.forEach(c => {
        const to = PLAN_STOPS.find(s => s > c.lv);
        if (!to) return;
        const s = growSim({ cur: c.lv, target: to, type: c.expType, nature: c.nat });
        if (s.shards > budget) return;
        const gain = val(c, to) - val(c, c.lv);
        const eff = gain / Math.max(1, s.shards);
        if (!best || eff > best.eff) best = { c, to, s, gain, eff };
      });
      if (!best || best.gain <= 0) break;
      steps.push({ name: best.c.r.pokemon, memo: best.c.r.memo, from: best.c.lv, to: best.to, shards: best.s.shards, candies: best.s.candies, gain: best.gain });
      budget -= best.s.shards;
      best.c.lv = best.to;
    }
    return { steps, left: budget, n: cands.length };
  }

  return {
    isFinal, evPokemon, baseEv, dexRows, ingredientHolders,
    recBase, recSubs, recEv, recNeutral, recScore, isOld,
    memberCalc, teamResult, autoScore, searchTeam,
    recipeBonus, recipeEnergy, planMenu, weekForecast,
    candyExp, growSim, planGrowth, TYPES
  };
}
