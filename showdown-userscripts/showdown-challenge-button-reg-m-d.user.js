// ==UserScript==
// @name         PS Challenge Button (Reg M-D)
// @version      3.3
// @match        https://play.pokemonshowdown.com/*
// @grant        none
// ==/UserScript==
/* global PS, app, Storage */
(function () {
  'use strict';

  // ---- edit these ----
  const FORMAT = '[Champions] VGC 2026 Reg M-D';
  const EXTRA_RULES = ['!Open Team Sheets'];
  const BO_OPTIONS = [1, 3, 5];
  const BO_DEFAULT = 3;
  const PREFER_FORMAT_RE = /regmd/i; // teams whose format id matches are listed first
  const PLAYERS = []; // add your league's Showdown usernames, e.g. ['player1', 'player2']
  // --------------------

  const toID = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function selfId() {
    try { if (window.PS && PS.user && PS.user.name) return toID(PS.user.name); } catch (e) { /* ignore */ }
    try { if (window.app && app.user) return toID(app.user.get('name')); } catch (e) { /* ignore */ }
    return '';
  }

  function getTeams() {
    let list = [];
    try { if (window.PS && PS.teams && PS.teams.list) list = PS.teams.list.map(t => ({ name: t.name, format: t.format || '', packed: t.packedTeam })); } catch (e) { console.warn(e); }
    if (!list.length) {
      try { if (window.Storage && Storage.teams) list = Storage.teams.map(t => ({ name: t.name, format: t.format || '', packed: t.team })); } catch (e) { console.warn(e); }
    }
    list = list.filter(t => t.packed && typeof t.packed === 'string');
    list.sort((a, b) => (PREFER_FORMAT_RE.test(b.format) ? 1 : 0) - (PREFER_FORMAT_RE.test(a.format) ? 1 : 0));
    return list;
  }
  const mons = packed => packed.split(']').map(m => { const f = m.split('|'); return f[1] || f[0]; }).filter(Boolean);

  function buildCommand(user, bo) {
    const rules = [];
    if (bo > 1) rules.push('Best of = ' + bo); // Bo1 = no Best of rule
    rules.push(...EXTRA_RULES);
    return '/challenge ' + user + ', ' + FORMAT + (rules.length ? ' @@@ ' + rules.join(', ') : '');
  }

  function send(cmd) {
    try { if (window.PS && typeof PS.send === 'function') { PS.send('|' + cmd); return true; } } catch (e) { console.warn(e); }
    try { if (window.app && typeof app.send === 'function') { app.send(cmd); return true; } } catch (e) { console.warn(e); }
    return false;
  }

  // ---------- styles ----------
  const style = document.createElement('style');
  style.textContent = `
  #psch-btn{position:fixed;left:12px;bottom:12px;z-index:99999;padding:8px 16px;border:0;border-radius:999px;background:linear-gradient(#d81b60,#9c1450);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px #000a}
  #psch-btn:hover{filter:brightness(1.15)}
  #psch-panel{position:fixed;left:12px;bottom:56px;z-index:99999;width:310px;display:none;padding:16px;border-radius:14px;background:#1d1520;color:#eee;border:1px solid #4a2c4f;box-shadow:0 10px 32px #000c;font:13px system-ui,sans-serif}
  #psch-panel h4{margin:0 0 4px;font-size:15px;display:flex;justify-content:space-between;align-items:center}
  #psch-panel .psch-sub{color:#a994ad;font-size:12px;margin-bottom:6px}
  #psch-panel .psch-x{background:none;border:0;color:#a994ad;font-size:20px;line-height:1;cursor:pointer;padding:0 2px}
  #psch-panel .psch-x:hover{color:#fff}
  #psch-panel label{display:block;margin:12px 0 5px;color:#b9a6bd;font-size:11px;text-transform:uppercase;letter-spacing:.07em}
  #psch-panel input,#psch-panel select{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #5a3a60;background:#2a1f2e;color:#fff;font:inherit}
  #psch-panel input:focus,#psch-panel select:focus{outline:2px solid #e91e63;outline-offset:0;border-color:transparent}
  .psch-seg{display:flex;gap:6px}
  .psch-seg button{flex:1;padding:8px 0;border-radius:8px;border:1px solid #5a3a60;background:#2a1f2e;color:#ddd;cursor:pointer;font:inherit}
  .psch-seg button.on{background:#d81b60;border-color:#d81b60;color:#fff;font-weight:700}
  .psch-primary{width:100%;margin-top:16px;padding:10px;border:0;border-radius:10px;background:#d81b60;color:#fff;font:700 13px system-ui,sans-serif;cursor:pointer}
  .psch-primary:hover{filter:brightness(1.12)}
  .psch-primary:disabled{opacity:.4;cursor:default;filter:none}
  .psch-ghost{width:100%;margin-top:8px;padding:9px;border-radius:10px;border:1px solid #5a3a60;background:none;color:#ddd;font:inherit;cursor:pointer}
  .psch-ghost:hover{background:#2a1f2e}
  .psch-sum{margin-top:10px;border-radius:10px;background:#2a1f2e;padding:4px 12px}
  .psch-sum div{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid #3d2a42}
  .psch-sum div:last-child{border-bottom:0}
  .psch-sum span:first-child{color:#a994ad}
  .psch-sum span:last-child{text-align:right;font-weight:600}
  .psch-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
  .psch-chips span{background:#3d2a42;border-radius:999px;padding:3px 9px;font-size:12px}
  .psch-warn{margin-top:10px;padding:8px 10px;border-radius:8px;background:#4a3410;color:#ffcc80;font-size:12px}
  .psch-q{margin-top:12px;text-align:center;font-weight:600}
  .psch-msg{margin-top:10px;text-align:center;color:#ffb74d;min-height:1em}
  #psch-panel{width:340px}
  .psch-team{position:relative}
  .psch-teamsel{width:100%;box-sizing:border-box;text-align:left;padding:8px 10px;border-radius:8px;border:1px solid #5a3a60;background:#2a1f2e;color:#fff;font:inherit;cursor:pointer}
  .psch-teamsel:hover{border-color:#e91e63}
  .psch-tname{display:flex;justify-content:space-between;gap:8px;font-weight:600}
  .psch-tfmt{color:#a994ad;font-size:11px;font-weight:400}
  .psch-icons{display:flex;flex-wrap:wrap;margin-top:2px;min-height:30px}
  .psch-icons .picon{margin:0 -2px 0 0}
  .psch-fb{background:#3d2a42;border-radius:999px;padding:2px 8px;font-size:11px;margin:2px 3px 2px 0}
  .psch-teamlist{display:none;margin-top:6px;max-height:230px;overflow:auto;border:1px solid #5a3a60;border-radius:8px;background:#241a28}
  .psch-teamlist.open{display:block}
  .psch-ti{padding:7px 10px;border-bottom:1px solid #3d2a42;cursor:pointer}
  .psch-ti:last-child{border-bottom:0}
  .psch-ti:hover,.psch-ti.on{background:#3a2640}
  .psch-link{background:none;border:0;color:#f48fb1;cursor:pointer;font:inherit;padding:0;text-decoration:underline}
  .psch-links{display:flex;justify-content:space-between;margin-top:12px}
  .psch-ser{margin-top:10px;border-radius:10px;background:#2a1f2e;padding:8px 12px}
  .psch-ser h5{margin:0 0 4px;font-size:13px;display:flex;justify-content:space-between;gap:8px}
  .psch-ser h5 small{color:#a994ad;font-weight:400}
  .psch-g{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 0;border-top:1px solid #3d2a42;font-size:12px}
  .psch-g a{color:#f48fb1}
  .psch-w{color:#81c784;font-weight:700}.psch-l{color:#e57373;font-weight:700}
  .psch-mini{padding:3px 9px;border-radius:7px;border:1px solid #5a3a60;background:none;color:#ddd;font:inherit;font-size:11px;cursor:pointer}
  .psch-mini:hover{background:#3a2640}
  .psch-list{max-height:340px;overflow:auto}
  .psch-chk{display:flex!important;align-items:center;gap:8px;text-transform:none!important;letter-spacing:0!important;font-size:12px!important;color:#ddd!important}
  .psch-chk input{width:auto!important}
  .psch-ask{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:#0009}
  .psch-ask>div{width:320px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:16px;border-radius:14px;background:#1d1520;color:#eee;border:1px solid #4a2c4f;box-shadow:0 10px 32px #000c;font:13px system-ui,sans-serif;outline:0}
  .psch-ask h4{margin:0;font-size:15px}
  #psch-btn.new::after{content:' \u25cf';color:#ffeb3b}
  `;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.id = 'psch-btn';
  btn.textContent = '\u2694 Challenge';
  const panel = document.createElement('div');
  panel.id = 'psch-panel';
  panel.style.display = 'none';
  document.body.append(btn, panel);

  // ---------- state ----------
  const state = { user: localStorage.getItem('pschLastOpp') || '', bo: BO_DEFAULT, teamIdx: undefined, teams: [] };
  let view = 'form';

  // ---------- team sprites ----------
  function iconHtml(m) {
    try {
      if (window.Dex && typeof Dex.getPokemonIcon === 'function') {
        const h = String(Dex.getPokemonIcon(m) || '');
        if (h.charAt(0) === '<') return h;                                           // some builds return markup
        if (h) return '<span class="picon" title="' + esc(m) + '" style="' + esc(h) + '"></span>'; // others return a CSS style string
      }
    } catch (e) { /* ignore */ }
    return '<span class="psch-fb">' + esc(m) + '</span>';
  }
  const iconsRow = packed => { try { return '<div class="psch-icons">' + mons(packed).map(iconHtml).join('') + '</div>'; } catch (e) { console.warn('[challenge button] icons', e); return ''; } };
  const teamHead = t => '<div class="psch-tname"><span>' + esc(t.name) + '</span>' + (t.format ? '<span class="psch-tfmt">' + esc(t.format) + '</span>' : '') + '</div>';

  function renderForm() {
    view = 'form';
    state.teams = getTeams();
    const last = localStorage.getItem('pschLastTeam');
    if (state.teamIdx === undefined || state.teamIdx >= state.teams.length) {
      const found = state.teams.findIndex(t => t.name === last);
      state.teamIdx = found >= 0 ? found : (state.teams.length ? 0 : -1);
    }
    const me = selfId();
    const opts = PLAYERS.filter(p => p !== me).map(p => '<option value="' + p + '">').join('');
    panel.innerHTML =
      '<h4>Challenge <button class="psch-x" id="pschX" title="Close">\u00d7</button></h4>' +
      '<div class="psch-sub">' + esc(FORMAT) + '</div>' +
      '<label for="pschU">Opponent</label>' +
      '<input id="pschU" list="pschPlayers" placeholder="pick a player or type a username" autocomplete="off" spellcheck="false" value="' + esc(state.user) + '">' +
      '<datalist id="pschPlayers">' + opts + '</datalist>' +
      '<label>Best of</label><div class="psch-seg" id="pschBo">' +
      BO_OPTIONS.map(n => '<button data-bo="' + n + '" class="' + (n === state.bo ? 'on' : '') + '">' + n + '</button>').join('') + '</div>' +
      '<label>Team</label><div class="psch-team"><button type="button" class="psch-teamsel" id="pschTsel"></button><div class="psch-teamlist" id="pschTlist"></div></div>' +
      '<button class="psch-primary" id="pschReview">Review challenge</button>' +
      '<div class="psch-links"><button class="psch-link" id="pschRep">Replays (' + series.length + ')</button></div>' +
      '<div class="psch-msg" id="pschMsg"></div>';
    const u = panel.querySelector('#pschU');
    const sel = panel.querySelector('#pschTsel'), tl = panel.querySelector('#pschTlist');
    const paintSel = () => {
      const t = state.teams[state.teamIdx];
      sel.innerHTML = (t ? teamHead(t) + iconsRow(t.packed) : '<div class="psch-tname"><span>(no team sent)</span></div>') +
        '<div class="psch-tfmt" style="margin-top:2px">' + (state.teams.length ? 'click to change \u25be' : 'no saved teams found') + '</div>';
    };
    const paintList = () => {
      tl.innerHTML = state.teams.map((t, i) => '<div class="psch-ti' + (i === state.teamIdx ? ' on' : '') + '" data-i="' + i + '">' + teamHead(t) + iconsRow(t.packed) + '</div>').join('') +
        '<div class="psch-ti' + (state.teamIdx < 0 ? ' on' : '') + '" data-i="-1"><div class="psch-tname"><span>(don\'t send a team)</span></div></div>';
    };
    paintSel(); paintList();
    sel.onclick = () => tl.classList.toggle('open');
    tl.onclick = e => {
      const it = e.target.closest('.psch-ti'); if (!it) return;
      state.teamIdx = +it.dataset.i; paintSel(); paintList(); tl.classList.remove('open');
    };
    panel.querySelector('#pschX').onclick = close;
    panel.querySelector('#pschRep').onclick = renderReplays;
    panel.querySelectorAll('#pschBo button').forEach(b => {
      b.onclick = () => {
        state.bo = +b.dataset.bo;
        panel.querySelectorAll('#pschBo button').forEach(x => x.classList.toggle('on', x === b));
      };
    });
    const review = () => {
      state.user = u.value.trim().replace(/^@/, '');
      if (!state.user) { panel.querySelector('#pschMsg').textContent = 'Enter an opponent username.'; u.focus(); return; }
      renderReview();
    };
    panel.querySelector('#pschReview').onclick = review;
    u.onkeydown = e => { if (e.key === 'Enter') review(); };
    setTimeout(() => u.focus(), 0);
  }

  function renderReview() {
    view = 'review';
    const team = state.teams[state.teamIdx];
    const rules = (state.bo > 1 ? ['Best of = ' + state.bo] : []).concat(EXTRA_RULES);
    panel.innerHTML =
      '<h4>Confirm challenge <button class="psch-x" id="pschX" title="Close">\u00d7</button></h4>' +
      '<div class="psch-sum">' +
      '<div><span>Opponent</span><span>' + esc(state.user) + '</span></div>' +
      '<div><span>Format</span><span>' + esc(FORMAT) + '</span></div>' +
      '<div><span>Best of</span><span>' + state.bo + '</span></div>' +
      '<div><span>Rules</span><span>' + esc(rules.join(', ') || 'default') + '</span></div>' +
      '<div><span>Team</span><span>' + (team ? esc(team.name) : 'not sent') + '</span></div></div>' +
      (team ? '<div style="margin-top:8px">' + iconsRow(team.packed) + '</div><div class="psch-chips">' + mons(team.packed).map(m => '<span>' + esc(m) + '</span>').join('') + '</div>'
            : '<div class="psch-warn">No team will be sent, so the server uses whichever team it last had.</div>') +
      '<div class="psch-q">Are you sure this is the team you want?</div>' +
      '<button class="psch-primary" id="pschSend">Send challenge</button>' +
      '<button class="psch-ghost" id="pschBack">Back</button>' +
      '<div class="psch-msg" id="pschMsg"></div>';
    panel.querySelector('#pschX').onclick = close;
    panel.querySelector('#pschBack').onclick = renderForm;
    panel.querySelector('#pschSend').onclick = doSend;
    panel.querySelector('#pschSend').focus();
  }

  function doSend() {
    const team = state.teams[state.teamIdx];
    const cmd = buildCommand(state.user, state.bo);
    localStorage.setItem('pschLastOpp', state.user);
    if (team) { localStorage.setItem('pschLastTeam', team.name); send('/utm ' + team.packed); }
    const msg = panel.querySelector('#pschMsg');
    if (send(cmd)) {
      console.log('[challenge button] sent:', cmd);
      series.unshift({ id: Date.now(), opp: state.user, bo: state.bo, sentAt: Date.now(), team: team ? team.name : '', games: [] });
      persist();
      msg.textContent = 'Challenge sent \u2714  (replays will be collected here)';
      panel.querySelector('#pschSend').disabled = true;
      setTimeout(close, 1400);
    } else {
      navigator.clipboard.writeText(cmd).catch(() => {});
      msg.textContent = 'Could not send. Command copied; paste it in chat.';
    }
  }

  // ---------- replay collector ----------
  // Only games from a challenge sent through this panel, or accepted with "Yes" in the Delta Episode
  // prompt, are tracked: opponent must match a recent series, and you must be one of the players. Replays are saved with /savereplay when a game ends,
  // and the link is read from the server's reply (private Bo3 replays have a password in the link).
  // /publicroom is sent to each tracked game room (and the Bo3 set room) so spectators can watch.
  const LS_SERIES = 'pschSeries', LS_AUTO = 'pschAutoSave', LS_PUB = 'pschPublic', WINDOW_MS = 12 * 3600 * 1000;
  let series = [];
  try { series = JSON.parse(localStorage.getItem(LS_SERIES) || '[]'); } catch (e) { series = []; }
  const roomInfo = {};
  let unseen = 0;
  const autoSave = () => localStorage.getItem(LS_AUTO) !== '0';
  const makePublic = () => localStorage.getItem(LS_PUB) !== '0';

  function persist() {
    series = series.slice(0, 30);
    try { localStorage.setItem(LS_SERIES, JSON.stringify(series)); } catch (e) { /* ignore */ }
    if (panel.style.display !== 'none' && view === 'replays') renderReplays();
  }
  function tally(s) {
    const me = selfId(); let mine = 0, theirs = 0;
    s.games.forEach(g => { if (!g.ended || !g.winner) return; if (toID(g.winner) === me) mine++; else theirs++; });
    return { mine, theirs };
  }
  function seriesDone(s) {
    const t = tally(s);
    return Math.max(t.mine, t.theirs) >= Math.ceil(s.bo / 2) || s.games.length >= s.bo && s.games.every(g => g.ended);
  }
  function findGame(room) {
    for (const s of series) for (const g of s.games) if (g.room === room) return g;
    return null;
  }
  function consider(room) {
    const known = findGame(room); if (known) return known;
    const info = roomInfo[room]; const me = selfId();
    if (!info || !me || !info.p1 || !info.p2) return null;
    const ids = [toID(info.p1), toID(info.p2)];
    if (ids.indexOf(me) < 0) return null;
    const oppName = ids[0] === me ? info.p2 : info.p1;
    const s = series.find(x => toID(x.opp) === toID(oppName) && Date.now() - x.sentAt < WINDOW_MS && !x.closed && !seriesDone(x));
    if (!s) return null;
    const g = { room, n: s.games.length + 1, oppName, winner: '', ended: false, url: '', status: 'playing' };
    s.games.push(g); s.oppName = oppName;
    persist();
    if (makePublic()) setTimeout(() => roomSend(room, '/publicroom'), 800); // spectators allowed + public replay
    return g;
  }
  function onEnd(room, winner) {
    const g = consider(room); if (!g || g.ended) return;
    g.ended = true; g.winner = winner || ''; g.status = 'ended';
    persist();
    if (autoSave()) setTimeout(() => saveReplay(g), 1500);
  }
  function roomSend(room, cmd) {
    try { if (window.PS && PS.rooms && PS.rooms[room] && typeof PS.rooms[room].send === 'function') { PS.rooms[room].send(cmd); return true; } } catch (e) { /* ignore */ }
    try { if (window.app && app.rooms && app.rooms[room] && typeof app.rooms[room].send === 'function') { app.rooms[room].send(cmd); return true; } } catch (e) { /* ignore */ }
    return send('/msgroom ' + room + ',' + cmd);
  }
  function saveReplay(g) {
    if (g.url) return;
    g.status = 'saving'; persist();
    roomSend(g.room, '/savereplay');
    setTimeout(() => { if (!g.url && g.status === 'saving') { g.status = 'nolink'; persist(); } }, 12000);
  }
  function scanUrls(data) {
    const re = /https?:\/\/replay\.pokemonshowdown\.com\/([a-z0-9][a-z0-9-]*)/gi; let m, hit = false;
    while ((m = re.exec(data))) {
      const id = m[1].toLowerCase();
      for (const s of series) for (const g of s.games) {
        if (!g.url && id.indexOf(g.room.replace(/^battle-/, '')) === 0) { g.url = m[0].replace(/^http:/, 'https:'); g.status = 'saved'; hit = true; }
      }
    }
    if (hit) { unseen++; btn.classList.add('new'); persist(); }
  }
  // ---------- accepted challenges ----------
  // Accepting a challenge sends "/accept user". That command is held while a prompt asks if this is
  // a Delta Episode battle, then sent unchanged. "Yes" tracks the games like a challenge you sent.
  const incoming = {}; // opponent id -> { name, format } for challenges waiting on you
  const asking = {};   // opponent id -> closes the open prompt
  function noteChallenge(line) {
    const p = line.split('|'); // |pm| sender| receiver|/challenge format|teamformat|message|...
    if (p[1] !== 'pm' || !/^\/challenge\b/.test(p[4] || '')) return;
    const nameOf = x => String(x).slice(1).replace(/@!$/, ''), format = p[4].slice(10).trim();
    const mine = toID(nameOf(p[2])) === selfId();
    const name = nameOf(mine ? p[3] : p[2]), id = toID(name);
    if (!format && !p[6]) { delete incoming[id]; if (asking[id]) asking[id](); } // withdrawn or answered
    else if (!mine) incoming[id] = { name, format };
  }
  function formatBo(format) {
    const m = /best ?of ?=? ?(\d+)/i.exec(format) || /bo(\d+)\)?(?:@@@|$)/i.exec(format);
    return m ? +m[1] : 1;
  }
  function acceptTarget(msg) {
    const m = /^\/pm ([^,\n]+), *\/accept *$/.exec(msg) || /(?:^|\n)\/accept +([^\n]+)$/.exec(msg);
    return m ? toID(m[1]) : '';
  }
  // returns true if the accept is being held for the prompt
  function holdAccept(msg, go) {
    const id = acceptTarget(msg.trim()); if (!id) return false;
    const c = incoming[id] || { name: id, format: null };
    if (c.format === '') return false; // not a battle
    if (asking[id]) return true;
    askDelta(id, c, go);
    return true;
  }
  function askDelta(id, c, go) {
    const bo = c.format === null ? BO_DEFAULT : formatBo(c.format);
    const el = document.createElement('div');
    el.className = 'psch-ask';
    el.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Is this a Delta Episode battle?" tabindex="-1">' +
      '<h4>Is this a Delta Episode battle?</h4><div class="psch-sum">' +
      '<div><span>Opponent</span><span>' + esc(c.name) + '</span></div>' +
      (c.format === null ? '' : '<div><span>Format</span><span>' + esc(c.format.split('@@@')[0]) + '</span></div>' +
      '<div><span>Best of</span><span>' + bo + '</span></div>') + '</div>' +
      '<button class="psch-primary" data-a="1">Yes, track it and collect replays</button>' +
      '<button class="psch-ghost" data-a="0">No, just accept</button></div>';
    const done = asking[id] = () => { delete asking[id]; el.remove(); };
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      done();
      // an older challenge to this player that never started must not pick up this battle
      series = series.filter(s => toID(s.opp) !== id || s.games.length);
      if (b.dataset.a === '1') series.unshift({ id: Date.now(), opp: c.name, bo, sentAt: Date.now(), team: '', games: [] });
      else series.forEach(s => { if (toID(s.opp) === id) s.closed = true; });
      persist();
      go();
    };
    document.body.append(el);
    el.firstChild.focus();
  }

  function onMsg(data) {
    if (data.indexOf('/challenge') >= 0) data.split('\n').forEach(noteChallenge);
    if (data.indexOf('replay.pokemonshowdown.com') >= 0) scanUrls(data);
    if (data.charAt(0) !== '>') return;
    const lines = data.split('\n');
    const room = lines[0].slice(1);
    if (room.indexOf('battle-') !== 0) return;
    const info = roomInfo[room] || (roomInfo[room] = {});
    let end = null;
    for (let i = 1; i < lines.length; i++) {
      const l = lines[i];
      if (l.indexOf('|player|') === 0) { const p = l.split('|'); if (p[3]) info[p[2]] = p[3]; }
      else if (l.indexOf('|win|') === 0) end = l.slice(5);
      else if (l === '|tie') end = '';
    }
    consider(room);
    // a Bo3/Bo5 game room links to its parent set room; make that public too (once per series)
    const gm = findGame(room);
    if (gm && makePublic()) {
      const mm = /\|uhtml\|bestof\|.*?href="\/(battle-[^"]+)"/.exec(data);
      const ser = series.find(x => x.games.indexOf(gm) >= 0);
      if (mm && ser && !ser.parentRoom) { ser.parentRoom = mm[1]; persist(); setTimeout(() => roomSend(mm[1], '/publicroom'), 800); }
    }
    if (end !== null) onEnd(room, end);
  }
  function hookReceive() {
    let n = 0;
    const iv = setInterval(() => {
      const objs = [window.PS, window.app];
      let ok = false;
      objs.forEach(o => {
        if (!o || typeof o.receive !== 'function') return;
        ok = true;
        if (o.__pschHooked) return;
        const orig = o.receive;
        try {
          o.receive = function (msg) { try { onMsg(String(msg)); } catch (e) { console.warn('[challenge button]', e); } return orig.apply(this, arguments); };
          const origSend = o.send;
          if (typeof origSend === 'function') o.send = function (msg) {
            const args = arguments, go = () => origSend.apply(this, args);
            try { if (holdAccept(String(msg), go)) return; } catch (e) { console.warn('[challenge button]', e); }
            return go();
          };
          o.__pschHooked = true;
        } catch (e) { console.warn('[challenge button] could not hook receive', e); o.__pschHooked = true; }
      });
      if ((ok && ++n > 20) || n > 200) clearInterval(iv);
    }, 500);
  }

  function seriesText(s) {
    const t = tally(s), d = new Date(s.sentAt).toLocaleDateString('en-CA');
    const res = s.games.some(g => g.ended) ? ' (' + t.mine + '-' + t.theirs + ')' : '';
    return 'Reg M-D Bo' + s.bo + ' vs ' + (s.oppName || s.opp) + ' \u2014 ' + d + res + '\n' +
      s.games.map(g => 'Game ' + g.n + (g.ended ? (g.winner ? (toID(g.winner) === selfId() ? ' (W)' : ' (L)') : ' (tie)') : '') + ': ' + (g.url || '(no replay link)')).join('\n');
  }
  const copy = txt => navigator.clipboard.writeText(txt).catch(() => {});

  function renderReplays() {
    view = 'replays'; unseen = 0; btn.classList.remove('new');
    const me = selfId();
    panel.innerHTML =
      '<h4>Replays <button class="psch-x" id="pschX" title="Close">\u00d7</button></h4>' +
      '<div class="psch-sub">Delta Episode games you sent or accepted</div>' +
      '<label class="psch-chk"><input type="checkbox" id="pschAuto"' + (autoSave() ? ' checked' : '') + '> Auto-save replay when a game ends</label>' +
      '<label class="psch-chk"><input type="checkbox" id="pschPub"' + (makePublic() ? ' checked' : '') + '> Make these battles public (spectators + open replay links)</label>' +
      '<div class="psch-list">' + (series.length ? series.map((s, si) => {
        const t = tally(s), d = new Date(s.sentAt).toLocaleDateString('en-CA');
        return '<div class="psch-ser"><h5><span>vs ' + esc(s.oppName || s.opp) + ' \u00b7 Bo' + s.bo + (s.games.some(g => g.ended) ? ' \u00b7 ' + t.mine + '-' + t.theirs : '') + '</span><small>' + d + '</small></h5>' +
          (s.games.length ? s.games.map((g, gi) =>
            '<div class="psch-g"><span>G' + g.n + ' ' + (g.ended ? (g.winner ? (toID(g.winner) === me ? '<span class="psch-w">W</span>' : '<span class="psch-l">L</span>') : 'tie') : 'live') + '</span>' +
            (g.url ? '<a href="' + esc(g.url) + '" target="_blank" rel="noopener">replay</a><button class="psch-mini" data-copy="' + si + ':' + gi + '">Copy</button>'
                   : (g.ended ? '<span>' + (g.status === 'saving' ? 'saving\u2026' : (g.status === 'nolink' ? 'no link yet' : 'not saved')) + '</span><button class="psch-mini" data-save="' + si + ':' + gi + '">Save now</button>' : '<span>in progress</span>')) +
            '</div>').join('') : '<div class="psch-g"><span>waiting for the game to start\u2026</span></div>') +
          '<div class="psch-g"><span></span><button class="psch-mini" data-all="' + si + '">Copy all links</button></div></div>';
      }).join('') : '<div class="psch-sub" style="margin-top:12px">Nothing yet. Send a challenge here, or accept one and answer Yes.</div>') + '</div>' +
      '<button class="psch-ghost" id="pschBack">Back</button>' +
      (series.length ? '<div class="psch-links"><span></span><button class="psch-link" id="pschClr">Clear history</button></div>' : '') +
      '<div class="psch-msg" id="pschMsg"></div>';
    panel.querySelector('#pschX').onclick = close;
    panel.querySelector('#pschBack').onclick = renderForm;
    panel.querySelector('#pschAuto').onchange = e => localStorage.setItem(LS_AUTO, e.target.checked ? '1' : '0');
    panel.querySelector('#pschPub').onchange = e => localStorage.setItem(LS_PUB, e.target.checked ? '1' : '0');
    const clr = panel.querySelector('#pschClr');
    if (clr) clr.onclick = () => { if (confirm('Clear replay history?')) { series = []; persist(); renderReplays(); } };
    panel.querySelector('.psch-list').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const msg = panel.querySelector('#pschMsg');
      if (b.dataset.copy) { const [si, gi] = b.dataset.copy.split(':').map(Number); copy(series[si].games[gi].url); msg.textContent = 'Link copied'; }
      else if (b.dataset.all) { copy(seriesText(series[+b.dataset.all])); msg.textContent = 'Series copied'; }
      else if (b.dataset.save) { const [si, gi] = b.dataset.save.split(':').map(Number); saveReplay(series[si].games[gi]); msg.textContent = 'Saving\u2026'; }
    };
  }

  function open() {
    panel.style.display = 'block'; // show first, so an error below can't leave the button dead
    try { (view === 'replays' ? renderReplays : renderForm)(); } catch (e) {
      console.error('[challenge button]', e);
      panel.innerHTML = '<h4>Challenge <button class="psch-x" id="pschX">\u00d7</button></h4><div class="psch-warn">Something broke: ' + esc(e && e.message || e) + '<br>Open the browser console (F12) and send me the red error.</div>';
      panel.querySelector('#pschX').onclick = close;
    }
  }
  function close() { panel.style.display = 'none'; }
  btn.onclick = () => (panel.style.display === 'none' ? open() : close());
  panel.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  hookReceive();
})();