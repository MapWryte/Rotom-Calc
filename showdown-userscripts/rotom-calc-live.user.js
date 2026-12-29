// ==UserScript==
// @name         Rotom-Calc Live
// @namespace    https://github.com/MapWryte/Rotom-Calc
// @version      1.1
// @description  Rotom-Calc inside Pokémon Showdown battles and Drafteon leagues, filled in live
// @match        https://play.pokemonshowdown.com/*
// @match        https://*.psim.us/*
// @match        https://drafteon.com/*
// @match        https://www.drafteon.com/*
// @match        https://mapwryte.github.io/Rotom-Calc/*
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/MapWryte/Rotom-Calc/main/showdown-userscripts/rotom-calc-live.user.js
// @downloadURL  https://raw.githubusercontent.com/MapWryte/Rotom-Calc/main/showdown-userscripts/rotom-calc-live.user.js
// ==/UserScript==
/* One script, three jobs depending on the page:
 *   Rotom-Calc    remembers your saved rosters and Box (inside Tampermonkey only), and offers to import teams you kept from battles
 *   its Live page hands that copy to the panel, which can't read it by itself inside another site
 *   Showdown      adds a Rotom-Calc tab, sends it the battle, writes damage on the move buttons
 *   Drafteon      adds a Rotom-Calc button and sends it the league's rosters
 * It only reads. It never sends anything to Showdown, Drafteon or any other server. */
(function () {
  'use strict';
  const W = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
  const APP = 'https://mapwryte.github.io', PANEL = APP + '/Rotom-Calc/showdown/', LS = 'rotomDeltaSession.v1';
  const opt = k => GM_getValue('opt.' + k, true);
  const toID = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');

  /* ================= Rotom-Calc's own pages ================= */
  /** Teams kept from battles wait here until you add or discard them. Nothing is imported without a click. */
  function inbox(saved) {
    const list = () => { try { return JSON.parse(GM_getValue('inbox', '[]')); } catch (e) { return []; } };
    const drop = t => { GM_setValue('inbox', JSON.stringify(list().filter(x => x.key !== t.key))); show(); };
    // A roster that already has all of these Pokémon gets a new team. Otherwise the team becomes a roster of its own.
    function place(t) {
      const builds = Array.from(W.parseShowdownText(t.text).builds).slice(0, 12), ids = builds.map(b => b.speciesId);
      const refs = Array.from(W.allRosterRefs()), has = r => { const h = Array.from(W.rosterIds(r.slot)); return ids.length && ids.every(i => h.includes(i)); };
      return { builds, into: refs.find(has), free: refs.find(r => !r.slot.mons.length && !(r.slot.teams || []).length) };
    }
    function add(t) {
      const p = place(t), when = new Date(t.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      if (!p.builds.length) { W.showToast('That team could not be read.'); return; }
      if (p.into) { const team = W.newTeamObj('Battle, ' + when); p.builds.slice(0, 6).forEach(b => team.keys.push(W.boxEnsure(W.setFromBuild(b)).key)); W.rosterTeams(p.into.ref).push(team); }
      else if (p.free) { p.free.slot.name = t.name; p.builds.forEach(b => p.free.slot.mons.push(b)); }
      else { W.showToast('All rosters are in use. Clear one, then add this team.'); return; }
      W.tbRosterChanged(); W.renderAll(); drop(t); W.showToast(p.into ? 'Added as a team under ' + p.into.slot.name + '.' : 'Added as the roster ' + t.name + '.'); setTimeout(saved, 600);
    }
    function show() {
      let el = document.getElementById('rotom-inbox'); const t = list()[0];
      if (!t) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('div'); el.id = 'rotom-inbox'; el.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:9000;display:flex;flex-wrap:wrap;gap:8px;align-items:center;max-width:calc(100vw - 32px);box-sizing:border-box;padding:10px 14px;background:#191f27;border:1px solid #5cc6ee;border-radius:10px;color:#eaf0f4;font:14px system-ui,sans-serif;box-shadow:0 6px 24px #0009'; document.body.appendChild(el); }
      const p = place(t), say = document.createElement('span');
      say.textContent = 'Import ' + t.name + '’s team from your battle' + (p.into ? ', as a team under ' + p.into.slot.name : ', as a new roster') + '?';
      const btn = (name, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small' + (name === 'Import' ? '' : ' ghost'); b.textContent = name; b.onclick = fn; return b; };
      el.replaceChildren(say, btn('Import', () => add(t)), btn('Discard', () => drop(t)));
    }
    show(); GM_addValueChangeListener('inbox', show);
  }
  if (location.origin === APP) {
    if (/^\/Rotom-Calc\/showdown(\/|$)/i.test(location.pathname)) {
      const give = json => { if (json) window.postMessage({ rotom: 'session', json }, location.origin); };
      // The page rebuilds itself while loading, so repeat until it says it has the data.
      const t = setInterval(() => { const json = GM_getValue('session', ''); if (!json || document.documentElement.dataset.rotomSession) clearInterval(t); else give(json); }, 300);
      GM_addValueChangeListener('session', (k, a, json) => give(json));
    } else if (window.top === window) {
      let last = GM_getValue('session', '');
      const save = () => {
        let raw = null; try { raw = localStorage.getItem(LS); } catch (e) { }
        if (raw && raw !== last) { last = raw; GM_setValue('session', raw); }
      };
      save(); setInterval(save, 2000); window.addEventListener('pagehide', save);
      inbox(save);
    }
    return;
  }
  if (window.top !== window) return;

  /* ================= the panel (shared) ================= */
  function makePanel() {
    const f = document.createElement('iframe'); let ready = false, pending = {};
    f.src = PANEL; f.title = 'Rotom-Calc'; f.className = 'rotom-frame'; f.allow = 'clipboard-write';
    const post = m => f.contentWindow && f.contentWindow.postMessage(m, APP);
    const api = { frame: f, onDamage: null, onClose: null, asked: false,
      /** False while the panel asks about saving the team. A second try always closes, so it can never get stuck. */
      mayClose() { if (!ready || api.asked) return true; api.asked = true; post({ rotom: 'closing' }); return false; },
      send(kind, m) { pending[kind] = m; if (ready) post(m); },
      drop() { window.removeEventListener('message', on); f.remove(); } };
    function on(e) {
      if (e.origin !== APP || e.source !== f.contentWindow || !e.data) return;
      // "ready" repeats if the frame reloads, so resend what it should be showing.
      if (e.data.rotom === 'ready') { ready = true; f.classList.add('ok'); Object.values(pending).forEach(post); }
      if (e.data.rotom === 'damage' && api.onDamage) api.onDamage(e.data);
      if (e.data.rotom === 'stay') api.asked = false;
      if (e.data.rotom === 'close') { api.asked = true; if (api.onClose) api.onClose(); }
      if (e.data.rotom === 'save' && typeof e.data.text === 'string') {
        const t = { key: String(e.data.id), name: String(e.data.name || 'Opponent').slice(0, 40), text: e.data.text.slice(0, 20000), at: Date.now() };
        let all = []; try { all = JSON.parse(GM_getValue('inbox', '[]')); } catch (x) { }
        GM_setValue('inbox', JSON.stringify(all.filter(x => x.key !== t.key).concat(t).slice(-20))); post({ rotom: 'saved' });
      }
    }
    window.addEventListener('message', on);
    return api;
  }
  function css(t) { const s = document.createElement('style'); s.textContent = t; document.head.appendChild(s); }
  css(`.rotom-frame{border:0;width:100%;height:100%;display:block;background:#0d1014;color-scheme:dark}
  #rotom-drawer{position:fixed;top:0;right:0;bottom:0;z-index:9990;background:#0d1014;border-left:1px solid #2c3642;box-shadow:-8px 0 30px #0008;display:none;min-width:360px;max-width:96vw}
  #rotom-drawer.open{display:block}
  #rotom-grip{position:absolute;left:-4px;top:0;bottom:0;width:9px;cursor:ew-resize;z-index:2;touch-action:none}
  #rotom-shut{position:absolute;left:-34px;top:12px;width:34px;height:34px;border:1px solid #2c3642;border-right:0;border-radius:8px 0 0 8px;background:#191f27;color:#eaf0f4;font:18px system-ui;cursor:pointer}
  #rotom-open{position:fixed;right:18px;bottom:18px;z-index:9980;padding:10px 16px;border:1px solid #1f4d63;border-radius:999px;background:#191f27;color:#eaf0f4;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 4px 16px #0007}
  #rotom-open:hover{background:#212933}#rotom-open::before{content:"⚡ "}
  body.rotom-dragging iframe{pointer-events:none}`);
  /** A resizable drawer on the right, for sites with no tab system to plug into. */
  function makeDrawer(label, onOpen) {
    const box = document.createElement('div'), btn = document.createElement('button'); let panel = null;
    box.id = 'rotom-drawer'; box.innerHTML = '<div id="rotom-grip"></div><button id="rotom-shut" type="button" title="Close">×</button>';
    box.style.width = GM_getValue('width', 620) + 'px';
    btn.id = 'rotom-open'; btn.type = 'button'; btn.textContent = label;
    document.body.append(box, btn);
    const api = {
      btn, isOpen: () => box.classList.contains('open'), panel: () => panel,
      open() { if (!panel) { panel = makePanel(); panel.onClose = api.close; box.appendChild(panel.frame); } panel.asked = false; box.classList.add('open'); btn.style.display = 'none'; onOpen(panel); },
      close() { box.classList.remove('open'); btn.style.display = ''; },
      show(v) { btn.style.display = v && !api.isOpen() ? '' : 'none'; if (!v) box.classList.remove('open'); }
    };
    btn.onclick = api.open; box.querySelector('#rotom-shut').onclick = () => { if (!panel || panel.mayClose()) api.close(); };
    const grip = box.querySelector('#rotom-grip');
    grip.onpointerdown = e => {
      grip.setPointerCapture(e.pointerId); document.body.classList.add('rotom-dragging');
      grip.onpointermove = m => { box.style.width = Math.max(360, Math.min(innerWidth * .96, innerWidth - m.clientX)) + 'px'; };
      grip.onpointerup = () => { grip.onpointermove = null; document.body.classList.remove('rotom-dragging'); GM_setValue('width', box.offsetWidth); };
    };
    return api;
  }

  if (/drafteon\.com$/.test(location.hostname)) drafteon(); else showdown();

  /* ================= Showdown ================= */
  /** The battle you're looking at, in either Showdown client. */
  function currentRoom() {
    const a = W.app, P = W.PS;
    const rooms = a && a.rooms ? [a.curRoom, a.curSideRoom] : P && P.rooms ? [P.room, P.leftPanel, P.rightPanel] : [];
    return rooms.find(r => r && r.battle && r.battle.p1 && r.battle.sides) || null;
  }
  function readMon(p, i, side, server) {
    const vol = p.volatiles || {}, sv = server || {};
    const real = Object.keys(vol), types = vol.typechange && vol.typechange[1] ? String(vol.typechange[1]).split('/') : null;
    const forme = vol.formechange && vol.formechange[1] ? vol.formechange[1] : p.speciesForme;
    const species = real.includes('transform') ? p.speciesForme : forme;
    let base = ''; try { base = W.Dex.species.get(species).baseSpecies; } catch (e) { }
    const item = server ? (sv.item || 'none') : p.item ? p.item : p.prevItem ? 'none' : '';
    return {
      key: server ? sv.ident + '|' + sv.rotomN : String(i), species, base, name: p.name || '', shiny: !!p.shiny,
      hp: p.maxhp ? 100 * p.hp / p.maxhp : 100, fainted: !!p.fainted, status: p.status || '', boosts: Object.assign({}, p.boosts),
      active: side && side.active ? side.active.indexOf(p) : -1,
      ability: sv.ability || p.ability || p.baseAbility || sv.baseAbility || '', item, prevItem: p.prevItem || '',
      moves: server ? (sv.moves || []).slice() : (p.moveTrack || []).map(m => m[0]).filter(n => n && n[0] !== '*'),
      nature: p.nature || '', teraType: p.terastallized || sv.teraType || p.teraType || '', tera: !!p.terastallized, types,
      ident: p.ident || sv.ident || '', stats: sv.stats ? Object.assign({}, sv.stats) : null, maxhp: server ? sv.maxhp : 0, level: p.level
    };
  }
  // The parts of the battle log that say who moved when, and what could have changed their Speed. No chat.
  const LOG = /^\|(switch|drag|replace|swap|faint|turn|move|cant|detailschange|-(formechange|mega|transform|ability|endability|item|enditem|status|curestatus|cureteam|\w*boost|weather|fieldstart|fieldend|sidestart|sideend|swapsideconditions|start|end|activate|waiting))(\||$)/;
  function readLog(b) { const q = b.stepQueue || []; return q.slice(0, b.currentStep == null ? q.length : b.currentStep).filter(l => LOG.test(l)); }
  function readBattle(b) {
    const my = b.mySide || b.p1, foe = b.farSide && b.farSide !== my ? b.farSide : (my.foe || b.p2);
    const mine = b.myPokemon && b.myPokemon.length ? b.myPokemon : null, seen = {}, used = new Set();
    const own = mine ? mine.map(sv => {
      sv = Object.assign({}, sv); sv.rotomN = seen[sv.ident] = (seen[sv.ident] || 0) + 1; // two teammates can share a nickname
      const p = my.pokemon.find(x => !used.has(x) && x.ident && x.ident === sv.ident && (x.searchid === sv.ident + '|' + sv.details || x.speciesForme === sv.speciesForme || x.name === sv.name));
      if (p) used.add(p);
      // Before a Pokémon first comes out, the battle has no entry for it, so your own request is the source.
      return readMon(p || Object.assign({ volatiles: {}, boosts: {}, moveTrack: [] }, sv), 0, my, sv);
    }) : my.pokemon.map((p, i) => readMon(p, i, my, null));
    if (mine) own.sort((x, y) => x.key < y.key ? -1 : x.key > y.key ? 1 : 0); // Showdown reorders this list on every switch
    const side = (s, mons) => ({ name: s.name || '', conds: Object.keys(s.sideConditions || {}), mons });
    return {
      id: b.roomid || b.id, tier: b.tier || '', champions: !!(b.format && b.format.isChampions) || /champions/i.test((b.tier || '') + (b.roomid || '')),
      gameType: b.gameType || 'singles', turn: b.turn, ended: !!b.ended, log: readLog(b), weather: b.weather || '', pseudo: (b.pseudoWeather || []).map(p => p[0]),
      mine: Object.assign(side(my, own), { known: !!mine }), opp: side(foe, foe.pokemon.map((p, i) => readMon(p, i, foe, null)))
    };
  }

  function showdown() {
    const ID = 'view-rotomcalc';
    let panel = null, drawer = null, lastJson = '', lastId = null, dmg = null;
    const closed = new Set(); // battles where you closed the tab, so it doesn't pop back up
    const classic = () => !!(W.app && W.app.rooms && W.app.addRoom && W.Room);

    function openClassic() {
      const a = W.app; if (a.rooms[ID]) return;
      const Rotom = W.Room.extend({
        type: 'html', title: 'Rotom-Calc', isSideRoom: true, minWidth: 400, bestWidth: 700, maxWidth: 1024,
        initialize() { this.$el.css('overflow', 'hidden'); panel = makePanel(); panel.onDamage = onDamage; panel.onClose = () => a.removeRoom(ID); this.el.appendChild(panel.frame); },
        requestLeave(e) { return !e || !panel || panel.mayClose(); }, // no event means Showdown itself is asking
        destroy() { if (panel) panel.drop(); panel = null; dmg = null; paint(); if (lastId) closed.add(lastId); W.Room.prototype.destroy.apply(this, arguments); }
      });
      a._addRoom(ID, Rotom, true, 'Rotom-Calc');
      lastJson = '';
      const box = document.activeElement; a.focusRoomRight(ID); // shows it beside the battle when there's room
      if (box && box.focus) box.focus();
    }
    function onDamage(d) { dmg = d; paint(); }

    const kos = r => { const a = Math.floor(r.min), z = Math.floor(r.max); return r.immune ? 'immune' : (a === z ? a : a + '–' + z) + '%'; };
    /** Damage under each move button, one line per foe on the field. */
    function paint() {
      const room = currentRoom(), rootEl = room && (room.$el ? room.$el[0] : document.getElementById('room-' + room.id));
      document.querySelectorAll('.rotom-dmg').forEach(x => { if (!dmg || !rootEl || !rootEl.contains(x)) x.remove(); });
      if (!dmg || !rootEl || !opt('buttons') || (room.battle.roomid || room.id) !== dmg.id) return;
      let slot = 0; const ch = room.choice; // in doubles you choose for one Pokémon at a time
      if (ch && Array.isArray(ch.choices)) slot = ch.choices.length;
      rootEl.querySelectorAll('.movemenu button[data-move], .movemenu button[data-tooltip^="move|"]').forEach(btn => {
        const name = btn.getAttribute('data-move') || (btn.getAttribute('data-tooltip') || '').split('|')[1];
        const rows = dmg.rows.filter(r => r.slot === slot && r.move === toID(name));
        let el = btn.querySelector('.rotom-dmg'); const txt = rows.map(r => rows.length > 1 ? kos(r) + ' ' + r.foe : kos(r)).join('\n');
        if (!txt) { if (el) el.remove(); return; }
        if (!el) { el = document.createElement('small'); el.className = 'rotom-dmg'; btn.appendChild(el); }
        if (el.textContent !== txt) el.textContent = txt;
        el.classList.toggle('ko', rows.some(r => r.ko === 100));
      });
    }
    css(`.movemenu button .rotom-dmg{display:block;clear:both;font-size:10px;line-height:12px;font-weight:bold;white-space:pre;overflow:hidden;text-overflow:ellipsis;opacity:.85}.movemenu button .rotom-dmg.ko{color:#c62828}.dark .movemenu button .rotom-dmg.ko{color:#ff8a80}
    .movemenu button:has(.rotom-dmg){height:auto;min-height:40px;padding-bottom:3px}
    a.roomtab[href$="view-rotomcalc"] i.fa::before{content:"\\f0e7"}`);

    function tick() {
      const room = currentRoom();
      if (!classic() && W.PS && !drawer) { drawer = makeDrawer('Rotom-Calc', p => { panel = p; p.onDamage = onDamage; lastJson = ''; tick(); }); drawer.show(false); }
      if (drawer) { if (!room !== drawer.hidden) { drawer.hidden = !room; drawer.show(!!room); } }
      if (!room) return;
      const b = room.battle, id = b.roomid || b.id;
      if (id !== lastId) { lastId = id; lastJson = ''; dmg = null; if (panel) panel.asked = false; }
      if (!b.p1.pokemon.length && !b.p2.pokemon.length && !b.myPokemon) return;
      if (opt('auto') && !panel && !closed.has(id)) { if (classic()) openClassic(); else if (drawer) { closed.add(id); drawer.open(); return; } }
      if (!panel) return;
      let snap; try { snap = readBattle(b); } catch (e) { if (!tick.warned) console.warn('Rotom-Calc: could not read this battle', e); tick.warned = true; return; }
      const json = JSON.stringify(snap); if (json !== lastJson) { lastJson = json; panel.send('live', { rotom: 'battle', snap }); }
      paint();
    }
    setInterval(tick, 350);

    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand('Open Rotom-Calc', () => { if (classic()) { openClassic(); W.app.focusRoom(ID); } else if (drawer) drawer.open(); });
      const flip = (k, name) => GM_registerMenuCommand(name, () => { const v = !opt(k); GM_setValue('opt.' + k, v); alert(name + ': ' + (v ? 'on' : 'off')); document.querySelectorAll('.rotom-dmg').forEach(x => x.remove()); });
      flip('auto', 'Open by itself in battles'); flip('buttons', 'Damage on move buttons');
    }
  }

  /* ================= Drafteon ================= */
  function drafteon() {
    const get = async path => {
      const r = await fetch('/api' + path, { credentials: 'include' });
      if (r.status === 401) throw new Error('Sign in to Drafteon, then try again');
      if (!r.ok) throw new Error('Drafteon answered ' + r.status);
      return (await r.json()).Data;
    };
    const leagueId = () => (/^\/leagues\/(lea_[^/]+)/.exec(location.pathname) || [])[1] || null;
    let loaded = null, busy = false;
    const drawer = makeDrawer('Rotom-Calc', load);
    const say = t => { drawer.btn.textContent = t; };

    async function load(panel) {
      const id = leagueId(); if (!id || busy || loaded === id) return; busy = true;
      try {
        const L = '/leagues/' + id, seasons = await get(L + '/seasons'), S = (seasons || []).at(-1);
        if (!S) throw new Error('This league has no season yet');
        const root = L + '/seasons/' + S.ID;
        const [league, teams, trades, dex, me, games] = await Promise.all([get(L).catch(() => null), get(root + '/teams'), get(root + '/trades'),
          get('/draftboards/' + S.Draftboard.ID + '/pokemon'), get('/whoami').catch(() => null), get(root + '/games').catch(() => [])]);
        const mon = new Map(dex.map(p => [String(p.ID), { name: p.Name, variant: p.Variant || '' }])), have = new Map();
        // Drafteon keeps every pick, trade, pickup and drop as an ordered list of moves between teams.
        (trades || []).slice().sort((a, b) => (a.OrderNumber || 0) - (b.OrderNumber || 0)).forEach(t => {
          if (!t.PokemonID) return; const p = String(t.PokemonID);
          if (t.FromTeamID && have.has(String(t.FromTeamID))) have.get(String(t.FromTeamID)).delete(p);
          if (t.ToTeamID) { const k = String(t.ToTeamID); if (!have.has(k)) have.set(k, new Set()); have.get(k).add(p); }
        });
        const list = (teams || []).filter(t => !t.KickedAt).map(t => ({ id: String(t.ID), name: t.Name || (t.Manager && t.Manager.Username) || 'Team',
          mons: [...(have.get(String(t.ID)) || [])].map(p => mon.get(p)).filter(Boolean) }));
        const uid = me && String((me.User && me.User.ID) || me.ID || ''), own = (teams || []).find(t => !t.KickedAt && t.Manager && String(t.Manager.ID) === uid);
        const mine = own && String(own.ID), sides = g => [g.HomeTeamID || (g.Series && g.Series.TeamAID), g.AwayTeamID || (g.Series && g.Series.TeamBID)].map(String);
        // This week's opponent if there is one, otherwise your next unplayed game.
        const ours = (games || []).filter(g => sides(g).includes(mine)), wk = g => ((g.Series && g.Series.RoundNumber) || 0) + 1;
        const g = ours.find(x => wk(x) === S.CurrentWeek) || ours.filter(x => !x.Stats).sort((a, b) => wk(a) - wk(b))[0];
        const opp = g && sides(g).find(x => x !== mine);
        if (leagueId() !== id) return;
        panel.send('live', { rotom: 'league', league: { id, name: (league && league.Name) || 'League', teams: list, mine, opp } });
        loaded = id; say('Rotom-Calc');
      } catch (e) { drawer.close(); say('Rotom-Calc: ' + e.message); }
      finally { busy = false; }
    }
    // Drafteon changes pages without reloading.
    let was; setInterval(() => { const id = leagueId(); if (id === was) return; was = id; say('Rotom-Calc'); drawer.show(!!id); if (id && drawer.isOpen()) load(drawer.panel()); }, 500);
  }
})();
