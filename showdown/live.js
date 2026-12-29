/* ===================== LIVE PANEL =====================
 * What the Showdown version adds to the main Rotom-Calc (../index.html); see hooks.js. It runs
 * inside Pokémon Showdown or Drafteon, in an iframe opened by
 * showdown-userscripts/rotom-calc-live.user.js, and follows a real battle.
 *
 * Messages in:  {rotom:'battle', snap}    raw battle facts, from the hosting site
 *               {rotom:'league', league}  drafted rosters, from Drafteon
 *               {rotom:'live-end'}        the battle was closed
 *               {rotom:'closing'}         you closed the tab: ask about saving, or answer {rotom:'close'}
 *               {rotom:'saved'}           the userscript has kept a team for the main Rotom-Calc
 *               {rotom:'session', json}   your saved rosters + Box, from the userscript's copy inside THIS page
 * Messages out: {rotom:'ready'}, {rotom:'damage', ...} (for the move buttons), {rotom:'save', name, text}, {rotom:'close'}, {rotom:'stay'}
 *
 * Live Pokémon are temporary builds. This page reads your saved rosters but never writes to storage. A fact is only applied when it CHANGES in the battle, so anything you edit by
 * hand stays until the battle itself says otherwise. */
const EMBED = window.parent !== window;
const LIVE_HOSTS = /^https:\/\/(play\.pokemonshowdown\.com|(www\.)?drafteon\.com|[\w-]+\.psim\.us)$/;
const LIVE = { on:false, paused:false, snap:null, games:{}, g:null, origin:null, ctx0:null, assume:'none', league:null, teamOpen:true };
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

/* ---------- reading the battle log: Speed ----------
 * Showdown re-sorts the remaining moves by priority, then Speed, before every action, so whenever two Pokémon
 * use moves of equal priority in one turn, the first was at least as fast at that moment (or as slow, in
 * Trick Room). Abilities that announce themselves when Pokémon enter together go in the same order. Each such
 * pair rules out some Speed point + nature combinations, for each item/ability that could be changing Speed.
 * Anything that breaks the normal order (Quick Claw, After You, Encore, a possible Prankster...) is left out. */
const SPD_ABIL = { swiftswim:s=>s.weather==='rain', chlorophyll:s=>s.weather==='sun', sandrush:s=>s.weather==='sand', slushrush:s=>s.weather==='snow', surgesurfer:s=>s.terrain==='electric', unburden:s=>s.lostItem, quickfeet:s=>!!s.status };
const ENTRY_ABIL = new Set(['intimidate','pressure','moldbreaker','teravolt','turboblaze','drought','drizzle','sandstream','snowwarning','electricsurge','grassysurge','mistysurge','psychicsurge','download','fairyaura','darkaura','aurabreak','frisk']);
const SPD_HALF = new Set(['ironball','machobrace','poweranklet','powerband','powerbelt','powerbracer','powerlens','powerweight']);
const SPD_COMBOS = [];
['','plus','minus'].forEach(nat=>{ for (let p=0;p<=32;p++) SPD_COMBOS.push({ nat, p }); });
function spdStat(sp, c){ return calcStat(sp.bs.spe, 'spe', c.p, c.nat==='plus' ? 'jolly' : c.nat==='minus' ? 'brave' : 'serious'); }
function spdNat(id){ const n = byNatureId.get(id); return !n || n.plus===n.minus ? '' : n.plus==='spe' ? 'plus' : n.minus==='spe' ? 'minus' : ''; }
/** Speed at one moment, the way Showdown works it out: stages, then item/ability/Tailwind, then paralysis. */
function spdEff(raw, s, item, abil){
  const b = s.boost; let v = Math.floor(b >= 0 ? raw*(1+b/2) : raw/(1-b/2)), mult = 1;
  if (s.gas) abil = ''; if (s.noItem || abil==='klutz') item = '';
  if (item==='choicescarf') mult *= 1.5; else if (SPD_HALF.has(item)) mult *= .5;
  if (SPD_ABIL[abil] && SPD_ABIL[abil](s)) mult *= abil==='quickfeet' ? 1.5 : 2;
  if (s.paradox) mult *= 1.5; if (s.slowStart) mult *= .5; if (s.tailwind) mult *= 2; if (s.swamp) mult *= .25;
  v = Math.floor((Math.floor(v*Math.round(mult*4096))+2047)/4096);
  return s.status==='par' && abil!=='quickfeet' ? Math.floor(v*.5) : v;
}
/** Replays the log. Returns every Pokémon seen, and the pairs where one was shown to be at least as fast. */
function liveReadLog(lines){
  const mons = new Map(), on = {}, pairs = [], F = { weather:'', terrain:'', pseudo:new Set(), cond:{ p1:new Set(), p2:new Set() } };
  let acts = [], entered = [], entries = [], levelOk = true;
  const slotOf = id=>String(id).split(':')[0].trim(), nameOf = id=>String(id).slice(String(id).indexOf(':')+1).trim();
  const at = id=>{ const s = on[slotOf(id)]; return s && s.name===nameOf(id) ? s : null; };
  const eff = t=>toId(String(t||'').replace(/^(move|ability|item): ?/,''));
  const mon = (side, name, sp)=>{ const k = `${side}: ${name}|${normalFormeOf(sp).id}`; if (!mons.has(k)) mons.set(k, { key:k, sp:normalFormeOf(sp), item:undefined, ability:undefined, noScarf:false }); return mons.get(k); };
  const reveal = (st, item)=>{ if (st.item===undefined && st.mon.item===undefined) st.mon.item = item; };
  const revealAbil = (st, a)=>{ if (st.ability===undefined && st.mon.ability===undefined && !st.changed && !st.forme.isMega && (st.mon.sp.abilities||[]).some(x=>toId(x)===a)) st.mon.ability = a; };
  const look = st=>{ const o = { st, forme:st.forme, item:st.item, ability:st.ability, boost:st.boost, status:st.status, lostItem:st.lost, paradox:st.paradox, slowStart:st.slowStart, skip:st.skip,
    weather:F.weather, terrain:F.terrain, tr:F.pseudo.has('trickroom'), noItem:F.pseudo.has('magicroom') || st.embargo, gas:Object.values(on).some(x=>x.gas), tailwind:F.cond[st.side].has('tailwind'), swamp:F.cond[st.side].has('grasspledge') }; st.looks.push(o); return o; };
  const allOn = ()=>{ const m = new Map(); Object.values(on).forEach(s=>m.set(s, look(s))); return m; };
  for (const line of lines){
    const a = String(line).split('|'), c = a[1], id = a[2]||'', tag = k=>{ const t = a.find(x=>x.startsWith(`[${k}]`)); return t===undefined ? null : t.slice(k.length+2).trim(); };
    const from = tag('from'), of = tag('of'), st = at(id);
    // "[from] ability: X" names the ability of the Pokémon in [of], or of the one the line is about
    if (from && /^ability: /.test(from) && c!=='-ability'){ const w = of ? at(of) : st; if (w) revealAbil(w, eff(from)); }
    if (from && /^item: /.test(from) && c!=='-enditem' && c!=='-item'){ const w = of ? at(of) : st; if (w && byItemId.has(eff(from))) reveal(w, eff(from)); }
    // abilities that announce themselves on entry
    let who = null, ab = '';
    if (c==='-ability' && !from){ who = st; ab = toId(a[3]); } else if (from && /^ability: /.test(from) && of && /^-(weather|fieldstart|item)$/.test(c)){ who = at(of); ab = eff(from); }
    if (who && entered.some(e=>e.st===who) && ENTRY_ABIL.has(ab) && !entries.includes(who)){
      const me = entered.find(e=>e.st===who); entries.forEach(p=>pairs.push({ a:entered.find(e=>e.st===p).look(), b:me.look() })); entries.push(who);
    }
    switch (c){
      case 'switch': case 'drag': case 'replace': {
        const slot = slotOf(id), side = slot.slice(0,2), name = nameOf(id), det = String(a[3]||''), dn = det.split(',')[0], sp = liveSpecies({ species:dn, base:dn.split('-')[0] }); if (!sp){ delete on[slot]; break; }
        if (!/, L50\b/.test(det)) levelOk = false;
        const old = on[slot], m = mon(side, name, sp);
        if (c==='replace' && old){ old.mon = m; old.name = name; old.forme = sp; old.ability = undefined; old.looks.forEach(l=>{ l.forme = sp; }); break; } // Illusion wore off: what we saw was this one all along
        const pass = old && /baton ?pass/i.test(from||''), n = { mon:m, name, side, forme:sp, item:m.now, ability:undefined, boost:pass?old.boost:0, status:(String(a[4]||'').split(' ')[1]||''), looks:[], moves:new Set() };
        on[slot] = n; if (entries.length || c==='drag'){ entered = []; entries = []; }
        // Their entry order is decided before any of their abilities act, so remember the field as it was.
        const e = { st:n, look:()=>e.kept }; entered.push(e); entered.forEach(x=>{ if (on[Object.keys(on).find(k=>on[k]===x.st)]) x.kept = look(x.st); });
        break;
      }
      case 'swap': { const s = slotOf(id), p = s.slice(0,2), t = p+'abc'[+a[3]]; if (t!==s && on[s]){ const x = on[t]; on[t] = on[s]; if (x) on[s] = x; else delete on[s]; } break; }
      case 'faint': if (st) delete on[slotOf(id)]; break;
      case 'turn': acts = []; Object.values(on).forEach(s=>{ s.skip = false; }); entered = []; entries = []; break;
      case 'move': {
        entered = []; entries = []; const mv = findMoveByName(String(a[3]||'')); if (!st) break;
        if (from!==null){ break; }
        const now = allOn();
        if (mv && mv.id!=='struggle' && !st.changed && !F.pseudo.has('magicroom') && !st.encored){ st.moves.add(mv.id); if (st.moves.size>1 && st.item===undefined) st.mon.noScarf = true; }
        if (mv && mv.id!=='round' && !st.skip) acts.forEach(p=>{ const me = p.now.get(st); if (me && !p.look.skip && !me.skip) pairs.push({ a:p.look, b:me, am:p.mv, bm:mv }); });
        if (mv && mv.id!=='round') acts.push({ look:now.get(st), mv, now });
        break;
      }
      case 'cant': entered = []; entries = []; break;
      case 'detailschange': case '-formechange': if (st){ const sp = liveSpecies({ species:String(a[3]||'').split(',')[0] }); if (sp){ st.forme = sp; if (c==='detailschange' && sp.isMega && !st.changed) st.ability = toId((sp.abilities||[])[0]); } } entered = []; entries = []; break;
      case '-mega': if (st && a[4]){ const it = findItemByName(a[4]); if (it) reveal(st, it.id); } break;
      case '-transform': if (st) st.gone = true, st.looks = [], st.transformed = true; break;
      case '-ability': if (st){ const x = toId(a[3]); if (from){ st.ability = x; st.changed = true; } else revealAbil(st, x); if (x==='neutralizinggas') st.gas = true; } break;
      case '-endability': if (st){ if (a[3] && !st.changed) revealAbil(st, toId(a[3])); st.ability = ''; st.changed = true; } break;
      case '-item': if (st){ const it = findItemByName(String(a[3]||'')); if (from && /^move: /.test(from)){ st.item = st.mon.now = it ? it.id : ''; st.lost = false; st.traded = true; } else if (it) reveal(st, it.id); } break;
      case '-enditem': if (st){ const it = findItemByName(String(a[3]||'')); if (it) reveal(st, it.id); st.item = st.mon.now = ''; st.lost = true; } break;
      case '-status': if (st) st.status = a[3]; break;
      case '-curestatus': if (st) st.status = ''; break;
      case '-cureteam': if (st) Object.values(on).forEach(s=>{ if (s.side===st.side) s.status = ''; }); break;
      case '-boost': case '-unboost': case '-setboost': if (st && a[3]==='spe'){ const n = +a[4]||0; st.boost = Math.max(-6, Math.min(6, c==='-setboost' ? n : st.boost + (c==='-boost'?n:-n))); } break;
      case '-clearboost': if (st) st.boost = 0; break;
      case '-clearallboost': Object.values(on).forEach(s=>{ s.boost = 0; }); break;
      case '-clearpositiveboost': if (st) st.boost = Math.min(0, st.boost); break;
      case '-clearnegativeboost': case '-restoreboost': if (st) st.boost = Math.max(0, st.boost); break;
      case '-invertboost': if (st) st.boost = -st.boost; break;
      case '-copyboost': { const t = at(a[3]); if (st && t) st.boost = t.boost; break; }
      case '-swapboost': { const t = at(a[3]), ks = String(a[4]||''); if (st && t && (!ks || ks[0]==='[' || ks.includes('spe'))) [st.boost, t.boost] = [t.boost, st.boost]; break; }
      case '-weather': F.weather = LIVE_WEATHER[toId(id)]||''; break;
      case '-fieldstart': { const e = eff(id); if (LIVE_TERRAIN[e]) F.terrain = LIVE_TERRAIN[e]; else F.pseudo.add(e); break; }
      case '-fieldend': { const e = eff(id); if (LIVE_TERRAIN[e]) F.terrain = ''; else F.pseudo.delete(e); break; }
      case '-sidestart': case '-sideend': { const s = F.cond[slotOf(id).slice(0,2)]; if (s) s[c==='-sidestart'?'add':'delete'](eff(a[3])); break; }
      case '-swapsideconditions': [F.cond.p1, F.cond.p2] = [F.cond.p2, F.cond.p1]; break;
      case '-start': case '-end': if (st){ const e = eff(a[3]), v = c==='-start';
        if (/^(protosynthesis|quarkdrive)/.test(e)) st.paradox = v && /spe$/.test(e); else if (e==='slowstart') st.slowStart = v; else if (e==='embargo') st.embargo = v;
        else if (e==='encore'){ st.encored = true; if (v) st.skip = true; } else if (e==='neutralizinggas') st.gas = false; } break;
      case '-activate': { const e = eff(a[3]); if (st && /^(quickclaw|custapberry|quickdraw|afteryou|quash)$/.test(e)) st.skip = true;
        if (e==='speedswap') [st, of && at(of)].forEach(x=>{ if (x) x.transformed = true; });
        if (st && /^ability: /.test(a[3]||'')) revealAbil(st, e); if (st && /^item: /.test(a[3]||'') && byItemId.has(e)) reveal(st, e);
        if (e==='skillswap') [st, of ? at(of) : at(a[4]||'')].forEach(x=>{ if (x) x.unsure = true; }); break; }
      case '-waiting': [st, at(a[3])].forEach(x=>{ if (x) x.skip = true; }); break;
    }
    Object.values(on).forEach(s=>{ if (s.transformed || s.unsure) s.skip = true; });
  }
  return { mons, pairs, levelOk };
}
/** What an ability could be: known, or any the species may have. */
function spdAbils(mon, look){ if (look.gas) return ['']; if (look.ability!==undefined) return [look.ability]; if (mon.ability!==undefined) return [mon.ability]; return (mon.sp.abilities||[]).map(toId); }
/** Priority of a move for that Pokémon at that moment, or null when it can't be known. */
function spdPrio(look, mv){
  const mon = look.st.mon, ab = spdAbils(mon, look), item = look.item!==undefined ? look.item : mon.item, one = ab.length===1;
  if (item==='laggingtail' || item==='fullincense' || ab.includes('stall') || mv.id==='pursuit') return null;
  if (mv.id==='grassyglide' && look.terrain==='grassy') return null;
  if (mv.cat==='Status' && ab.includes('myceliummight')) return null;
  if (mv.type==='Flying' && ab.includes('galewings')) return null;
  if (mv.cat==='Status' && ab.includes('prankster')) return one ? mv.prio+1 : null;
  if (mv.flags && mv.flags.heal && ab.includes('triage')) return one ? mv.prio+3 : null;
  return mv.prio;
}
/** Narrows every Pokémon's Speed until nothing changes. `own` gives exact Speed (and item/ability) for your side.
 *  If something ever contradicts the rest, the Pokémon involved are left out and the others are worked out again. */
function liveSolveSpeed(log, own){
  const odd = new Set(); let M;
  for (let i=0; i<=log.mons.size; i++){ const n = odd.size; M = liveSolvePass(log, own, odd); if (odd.size===n) break; }
  odd.forEach(m=>{ M.get(m).hyps.forEach(h=>{ h.ok = []; }); M.get(m).n = 1; });
  return M;
}
function liveSolvePass(log, own, odd){
  const M = new Map();
  log.mons.forEach(m=>{
    const o = own && own(m); if (o){ if (m.item===undefined) m.item = o.item; if (m.ability===undefined && o.ability) m.ability = o.ability; }
    const items = m.item!==undefined ? [m.item] : m.noScarf ? [''] : ['','choicescarf'];
    const abs = m.ability!==undefined ? [m.ability] : [...new Set((m.sp.abilities||[]).map(toId).map(a=>SPD_ABIL[a]?a:''))].sort();
    const all = SPD_COMBOS.filter(c=>!o || !o.spe || spdStat(o.sp, c)===o.spe);
    M.set(m, { mon:m, n:0, fixed:!!(o && o.spe), hyps:items.flatMap(item=>(abs.length?abs:['']).map(ability=>({ item, ability, ok:all.slice() }))) });
  });
  const use = log.pairs.filter(p=>{ if (p.a.skip || p.b.skip || p.a.tr!==p.b.tr || p.a.st.transformed || p.b.st.transformed || odd.has(p.a.st.mon) || odd.has(p.b.st.mon)) return false; if (!p.am) return true; const x = spdPrio(p.a, p.am), y = spdPrio(p.b, p.bm); return x!==null && x===y; })
    .map(p=>p.a.tr ? { fast:p.b, slow:p.a } : { fast:p.a, slow:p.b });
  const spd = (l, h, c)=>spdEff(spdStat(l.forme, c), l, l.item!==undefined ? l.item : h.item, l.ability!==undefined ? l.ability : h.ability);
  const bound = (l, pick)=>{ let v = null; M.get(l.st.mon).hyps.forEach(h=>h.ok.forEach(c=>{ const x = spd(l, h, c); v = v===null ? x : pick(v, x); })); return v; };
  M.use = use; M.spd = spd;
  use.forEach(p=>{ [p.fast, p.slow].forEach(l=>{ M.get(l.st.mon).n++; }); });
  for (let round=0, moved=true; moved && round<12; round++){ moved = false;
    for (const p of use){
      const lo = bound(p.slow, Math.min), hi = bound(p.fast, Math.max); if (lo===null || hi===null) continue;
      if (hi < lo){ [p.fast, p.slow].forEach(l=>{ if (!M.get(l.st.mon).fixed) odd.add(l.st.mon); }); if (odd.size) return M; continue; }
      const cut = (l, keep)=>M.get(l.st.mon).hyps.forEach(h=>{ const k = h.ok.filter(c=>keep(spd(l, h, c))); if (k.length!==h.ok.length){ h.ok = k; moved = true; } });
      cut(p.fast, x=>x>=lo); cut(p.slow, x=>x<=hi);
    }
  }
  return M;
}
const spdRange = (sp, hyps)=>{ const v = hyps.flatMap(h=>h.ok.map(c=>spdStat(sp, c))); return v.length ? [Math.min(...v), Math.max(...v)] : null; };
/** Works out Speeds from the log and attaches them to the live Pokémon. */
function liveSpeed(g, snap){
  const key = JSON.stringify(snap.log||[]); const recs = [...g.mine.recs, ...g.opp.recs], ids = recs.map(r=>r.b.uid+r.ident).join();
  if (g.logKey===key && g.spdIds===ids) return false; g.logKey = key; g.spdIds = ids; recs.forEach(r=>{ r.speed = r.solved = null; }); g.pairs = [];
  if (!Array.isArray(snap.log) || !snap.log.length) return true;
  const log = liveReadLog(snap.log); if (!log.levelOk || recs.some(r=>r.stats && !r.exact)) return true;
  const find = m=>recs.find(r=>r.ident+'|'+r.b.speciesId===m.key);
  const M = liveSolveSpeed(log, m=>{ const r = find(m); return r && r.stats ? { spe:r.stats.spe, sp:currentSpecies(r.b), item:r.b.item, ability:baseAbilityOf(r.b) } : null; });
  M.forEach((s, m)=>{ const r = find(m); if (r){ r.solved = s; if (!r.stats) r.speed = s; } }); g.pairs = M.use; g.spd = M.spd;
  return true;
}
/** If a build's Speed can't be right, change it by as little as possible. Leaves everything that fits alone. */
function liveFitSpeed(r){
  const same = liveSig(r.b)===r.sig; liveFitSpeed1(r); if (same) r.sig = liveSig(r.b);
}
function liveFitSpeed1(r){
  const s = r.speed; r.fit = ''; if (!s || !s.n) return; const b = r.b, live = s.hyps.filter(h=>h.ok.length); if (!live.length) return;
  const scarf = b.item==='choicescarf', ab = baseAbilityOf(b), nat = spdNat(b.nature), cost = c=>(c.nat===nat?0:40)+Math.abs(c.p-(b.points.spe|0));
  const score = h=>((h.item==='choicescarf')===scarf?0:h.item==='choicescarf'?3:1)+(!h.ability||h.ability===ab?0:2);
  const h = live.slice().sort((x,y)=>score(x)-score(y))[0], c = h.ok.slice().sort((x,y)=>cost(x)-cost(y))[0];
  if (h.item==='choicescarf' && !scarf && !b.item){ b.item = 'choicescarf'; r.fit = 'Choice Scarf'; } else if (scarf && h.item!=='choicescarf' && s.mon.item===undefined) b.item = '';
  if (h.ability && h.ability!==ab && b.formeId===b.speciesId) b.ability = h.ability;
  if (!cost(c)) return;
  const sp = currentSpecies(b), phys = sp.bs.atk >= sp.bs.spa; b.points.spe = c.p;
  if (c.nat!==nat) b.nature = c.nat==='plus' ? (phys?'jolly':'timid') : c.nat==='minus' ? (phys?'brave':'quiet') : 'serious';
  const keep = phys ? 'atk' : 'spa'; let over = pointsSpent(b)-SETTINGS.budget;
  while (over-- > 0){ const k = ['hp','def','spd',phys?'spa':'atk',keep].filter(x=>b.points[x]>0).sort((x,y)=>(x===keep)-(y===keep)||b.points[y]-b.points[x])[0]; if (!k) break; b.points[k]--; }
}
/** Fastest to slowest across both teams, "in a vacuum": no boosts, status, Tailwind or weather, only the Speed stat and a
 *  Choice Scarf that is known or proven. Each entry lists who it is at least as fast as, barring a Choice Scarf nobody has seen. That uses the turn order
 *  between two Pokémon directly, because it can settle a pair whose separate ranges still overlap. */
const SPD_CALM = { boost:0, status:'' };
function liveSpeedOrder(recs, pairs, spd){
  const list = recs.map(r=>{
    const sp = currentSpecies(r.b), s = r.solved, live = s ? s.hyps.filter(h=>h.ok.length) : [], plain = live.filter(h=>h.item!=='choicescarf');
    const hyps = live.length ? (plain.length ? plain : live) : [{ item:'', ability:'', ok:SPD_COMBOS.filter(c=>!r.stats || spdStat(sp, c)===r.stats.spe) }];
    const calm = (h,c)=>spdEff(spdStat(sp, c), SPD_CALM, r.stats || r.seen.item ? r.b.item : h.item, ''), vals = hyps.flatMap(h=>h.ok.map(c=>calm(h, c)));
    const e = { r, hyps, calm, lo:Math.min(...vals), hi:Math.max(...vals), beats:new Set() };
    e.guess = r.stats || r.prior ? spdEff(computeAllStats(r.b).spe, SPD_CALM, r.b.item, '') : (()=>{ const l = hyps.filter(h=>!h.ability && h.ok.length), v = (l.length?l:hyps).flatMap(h=>h.ok.map(c=>calm(h, c))); return (Math.min(...v)+Math.max(...v))/2; })(); return e;
  });
  const sure = (a, b)=>{
    if (a.lo >= b.hi) return true; if (a.hi < b.lo || !a.r.solved || !b.r.solved) return false;
    const A = a.r.solved.mon, B = b.r.solved.mon, ps = pairs.filter(p=>(p.fast.st.mon===A && p.slow.st.mon===B) || (p.fast.st.mon===B && p.slow.st.mon===A)); if (!ps.length) return false;
    const rows = (e, m)=>[...new Map(e.hyps.flatMap(h=>h.ok.map(c=>[e.calm(h, c), ...ps.map(p=>spd(p.fast.st.mon===m ? p.fast : p.slow, h, c))])).map(v=>[v.join(), v])).values()];
    const X = rows(a, A), Y = rows(b, B), dir = ps.map(p=>p.fast.st.mon===A);
    return !X.some(x=>Y.some(y=>x[0]<y[0] && dir.every((d,i)=>d ? x[i+1]>=y[i+1] : x[i+1]<=y[i+1])));
  };
  list.forEach(a=>list.forEach(b=>{ if (a!==b && sure(a, b)) a.beats.add(b); }));
  list.forEach(k=>list.forEach(a=>{ if (a.beats.has(k)) k.beats.forEach(b=>{ if (b!==a) a.beats.add(b); }); }));
  const out = [], left = list.slice(); // best guess first, but never ahead of one it is known to lose to
  while (left.length){ const free = left.filter(a=>!left.some(b=>b!==a && b.beats.has(a) && !a.beats.has(b))), n = (free.length?free:left).sort((a,b)=>b.guess-a.guess)[0]; out.push(n); left.splice(left.indexOf(n), 1); }
  return out;
}
function liveSpeedHtml(){
  const g = LIVE.g, c = state.calc, recs = [...g.mine.recs, ...g.opp.recs]; if (recs.length<2) return '';
  const order = liveSpeedOrder(recs, g.pairs||[], g.spd), nm = e=>`${e.r.side==='mine'?'your':'their'} ${currentSpecies(e.r.b).name}`;
  return `<div class="lv-speed"><b>Speed order</b> <span title="Without boosts, status, Tailwind, Trick Room or weather. A Choice Scarf counts once it is known, so an unseen one can still change this.">fastest first · <i>›</i> known · <i class="q">?</i> best guess</span><div class="lv-order">${order.map((e,i)=>{
    const r = e.r, v = liveSpeedText(r), side = r.side, idx = g[side].recs.indexOf(r), open = order.filter(o=>o!==e && !e.beats.has(o) && !o.beats.has(e)), next = order[i+1];
    const tip = `${displayName(r.b)} (${side==='mine'?'yours':'theirs'}). ${v.tip}${open.length?` Not settled against ${open.map(nm).join(', ')}.`:' Settled against everyone.'}`;
    return `<button type="button" class="${side}${r.fainted?' ko':''}${c[liveSideKey(side)]===idx?' sel':''}" data-lv-side="${side}" data-lv-i="${idx}" title="${escapeHtml(tip)}">${tbIcon(currentSpecies(r.b),'',r.b.shiny)}<small class="${v.seen?'':'guess'}">${v.text.replace(' + Scarf','<br>Scarf')}</small></button>${next?`<i class="${e.beats.has(next)?'':'q'}">${e.beats.has(next)?'›':'?'}</i>`:''}`; }).join('')}</div></div>`;
}
/** { text, tip } for one Pokémon's Speed: what the battle has shown, or what's possible at all. */
function liveSpeedText(r){
  const sp = currentSpecies(r.b), all = [{ ok:SPD_COMBOS }], full = spdRange(sp, all), s = r.speed, rg = x=>x[0]===x[1] ? String(x[0]) : x[0]+'–'+x[1];
  if (r.stats) return { text:String(r.stats.spe), seen:true, tip:'Your own Speed' };
  if (!s || !s.n) return { text:rg(full), seen:false, tip:'Everything this Pokémon could have. No turn order has narrowed it yet.' };
  const live = s.hyps.filter(h=>h.ok.length), plain = live.filter(h=>h.item!=='choicescarf'), sc = live.filter(h=>h.item==='choicescarf');
  if (!live.length) return { text:rg(full), seen:false, tip:'The turn order doesn’t fit any normal set, so it isn’t used here.' };
  if (!plain.length){ const known = s.mon.item==='choicescarf'; return { text:rg(spdRange(sp, sc))+' + Scarf', seen:true, tip:known?'From turn order, before Choice Scarf.':'Too fast without a Choice Scarf. The numbers are before the Scarf.' }; }
  const a = plain.filter(h=>!h.ability), must = !a.length && s.mon.ability===undefined && plain[0].ability;
  const now = spdRange(sp, plain), likely = a.length ? spdRange(sp, a) : now, cut = now[0]!==full[0] || now[1]!==full[1];
  return { text:rg(now), seen:cut, tip:(cut?'From turn order, before boosts and field effects.':'Nothing in the turn order has narrowed this yet.')+(must?` Only fits with ${byAbilityId.get(must).name}.`:rg(likely)!==rg(now)?` ${rg(likely)} unless its ability is raising its Speed.`:'')+(sc.length?` With a Choice Scarf it would be ${rg(spdRange(sp, sc))}.`:'') };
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
  rec.seen = { item:!!m.item, ability:!!ab || (sp.abilities||[]).length===1, moves:mv }; rec.ident = m.ident||''; rec.prevItem = toId(m.prevItem||''); rec.stats = m.stats||null;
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
  if (!snap.league && liveSpeed(g, snap)) [...g.mine.recs, ...g.opp.recs].forEach(liveFitSpeed);
  if (snap.ended && liveWorthAsking()) g.ask = 'end';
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
    if (o) notes.push(`<b>${escapeHtml(displayName(o.b))}</b>: ${!o.known.length&&!L?'nothing revealed yet. ':''}${o.prior?`${o.known.length?'The rest comes':'Set comes'} from your saved roster “${escapeHtml(g.priorName)}”.`:`Spread assumed: ${LIVE_ASSUME[LIVE.assume].toLowerCase()}${liveSpeedText(o).seen?', with Speed adjusted to the turn order':''}.`}`);
    if (!L && !s.champions) notes.push('<span class="lv-warn">This isn’t a Champions format, so numbers may be off.</span>');
    else if (!L && m && s.mine.known && !m.exact) notes.push(`<span class="lv-warn">Couldn’t read ${escapeHtml(displayName(m.b))}’s exact spread.</span>`);
    const pickT = (id,cur,lab)=>`<label>${lab} <select data-lv-team="${id}">${LIVE.league.teams.map(t=>`<option value="${escapeHtml(t.id)}" ${t.id===cur?'selected':''}>${escapeHtml(t.name)}</option>`).join('')}</select></label>`;
    el.innerHTML = `${liveAskHtml()}<div class="lv-teams">${team('mine')}${team('opp')}</div>${L?'':liveSpeedHtml()+liveTeamHtml()}
      <div class="lv-foot"><span>${notes.join(' ')}</span>
      ${L?pickT('mine',LIVE.league.mine,'You')+pickT('opp',LIVE.league.opp,'Opponent'):''}
      <label title="Used for opposing Pokémon that aren't in a saved roster">Unknown spreads <select data-lv="assume">${Object.entries(LIVE_ASSUME).map(([k,l])=>`<option value="${k}" ${k===LIVE.assume?'selected':''}>${l}</option>`).join('')}</select></label>
      ${!L&&g.opp.recs.length?`<button type="button" class="btn ghost small" data-lv="save" title="Keep this team so the main Rotom-Calc can import it">${g.saved===liveTeamText()?'Saved ✓':'Save team'}</button>`:''}
      <button type="button" class="btn ghost small" data-lv="pause">Use saved rosters</button></div>`;
  }
  el.querySelectorAll('[data-lv-side]').forEach(b=>b.onclick = ()=>{ c[liveSideKey(b.dataset.lvSide)] = +b.dataset.lvI; c.focus = { side:'atk', moveId:null }; renderCalcView(); });
  el.querySelectorAll('[data-lv="pause"]').forEach(b=>b.onclick = ()=>livePause(!LIVE.paused));
  el.querySelectorAll('[data-lv="save"]').forEach(b=>b.onclick = ()=>liveSaveTeam());
  el.querySelectorAll('[data-lv="skip"]').forEach(b=>b.onclick = ()=>{ const closing = g.ask==='close'; g.ask = ''; g.skipped = liveTeamText(); renderLiveBar(); if (closing) liveSend({ rotom:'close' }); });
  el.querySelectorAll('[data-lv="stay"]').forEach(b=>b.onclick = ()=>{ g.ask = ''; renderLiveBar(); liveSend({ rotom:'stay' }); });
  const td = el.querySelector('.lv-build'); if (td) td.ontoggle = ()=>{ LIVE.teamOpen = td.open; };
  const as = el.querySelector('[data-lv="assume"]'); if (as) as.onchange = ()=>{ LIVE.assume = as.value; g.opp.recs.forEach(r=>{ if (!r.prior && liveSig(r.b)===r.sig){ liveAssume(r.b, currentSpecies(r.b)); r.sig = liveSig(r.b); liveFitSpeed(r); } }); renderCalcView(); if (!L) liveSendDamage(); };
  el.querySelectorAll('[data-lv-team]').forEach(x=>x.onchange = ()=>{ LIVE.league[x.dataset.lvTeam] = x.value; liveLeague(LIVE.league); });
}
/** Their team as the battle has shown it. Plain text is confirmed, dim text is a guess from your saved roster. */
function liveTeamHtml(){
  const rows = LIVE.g.opp.recs.map((r,i)=>{
    const b = r.b, s = r.seen, used = liveFirstItem(r), it = byItemId.get(b.item), ab = byAbilityId.get(b.ability);
    const part = (name, sure)=>name ? `<span class="${sure?'':'guess'}">${escapeHtml(name)}</span>` : '';
    const moves = b.moves.filter(Boolean).map(id=>part(mvName(id), s.moves.includes(id))).join(', '), item = s.item && !b.item ? `<span>${used?escapeHtml(byItemId.get(used).name)+' (gone)':'No item'}</span>` : r.fit && it ? `<span class="guess" title="Worked out from the turn order">${escapeHtml(it.name)}?</span>` : part(it&&it.name, s.item);
    return `<tr class="${r.fainted?'ko':''}"><th scope="row"><button type="button" data-lv-side="opp" data-lv-i="${i}">${escapeHtml(currentSpecies(b).name)}</button></th><td>${item||'<span class="none">item?</span>'}</td><td>${part(ab&&ab.name, s.ability)}</td><td class="mv">${moves||'<span class="none">no moves seen</span>'}</td></tr>`; }).join('');
  return `<details class="lv-build" ${LIVE.teamOpen?'open':''}><summary>${escapeHtml(LIVE.g.opp.name)}’s team so far <span>dim = not confirmed</span></summary><table><thead><tr><th>Pokémon</th><th>Item</th><th>Ability</th><th>Moves</th></tr></thead><tbody>${rows}</tbody></table></details>`;
}
/* ---------- keeping a team for the main Rotom-Calc ---------- */
/** The item it came with, even if it has since been eaten, knocked off or swapped. */
function liveFirstItem(r){ const id = (r.speed && r.speed.mon.item) || r.prevItem || ''; return byItemId.has(id) ? id : ''; }
/** Written as an ordinary export, so the main version's own importer checks everything in it. */
function liveTeamText(){
  return LIVE.g.opp.recs.map(r=>{ const s = setFromBuild(r.b); s.nick = ''; if (!s.item) s.item = liveFirstItem(r); return buildToShowdownText(buildFromSet(s), { evs:false }); }).join('\n\n');
}
/** Only your own battles, only once something was learned, and not again for a team you already saved or skipped. */
function liveWorthAsking(){
  const g = LIVE.g, s = LIVE.snap; if (!LIVE.on || !g || !s || s.league || !s.mine.known || !g.opp.recs.some(r=>r.known.length || (r.speed && r.speed.n))) return false;
  const t = liveTeamText(); return g.saved!==t && g.skipped!==t;
}
function liveSaveTeam(){
  const g = LIVE.g, text = liveTeamText(); liveSend({ rotom:'save', id:g.id, name:g.opp.name.slice(0,40), text }); g.saving = text;
}
function liveSaved(){
  const g = LIVE.g; if (!g || !g.saving) return; const closing = g.ask==='close'; g.saved = g.saving; g.ask = ''; renderLiveBar();
  showToast('Saved. The main Rotom-Calc will offer to import it.'); if (closing) liveSend({ rotom:'close' });
}
function liveClosing(){ if (liveWorthAsking() && !LIVE.paused){ LIVE.g.ask = 'close'; renderLiveBar(); window.scrollTo(0,0); } else liveSend({ rotom:'close' }); }
function liveAskHtml(){
  const g = LIVE.g; if (!g.ask) return ''; const close = g.ask==='close';
  return `<div class="lv-ask" role="alertdialog" aria-label="Save team"><span>Save ${escapeHtml(g.opp.name)}’s team for the main Rotom-Calc${close?' before closing':''}?</span><button type="button" class="btn small" data-lv="save">${close?'Save and close':'Save'}</button><button type="button" class="btn ghost small" data-lv="skip">${close?'Close without saving':'No thanks'}</button>${close?'<button type="button" class="btn ghost small" data-lv="stay">Keep open</button>':''}</div>`;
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
      else if (d.rotom==='closing') liveClosing();
      else if (d.rotom==='saved') liveSaved();
    }catch(err){ console.error('Rotom-Calc live update failed', err); }
  });
  // The hosting page isn't known until it writes to us, so "ready" carries nothing private.
  if (EMBED) window.parent.postMessage({ rotom:'ready', v:1 }, '*');
}

