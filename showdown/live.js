/* ===================== LIVE PANEL =====================
 * What the Showdown version adds to the main Rotom-Calc (../index.html); see hooks.js. It runs
 * inside Pokémon Showdown or Drafteon, in an iframe opened by
 * showdown-userscripts/rotom-calc-live.user.js, and follows a real battle.
 *
 * Messages in:  {rotom:'battle', snap}    raw battle facts, from the hosting site
 *               {rotom:'league', league}  drafted rosters, from Drafteon
 *               {rotom:'live-end'}        the battle was closed
 *               {rotom:'session', json}   your saved rosters + Box, from the userscript's copy inside THIS page
 * Messages out: {rotom:'ready'}, {rotom:'damage', ...} (for the move buttons)
 *
 * Live Pokémon are temporary builds. This page reads your saved rosters but never writes to storage. A fact is only applied when it CHANGES in the battle, so anything you edit by
 * hand stays until the battle itself says otherwise. */
const EMBED = window.parent !== window;
const LIVE_HOSTS = /^https:\/\/(play\.pokemonshowdown\.com|(www\.)?drafteon\.com|[\w-]+\.psim\.us)$/;
const LIVE = { on:false, paused:false, snap:null, games:{}, g:null, origin:null, ctx0:null, assume:'none', league:null };
const LIVE_WEATHER = { sunnyday:'sun', desolateland:'sun', raindance:'rain', primordialsea:'rain', sandstorm:'sand', snow:'snow', snowscape:'snow', hail:'snow' };
const LIVE_TERRAIN = { electricterrain:'electric', grassyterrain:'grassy', psychicterrain:'psychic', mistyterrain:'misty' };
const LIVE_ASSUME = { none:'No investment', bulk:'Bulky', off:'Offensive' };
function liveActive(){ return LIVE.on && !LIVE.paused && !!LIVE.g; }
function liveFreshCtx(){ return { hpPct:100, atkStage:0, defStage:0, spaStage:0, spdStage:0, speStage:0, status:'', tera:false, typeOverride:null }; }
function liveSend(msg){ if (EMBED && LIVE.origin) window.parent.postMessage(msg, LIVE.origin); }

/* ---------- names ---------- */
function liveSpecies(m){
  for (const n of [m.species, m.base]){
    if (!n) continue;
    const sp = findSpeciesByName(String(n).replace(/-(\*|Gmax)$/,'')); if (sp) return sp;
  }
  return null;
}
/** Drafteon stores "TAUROS" + "PALDEA_AQUA_BREED"; a Mega entry means its base species on a roster. */
function leagueSpecies(name, variant){
  const base = toId(name), v = String(variant||'').toUpperCase();
  if (!v || /^(MEGA|GMAX|PRIMAL)/.test(v) || /_GMAX$/.test(v)){
    const s = bySpeciesId.get(base + (/^RAPID_STRIKE/.test(v) ? 'rapidstrike' : '')); return s ? normalFormeOf(s) : null;
  }
  const words = v.replace(/_(MASK|BREED|STRIPED|STANDARD)$/,'').toLowerCase(), id = toId(words);
  const tries = [base+id, base+({female:'f', 'galarzen':'galar', zen:''}[id] ?? id), base+'paldea'+id, base];
  for (const t of tries){ const s = bySpeciesId.get(t); if (s) return normalFormeOf(s); }
  return null;
}

/* ---------- builds ---------- */
/** Your own side's request gives exact final stats, so points and nature can be read back out of them. */
function liveSolveSpread(sp, stats, maxhp, natureId){
  const hp = maxhp - sp.bs.hp - 75;
  if (sp.bs.hp !== 1 && (hp < 0 || hp > SETTINGS.cap)) return null;
  let best = null;
  for (const n of DEX.natures){
    if (natureId && n.id !== natureId) continue;
    const pts = emptyPoints(); pts.hp = Math.max(0, hp); let ok = true;
    for (const k of ['atk','def','spa','spd','spe']){
      let p = 0; while (p <= SETTINGS.cap && calcStat(sp.bs[k], k, p, n.id) !== stats[k]) p++;
      if (p > SETTINGS.cap){ ok = false; break; } pts[k] = p;
    }
    if (!ok) continue;
    const total = STAT_KEYS.reduce((a,k)=>a+pts[k],0), over = Math.max(0, total-SETTINGS.budget);
    const score = over*100 + (SETTINGS.budget-Math.min(total,SETTINGS.budget)) + (n.plus && n.plus!==n.minus ? 0 : .5);
    if (!best || score < best.score) best = { nature:n.id, points:pts, score };
  }
  return best;
}
function liveSig(b){ return JSON.stringify([b.formeId,b.item,b.ability,b.nature,b.points,b.moves,b.teraType]); }
function liveHasBuild(b){ return !!(b.item || b.moves.some(Boolean) || pointsSpent(b)); }
/** The saved roster that best matches a team, used to guess what hasn't been revealed. */
function livePriorSlot(ids, notIdx){
  let best = -1, bestN = 0;
  state.teamSlots.mine.forEach((sl,i)=>{
    if (i === notIdx) return; const have = rosterIds(sl), n = ids.filter(id=>have.includes(id)).length;
    if (n > bestN || (n === bestN && n && i === state.activeSlotIdx.opp)){ best = i; bestN = n; }
  });
  return (bestN >= 2 && bestN*2 >= ids.length) ? best : -1;
}
function livePrior(slotIdx, speciesId){
  const sl = state.teamSlots.mine[slotIdx]; if (!sl) return null;
  const own = (sl.mons||[]).find(b=>b.speciesId===speciesId && liveHasBuild(b)); if (own) return own;
  for (const t of (sl.teams||[])){ const s = teamSets(t).find(x=>x.species===speciesId); if (s) return buildFromSet(s); }
  return null;
}
function liveNewBuild(sp, slotIdx, isOpp){
  const src = slotIdx >= 0 ? livePrior(slotIdx, sp.id) : null, b = newBuild(sp.id);
  if (src){
    const c = JSON.parse(JSON.stringify(src)), stone = c.item;
    if (c.formeId !== c.speciesId){ setMegaState(c, false, null); c.formeId = c.speciesId; if (!c.item) c.item = stone; }
    Object.assign(b, c, { uid:b.uid }); if (!b.ability) b.ability = defaultAbility(sp.id);
  } else {
    b.ability = defaultAbility(sp.id) || b.ability;
    if (isOpp) liveAssume(b, sp);
  }
  return { b, prior:!!src };
}
function liveAssume(b, sp){
  b.points = emptyPoints(); b.nature = 'serious';
  if (LIVE.assume === 'bulk') Object.assign(b.points, { hp:32, def:17, spd:17 });
  if (LIVE.assume === 'off'){ const k = sp.bs.atk >= sp.bs.spa ? 'atk' : 'spa'; Object.assign(b.points, { hp:2, spe:32, [k]:32 }); b.nature = k==='atk' ? 'adamant' : 'modest'; }
}

/* ---------- applying a snapshot ---------- */
function liveChanged(rec, key, val){ const j = JSON.stringify(val===undefined?null:val); if (rec.last[key] === j) return false; rec.last[key] = j; return true; }
function liveApplyMon(g, side, m, slotIdx){
  const sp = liveSpecies(m); if (!sp) return null;
  const base = normalFormeOf(sp), key = side+'|'+m.key; let rec = g.recs.get(key);
  // Rebuild if this turned out to be a different species (Illusion), or a better guess is available and you haven't touched it.
  if (rec && (rec.b.speciesId !== base.id || (!rec.prior && slotIdx >= 0 && livePrior(slotIdx, base.id) && liveSig(rec.b) === rec.sig))){ rec = null; }
  if (!rec){ const nb = liveNewBuild(base, slotIdx, side==='opp'); rec = { b:nb.b, prior:nb.prior, last:{}, ctx:liveFreshCtx(), exact:false }; g.recs.set(key, rec); }
  const b = rec.b, known = [], touched = rec.sig && liveSig(b) !== rec.sig;
  if (m.name && toId(m.name) !== toId(sp.name) && toId(m.name) !== toId(base.name)) b.nickname = String(m.name).slice(0,24);
  b.shiny = !!m.shiny;
  if (liveChanged(rec, 'forme', sp.id) && b.formeId !== sp.id) switchDisplayForme(b, sp);
  const ab = m.ability ? findAbilityByName(m.ability) : null;
  if (ab){ known.push(ab.name); if (liveChanged(rec, 'ability', ab.id)) b.ability = ab.id; }
  if (m.item === 'none'){ known.push('no item'); if (liveChanged(rec, 'item', 'none')) b.item = ''; }
  else if (m.item){ const it = findItemByName(m.item); if (it){ known.push(it.name); if (liveChanged(rec, 'item', it.id)) b.item = it.id; } }
  const mv = (m.moves||[]).map(x=>findMoveByName(String(x)) || findMoveByName(String(x).replace(/\d+$/,''))).filter(Boolean).map(x=>x.id).slice(0,4);
  if (liveChanged(rec, 'moves', mv) && mv.length){ const rest = b.moves.filter(x=>x && !mv.includes(x)); b.moves = [0,1,2,3].map(i=>mv.concat(m.stats?[]:rest)[i]||''); }
  mv.forEach(id=>known.push(mvName(id)));
  const nat = m.nature && byNatureId.get(toId(m.nature));
  if (nat && liveChanged(rec, 'nature', nat.id)) b.nature = nat.id;
  if (m.stats && m.maxhp && liveChanged(rec, 'stats', [m.stats, m.maxhp])){
    const s = liveSolveSpread(sp, m.stats, m.maxhp) || liveSolveSpread(base, m.stats, m.maxhp);
    if (s){ b.points = s.points; b.nature = s.nature; } rec.exact = !!s;
  }
  const tt = m.teraType && ALL_TYPES.find(t=>t.toLowerCase()===String(m.teraType).toLowerCase());
  if (tt && liveChanged(rec, 'teraType', tt)) b.teraType = tt;
  if (m.tera && !SETTINGS.showTera){ SETTINGS.showTera = true; renderDeltaBadge(); }
  const x = rec.ctx, st = m.boosts||{};
  const pct = m.fainted ? 1 : Math.max(1, Math.min(100, Math.round((+m.hp||0)*10)/10));
  if (liveChanged(rec, 'hp', pct)) x.hpPct = pct;
  if (liveChanged(rec, 'status', m.status||'')) x.status = STATUS_OPTIONS.some(o=>o.id===m.status) ? m.status : '';
  ['atk','def','spa','spd','spe'].forEach(k=>{ const v = Math.max(-6, Math.min(6, st[k]|0)); if (liveChanged(rec, 'b_'+k, v)) x[k+'Stage'] = v; });
  if (liveChanged(rec, 'tera', !!m.tera)) x.tera = !!m.tera;
  const ty = (m.types||[]).map(t=>ALL_TYPES.find(a=>a.toLowerCase()===String(t).toLowerCase())).filter(Boolean);
  if (liveChanged(rec, 'types', ty)) x.typeOverride = ty.length ? ty : null;
  rec.known = known; rec.fainted = !!m.fainted; rec.active = m.active>=0 ? m.active : -1; rec.side = side;
  if (!touched) rec.sig = liveSig(b);
  return rec;
}
function liveApply(snap){
  if (!snap || !snap.mine || !snap.opp) return;
  const id = String(snap.id), had = LIVE.on && LIVE.g && LIVE.g.id === id;
  const g = LIVE.games[id] || (LIVE.games[id] = { id, recs:new Map(), field:{}, pick:{} });
  if (!LIVE.ctx0) LIVE.ctx0 = Object.assign({}, state.calc.mon);
  LIVE.on = true; LIVE.snap = snap; LIVE.g = g;
  const ids = s=>s.mons.map(liveSpecies).filter(Boolean).map(sp=>normalFormeOf(sp).id);
  const mi = livePriorSlot(ids(snap.mine), -1), oi = livePriorSlot(ids(snap.opp), mi);
  g.priorName = oi >= 0 ? state.teamSlots.mine[oi].name : '';
  [['mine',mi],['opp',oi]].forEach(([side,slot])=>{
    g[side] = g[side] || { name:'', mons:[] }; g[side].name = String(snap[side].name || (side==='mine'?'You':'Opponent'));
    g[side].recs = snap[side].mons.map(m=>liveApplyMon(g, side, m, slot)).filter(Boolean);
    g[side].mons = g[side].recs.map(r=>r.b);
  });
  if (!had){ state.calc.atkIdx = state.calc.defIdx = null; state.calc.focus = { side:'atk', moveId:null }; }
  if (!LIVE.paused){ liveAutoPick(); liveSync(); renderAll(); if (!snap.league) liveSendDamage(); }
  document.body.classList.toggle('live', liveActive());
}
function liveSideKey(side){ return state.calc.atkSide === side ? 'atkIdx' : 'defIdx'; }
/** Follow the field: when who's out changes, select them. Your own pick stays while that Pokémon is still in. */
function liveAutoPick(){
  const c = state.calc, g = LIVE.g;
  ['mine','opp'].forEach(side=>{
    const recs = g[side].recs, k = liveSideKey(side), out = recs.filter(r=>r.active>=0 && !r.fainted).sort((a,b)=>a.active-b.active);
    const sig = out.map(r=>r.b.uid).join(), cur = recs[c[k]], uid = g.pick[side+'uid'];
    let want = recs.findIndex(r=>r.b.uid===uid);
    if (want < 0 || (sig !== g.pick[side] && out.length && !out.includes(recs[want]))) want = out.length ? recs.indexOf(out[0]) : Math.max(0, recs.findIndex(r=>!r.fainted));
    g.pick[side] = sig; c[k] = recs.length ? want : null; if (!cur || recs[c[k]]!==cur) c.focus = { side:'atk', moveId:null };
  });
}
/** Runs before every calculator render: loads the selected Pokémon's live HP/boosts and the field for this orientation. */
function liveSync(){
  const c = state.calc, g = LIVE.g, s = LIVE.snap; if (!liveActive()) return;
  ['mine','opp'].forEach(side=>{ const k = liveSideKey(side), r = g[side].recs[c[k]]; if (r){ g.pick[side+'uid'] = r.b.uid; c.mon[side] = r.ctx; } else c.mon[side] = liveFreshCtx(); });
  if (s.league) return;
  const ps = (s.pseudo||[]).map(toId), scr = (s[c.defSide].conds||[]).map(toId), tw = side=>(s[side].conds||[]).map(toId).includes('tailwind');
  const a = tw(c.atkSide), d = tw(c.defSide), tr = ps.find(p=>LIVE_TERRAIN[p]);
  const want = { weather:LIVE_WEATHER[toId(s.weather)]||'', terrain:tr?LIVE_TERRAIN[tr]:'', trickRoom:ps.includes('trickroom'), gravity:ps.includes('gravity'),
    wonderRoom:ps.includes('wonderroom'), magicRoom:ps.includes('magicroom'), doublesMode:s.gameType!=='singles', tailwindSide:a&&d?'both':a?'atk':d?'def':'',
    reflect:scr.includes('reflect'), lightscreen:scr.includes('lightscreen'), auroraveil:scr.includes('auroraveil') };
  Object.keys(want).forEach(k=>{ if (g.field[k] !== want[k]){ g.field[k] = want[k]; c.field[k] = want[k]; } });
}
/** Screens belong to whoever is being hit, and a spread move only loses power when it really hits more than one target. */
function livePatchCtx(o, atkBuild, defBuild, mv){
  if (!liveActive() || LIVE.snap.league) return o;
  const g = LIVE.g, side = g.mine.mons.includes(defBuild) ? 'mine' : g.opp.mons.includes(defBuild) ? 'opp' : null; if (!side) return o;
  if (side !== state.calc.defSide){ const scr = (LIVE.snap[side].conds||[]).map(toId); ['reflect','lightscreen','auroraveil'].forEach(k=>{ o[k] = scr.includes(k); }); }
  const out = sd=>g[sd].recs.filter(r=>r.active>=0 && !r.fainted), me = out(side), foe = out(otherSide(side));
  if (o.spreadTarget && me.some(r=>r.b===defBuild) && foe.some(r=>r.b===atkBuild)) o.spreadTarget = me.length + (mv.target==='allAdjacent' ? foe.length-1 : 0) > 1;
  return o;
}
/** Damage of each of your active Pokémon's moves into each active foe, for Showdown's own move buttons. */
function liveSendDamage(){
  const g = LIVE.g, on = side=>g[side].recs.filter(r=>r.active>=0 && !r.fainted), out = [];
  if (!LIVE.snap.mine.known) return;
  on('mine').forEach(a=>on('opp').forEach(d=>a.b.moves.filter(Boolean).forEach(id=>{
    const mv = byMoveId.get(id); if (!mv || mv.cat==='Status') return;
    const ctx = Object.assign(computeCtx(a.b, a.ctx, d.b, d.ctx, mv), { helpingHand:false, forceCrit:false, atkMovesLast:false });
    const r = calculateDamage({ atkBuild:a.b, defBuild:d.b, moveId:id, ctx }); if (!r || r.status) return;
    out.push({ slot:a.active, move:id, foe:currentSpecies(d.b).name, foeSlot:d.active, min:r.immune||r.zero?0:r.minPct, max:r.immune||r.zero?0:r.maxPct, ko:r.koChancePct||0, immune:!!r.immune });
  })));
  liveSend({ rotom:'damage', id:g.id, rows:out });
}

/* ---------- live bar ---------- */
function renderLiveBar(){
  const el = document.getElementById('liveBar'); if (!el) return;
  if (!LIVE.on){ el.innerHTML = ''; el.style.display = 'none'; return; }
  el.style.display = '';
  const s = LIVE.snap, g = LIVE.g, c = state.calc, L = s.league;
  if (LIVE.paused){ el.innerHTML = `<div class="lv-foot"><span>Using your saved rosters. ${L?'The league matchup':'The battle'} is paused here.</span><button type="button" class="btn small" data-lv="pause">Back to ${L?'the matchup':'the battle'}</button></div>`; }
  else {
    const team = side=>`<div class="lv-team ${side}"><b>${escapeHtml(g[side].name)}</b><div class="lv-mons">${g[side].recs.map((r,i)=>{ const sp = currentSpecies(r.b), sel = c[liveSideKey(side)]===i;
      return `<button type="button" class="${sel?'sel ':''}${r.active>=0?'out ':''}${r.fainted?'ko':''}" aria-pressed="${sel}" data-lv-side="${side}" data-lv-i="${i}" title="${escapeHtml(displayName(r.b))}${r.fainted?' (fainted)':r.active>=0?' (on the field)':''}">${tbIcon(sp,'',r.b.shiny)}<i style="width:${r.fainted?0:r.ctx.hpPct}%"></i></button>`; }).join('')}</div></div>`;
    const o = g.opp.recs[c[liveSideKey('opp')]], m = g.mine.recs[c[liveSideKey('mine')]], notes = [];
    if (o) notes.push(`<b>${escapeHtml(displayName(o.b))}</b>: ${o.known.length?`revealed ${escapeHtml(o.known.join(', '))}. `:L?'':'nothing revealed yet. '}${o.prior?`${o.known.length||L?'The rest comes':'Set comes'} from your saved roster “${escapeHtml(g.priorName)}”.`:`Spread assumed: ${LIVE_ASSUME[LIVE.assume].toLowerCase()}.`}`);
    if (!L && !s.champions) notes.push('<span class="lv-warn">This isn’t a Champions format, so numbers may be off.</span>');
    else if (!L && m && s.mine.known && !m.exact) notes.push(`<span class="lv-warn">Couldn’t read ${escapeHtml(displayName(m.b))}’s exact spread.</span>`);
    const pickT = (id,cur,lab)=>`<label>${lab} <select data-lv-team="${id}">${LIVE.league.teams.map(t=>`<option value="${escapeHtml(t.id)}" ${t.id===cur?'selected':''}>${escapeHtml(t.name)}</option>`).join('')}</select></label>`;
    el.innerHTML = `<div class="lv-teams">${team('mine')}${team('opp')}</div>
      <div class="lv-foot"><span>${notes.join(' ')}</span>
      ${L?pickT('mine',LIVE.league.mine,'You')+pickT('opp',LIVE.league.opp,'Opponent'):''}
      <label title="Used for opposing Pokémon that aren't in a saved roster">Unknown spreads <select data-lv="assume">${Object.entries(LIVE_ASSUME).map(([k,l])=>`<option value="${k}" ${k===LIVE.assume?'selected':''}>${l}</option>`).join('')}</select></label>
      <button type="button" class="btn ghost small" data-lv="pause">Use saved rosters</button></div>`;
  }
  el.querySelectorAll('[data-lv-side]').forEach(b=>b.onclick = ()=>{ c[liveSideKey(b.dataset.lvSide)] = +b.dataset.lvI; c.focus = { side:'atk', moveId:null }; renderCalcView(); });
  el.querySelectorAll('[data-lv="pause"]').forEach(b=>b.onclick = ()=>livePause(!LIVE.paused));
  const as = el.querySelector('[data-lv="assume"]'); if (as) as.onchange = ()=>{ LIVE.assume = as.value; g.opp.recs.forEach(r=>{ if (!r.prior && liveSig(r.b)===r.sig){ liveAssume(r.b, currentSpecies(r.b)); r.sig = liveSig(r.b); } }); renderCalcView(); if (!L) liveSendDamage(); };
  el.querySelectorAll('[data-lv-team]').forEach(x=>x.onchange = ()=>{ LIVE.league[x.dataset.lvTeam] = x.value; liveLeague(LIVE.league); });
}
function livePause(p){
  LIVE.paused = p; const c = state.calc; c.focus = { side:'atk', moveId:null };
  if (p){ Object.assign(c.mon, { mine:liveFreshCtx(), opp:liveFreshCtx() }); Object.assign(c.field, CALC_FIELD_DEFAULTS); LIVE.g.field = {}; c.atkIdx = c.defIdx = null; }
  document.body.classList.toggle('live', liveActive());
  if (!p) liveApply(LIVE.snap); else renderAll();
}
function liveEnd(){
  if (!LIVE.on) return; LIVE.on = LIVE.paused = false; LIVE.g = LIVE.snap = null; const c = state.calc;
  Object.assign(c.mon, { mine:liveFreshCtx(), opp:liveFreshCtx() }); Object.assign(c.field, CALC_FIELD_DEFAULTS); c.atkIdx = c.defIdx = null;
  document.body.classList.remove('live'); renderAll(); renderLiveBar();
}

/* ---------- Drafteon rosters ---------- */
function leagueClean(d){
  if (!d || !Array.isArray(d.teams)) return null;
  const teams = d.teams.slice(0,40).filter(t=>t && t.id).map(t=>({ id:String(t.id), name:String(t.name||'Team').slice(0,60),
    mons:(Array.isArray(t.mons)?t.mons:[]).slice(0,40).map(m=>({ name:String(m.name||''), variant:String(m.variant||'') })) }));
  if (!teams.length) return null; const has = id=>teams.some(t=>t.id===String(id));
  const mine = has(d.mine) ? String(d.mine) : teams[0].id, other = teams.find(t=>t.id!==mine)||teams[0];
  return { id:String(d.id||'league'), name:String(d.name||'League').slice(0,80), teams, mine, opp:has(d.opp)&&String(d.opp)!==mine ? String(d.opp) : other.id };
}
function leagueIds(t){ const out = []; t.mons.forEach(m=>{ const sp = leagueSpecies(m.name, m.variant); if (sp && !out.includes(sp.id)) out.push(sp.id); }); return out; }
function liveLeague(d){
  const L = leagueClean(d); if (!L) return; LIVE.league = L;
  const side = id=>{ const t = L.teams.find(x=>x.id===id); return { name:t.name, conds:[], mons:leagueIds(t).map(s=>({ key:s, species:spName(s), hp:100, active:-1 })) }; };
  liveApply({ id:`league:${L.id}:${L.mine}:${L.opp}`, league:true, mine:side(L.mine), opp:side(L.opp) });
}
/* ---------- wiring ---------- */
function liveSession(json){
  let data; try{ data = JSON.parse(json); }catch(e){ return; } if (!data || typeof data !== 'object') return;
  closeEditor(); const tera = SETTINGS.showTera && liveActive(); if (data.settings) Object.assign(SETTINGS, data.settings); if (tera) SETTINGS.showTera = true;
  tbLoadRosters(data); TBD = tbNormalize(data.tb); tbFixUids(); clampCalcIndices(); document.documentElement.dataset.rotomSession = '1';
  if (LIVE.on && !LIVE.paused) liveApply(LIVE.snap); else renderAll();
}
function liveInit(){
  document.body.classList.add('embed'); state.calc.fieldPanelOpen = false; activateNavTab('calc');
  window.addEventListener('message', e=>{
    const d = e.data; if (!d || typeof d !== 'object' || typeof d.rotom !== 'string') return;
    if (e.source === window){ if (d.rotom==='session') liveSession(String(d.json||'')); return; }
    if (!EMBED || e.source !== window.parent || !LIVE_HOSTS.test(e.origin)) return;
    LIVE.origin = e.origin;
    try{
      if (d.rotom==='battle') liveApply(d.snap);
      else if (d.rotom==='league') liveLeague(d.league);
      else if (d.rotom==='live-end') liveEnd();
    }catch(err){ console.error('Rotom-Calc live update failed', err); }
  });
  // The hosting page isn't known until it writes to us, so "ready" carries nothing private.
  if (EMBED) window.parent.postMessage({ rotom:'ready', v:1 }, '*');
}

