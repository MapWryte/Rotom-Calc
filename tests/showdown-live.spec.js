const { test, expect } = require('@playwright/test');
const fs = require('fs'), path = require('path');

/* The Showdown version (showdown/) loads the main index.html and hooks into it. These tests serve the
 * repo as if it were GitHub Pages and open the panel from a stand-in Showdown or Drafteon page, so
 * nothing here touches the network. */
const ROOT = path.join(__dirname, '..');
const APP = 'https://mapwryte.github.io/Rotom-Calc/';
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
const { rotomLivePatch } = require('../showdown/hooks.js');

async function serve(page, host, hostHtml, api) {
  await page.context().route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.href.startsWith(APP)) {
      let f = u.pathname.replace('/Rotom-Calc/', ''); if (!f || f.endsWith('/')) f += 'index.html';
      return route.fulfill({ contentType: TYPES[f.split('.').pop()], body: read(f) });
    }
    if (u.origin === host && u.pathname.startsWith('/api/')) { const d = api(u.pathname.slice(4)); return route.fulfill({ status: d === undefined ? 404 : 200, json: { Data: d } }); }
    if (u.origin === host && route.request().resourceType() === 'document') return route.fulfill({ contentType: 'text/html', body: hostHtml });
    return route.abort();
  });
}
/** Runs the real userscript with a stand-in for Tampermonkey's storage. */
async function installUserscript(page, store) {
  await page.addInitScript({ content: `(()=>{ const S=${JSON.stringify(store || {})};
    const GM_getValue=(k,d)=>k in S?S[k]:d, GM_setValue=(k,v)=>{S[k]=v;}, GM_addValueChangeListener=()=>{}, GM_registerMenuCommand=()=>{}, unsafeWindow=window;
    window.addEventListener('load', ()=>setTimeout(()=>{ ${read('showdown-userscripts/rotom-calc-live.user.js')} }, 0), { once:true }); })()` });
}
const mon = (key, species, o) => Object.assign({ key, species, name: species, hp: 100, active: -1, boosts: {}, moves: [], item: '', ability: '' }, o);
const GARCHOMP = { stats: { atk: 182, def: 115, spa: 90, spd: 105, spe: 169 }, maxhp: 185 }; // Jolly 2 HP / 32 Atk / 32 Spe
const snap = o => Object.assign({ id: 'battle-1', champions: true, gameType: 'doubles', weather: '', pseudo: [],
  mine: { name: 'Me', known: true, conds: [], mons: [mon('a', 'Garchomp', Object.assign({ active: 0, item: 'lifeorb', ability: 'roughskin', moves: ['earthquake', 'dragonclaw'] }, GARCHOMP))] },
  opp: { name: 'Foe', conds: [], mons: [mon('0', 'Incineroar', { active: 0 }), mon('1', 'Charizard', { active: 1 }), mon('2', 'Whimsicott')] } }, o);

async function openPanel(page) {
  const host = 'https://play.pokemonshowdown.com';
  await serve(page, host, `<body style="margin:0"><script>window.got=[];addEventListener('message',e=>got.push(e.data));</script><iframe id="f" src="${APP}showdown/" style="width:800px;height:900px"></iframe>`);
  await page.goto(host + '/');
  await expect.poll(() => page.evaluate(() => got.some(m => m.rotom === 'ready'))).toBe(true);
  const frame = page.frames().find(f => f.url().startsWith(APP));
  const send = m => page.evaluate(([m, o]) => document.getElementById('f').contentWindow.postMessage(m, o), [m, new URL(APP).origin]);
  return { frame, send };
}

test.describe('Showdown version — built from the main calculator', () => {
  test('every hook still matches index.html', () => {
    const out = rotomLivePatch(read('index.html'), read('showdown/live.js'), read('showdown/live.css'));
    expect(out).toContain('function liveApply(');
  });

  test('gives the same damage as the main calculator', async ({ page }) => {
    const { frame } = await openPanel(page);
    const sample = () => {
      const out = [], ids = ['garchomp', 'incineroar', 'charizardmegay', 'kingambit', 'whimsicott', 'rotomwash', 'dragonite'];
      const mv = ['earthquake', 'heatwave', 'knockoff', 'moonblast', 'hydropump', 'extremespeed', 'rockslide', 'grassknot'];
      ids.forEach(a => ids.forEach(d => mv.forEach(m => {
        const atk = newBuild(a), def = newBuild(d); atk.points = { hp: 2, atk: 32, def: 0, spa: 32, spd: 0, spe: 0 }; def.points.hp = 32;
        const x = { hpPct: 100, status: '' }, r = calculateDamage({ atkBuild: atk, defBuild: def, moveId: m, ctx: computeCtx(atk, x, def, x, byMoveId.get(m)) });
        out.push(r && [r.min, r.max, r.koChancePct]);
      })));
      return out;
    };
    const live = await frame.evaluate(sample);
    const main = await page.context().newPage(); await main.goto(APP);
    expect(live).toHaveLength(392);
    expect(live).toEqual(await main.evaluate(sample));
  });

  test('never writes to saved data, even opened on its own', async ({ page }) => {
    await serve(page, 'https://play.pokemonshowdown.com', '');
    await page.goto(APP + 'showdown/');
    await expect(page.locator('#view-calc')).toHaveClass(/active/);
    await page.evaluate(() => { localStorage.setItem('rotomDeltaSession.v1', 'untouched'); renderAll(); tbFlush(); });
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => localStorage.getItem('rotomDeltaSession.v1'))).toBe('untouched');
  });
});

test.describe('Showdown version — following a battle', () => {
  test('reads your exact spread, picks who is out, and follows HP, boosts and field', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    await send({ rotom: 'battle', snap: snap() });
    await expect(frame.locator('#liveBar')).toContainText('Foe');
    expect(await frame.evaluate(() => { const b = LIVE.g.mine.mons[0]; return [b.nature, b.points.atk, b.points.spe, b.points.hp, b.item]; })).toEqual(['jolly', 32, 32, 2, 'lifeorb']);
    const s = snap({ weather: 'sunnyday', pseudo: ['Trick Room'] });
    s.opp.conds = ['reflect']; s.mine.conds = ['tailwind']; s.opp.mons[0] = mon('0', 'Incineroar', { fainted: true, hp: 0 });
    Object.assign(s.opp.mons[1], { species: 'Charizard-Mega-Y', hp: 61, status: 'brn', boosts: { spa: 1 }, moves: ['Heat Wave'] });
    await send({ rotom: 'battle', snap: s });
    await expect.poll(() => frame.evaluate(() => { const c = state.calc, r = LIVE.g.opp.recs[c.defIdx]; return [r.b.formeId, r.b.moves[0], c.mon.opp.hpPct, c.mon.opp.status, c.mon.opp.spaStage, c.field.weather, c.field.trickRoom, c.field.reflect, c.field.tailwindSide]; }))
      .toEqual(['charizardmegay', 'heatwave', 61, 'brn', 1, 'sun', true, true, 'atk']);
  });

  test('a manual change survives until the battle contradicts it', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    await send({ rotom: 'battle', snap: snap() });
    await expect(frame.locator('#liveBar')).toContainText('Foe');
    await frame.evaluate(() => { LIVE.g.opp.mons[0].item = 'sitrusberry'; state.calc.field.weather = 'rain'; });
    await send({ rotom: 'battle', snap: snap({ turn: 2, pseudo: ['Gravity'] }) });
    await expect.poll(() => frame.evaluate(() => state.calc.field.gravity)).toBe(true);
    expect(await frame.evaluate(() => [LIVE.g.opp.mons[0].item, state.calc.field.weather])).toEqual(['sitrusberry', 'rain']);
    const s = snap({ turn: 3 }); s.opp.mons[0].item = 'Leftovers'; await send({ rotom: 'battle', snap: s });
    await expect.poll(() => frame.evaluate(() => LIVE.g.opp.mons[0].item)).toBe('leftovers');
  });

  test('screens protect only their own side, and spread damage counts real targets', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    const s = snap(); s.mine.conds = ['reflect']; await send({ rotom: 'battle', snap: s });
    await expect(frame.locator('#liveBar')).toContainText('Foe');
    const ctx = (a, d, m) => frame.evaluate(([a, d, m]) => { const f = x => LIVE.g[x[0]].recs[x[1]]; const o = computeCtx(f(a).b, f(a).ctx, f(d).b, f(d).ctx, byMoveId.get(m)); return [o.reflect, o.spreadTarget]; }, [a, d, m]);
    expect(await ctx(['mine', 0], ['opp', 0], 'rockslide')).toEqual([false, true]);
    expect(await ctx(['opp', 0], ['mine', 0], 'rockslide')).toEqual([true, false]);
  });

  test('sends damage for the move buttons and ignores unknown sites', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    await send({ rotom: 'battle', snap: snap() });
    await expect.poll(() => page.evaluate(() => (got.find(m => m.rotom === 'damage') || { rows: [] }).rows.length)).toBe(4);
    const rows = await page.evaluate(() => got.find(m => m.rotom === 'damage').rows);
    expect(rows.find(r => r.move === 'earthquake' && r.foe === 'Charizard').immune).toBe(true);
    expect(await frame.evaluate(() => ['https://evil.example', 'https://play.pokemonshowdown.com.evil.example', 'http://drafteon.com'].some(o => LIVE_HOSTS.test(o)))).toBe(false);
  });

  test('names from the other site are shown as text, not HTML', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    const s = snap(); s.opp.name = '<img src=x onerror=window.pwned=1>'; s.opp.mons[0].name = '<img src=x onerror=window.pwned=1>';
    await send({ rotom: 'battle', snap: s });
    await expect(frame.locator('#liveBar')).toContainText('<img');
    expect(await frame.evaluate(() => window.pwned)).toBeUndefined();
  });
});

test.describe('Showdown version — building their team', () => {
  const LOG = ['|switch|p1a: Chompy|Garchomp, L50, M|185/185', '|switch|p1b: Ally|Kingambit, L50, F|207/207', '|switch|p2a: Garchomp|Whimsicott, L50, F|100/100', '|switch|p2b: Zard|Charizard, L50, M|100/100', '|turn|1'];
  // Your Garchomp has 169 Speed. Their Whimsicott is nicknamed "Garchomp" on purpose.
  const battle = (log, o) => { const s = snap(Object.assign({ log: LOG.concat(log), turn: 2 }, o)); s.mine.mons[0].ident = 'p1: Chompy';
    s.opp.mons = [mon('0', 'Whimsicott', { active: 0, name: 'Garchomp', ident: 'p2: Garchomp' }), mon('1', 'Charizard', { active: 1, name: 'Zard', ident: 'p2: Zard' })]; return s; };
  const speeds = frame => frame.evaluate(() => LIVE.g.opp.recs.map(r => [liveSpeedText(r).text, liveSpeedText(r).seen]));

  test('never contradicts real Showdown battles', async ({ page }) => {
    // Battles played by Showdown's own engine with random sets and misleading nicknames, and each Pokémon's true Speed.
    const { frame } = await openPanel(page), battles = JSON.parse(read('tests/fixtures/speed-battles.json'));
    const res = await frame.evaluate(battles => { let checked = 0, narrowed = 0; const wrong = [];
      battles.forEach(x => { const truth = m => x.truth.filter(t => m.key.startsWith(t.side + ': ' + t.name + '|') && (liveSpecies({ species: t.species }) || {}).id === m.sp.id);
        const M = liveSolveSpeed(liveReadLog(x.log), m => { const t = truth(m); return m.key.startsWith('p1') && t.length === 1 ? { spe: t[0].spe, sp: m.sp, item: t[0].item, ability: t[0].ability } : null; });
        M.forEach((s, m) => { const t = truth(m); if (!s.n || t.length !== 1 || m.key.startsWith('p1')) return; checked++;
          const r = spdRange(m.sp, s.hyps); if (!s.hyps.some(h => (h.item === 'choicescarf') === (t[0].item === 'choicescarf') && h.ok.some(c => spdStat(m.sp, c) === t[0].spe))) wrong.push([m.key, r, t[0]]);
          if (r && r[1] - r[0] < spdRange(m.sp, [{ ok: SPD_COMBOS }])[1] - spdRange(m.sp, [{ ok: SPD_COMBOS }])[0]) narrowed++; }); });
      return { checked, narrowed, wrong }; }, battles);
    expect(res.wrong).toEqual([]); expect(res.checked).toBeGreaterThan(25); expect(res.narrowed).toBeGreaterThan(10);
  });

  test('turn order narrows Speed, whatever the nickname, and adjusts the build', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    await send({ rotom: 'battle', snap: battle(['|move|p2a: Garchomp|Moonblast|p1a: Chompy', '|move|p1a: Chompy|Dragon Claw|p2b: Zard', '|move|p2b: Zard|Heat Wave|p1a: Chompy', '|turn|2']) });
    await expect(frame.locator('.lv-order')).toContainText('169–184');
    expect(await speeds(frame)).toEqual([['169–184', true], ['108–167', false]]);
    expect(await frame.evaluate(() => { const b = LIVE.g.opp.mons[0]; return [b.speciesId, computeAllStats(b).spe >= 169]; })).toEqual(['whimsicott', true]);
  });

  test('Speed order settles a pair whose ranges overlap, without boosts and field effects', async ({ page }) => {
    const { frame, send } = await openPanel(page), names = () => frame.evaluate(() => liveSpeedOrder([...LIVE.g.mine.recs, ...LIVE.g.opp.recs], LIVE.g.pairs, LIVE.g.spd).map(e => [e.r.b.speciesId, [...e.beats].map(b => b.r.b.speciesId).sort()]));
    const turn = ['|move|p1a: Chompy|Dragon Claw|p2b: Zard', '|move|p2b: Zard|Heat Wave|p1a: Chompy', '|move|p2a: Garchomp|Moonblast|p1a: Chompy', '|turn|2'];
    await send({ rotom: 'battle', snap: battle(turn) });
    await expect.poll(names).toEqual([['garchomp', ['charizard', 'whimsicott']], ['charizard', ['whimsicott']], ['whimsicott', []]]);
    expect(await frame.locator('.lv-order > i').allInnerTexts()).toEqual(['›', '›']);
    // In sun, Whimsicott could have Chlorophyll, so moving first only makes it a best guess.
    await send({ rotom: 'battle', snap: battle(['|-weather|SunnyDay', '|move|p2a: Garchomp|Moonblast|p1a: Chompy', '|move|p1a: Chompy|Dragon Claw|p2b: Zard', '|turn|2']) });
    await expect.poll(names).toEqual([['whimsicott', []], ['garchomp', ['charizard']], ['charizard', []]]);
    expect((await speeds(frame))[0]).toEqual(['122–184', false]);
    // The same order under their Tailwind says nothing about Garchomp being slower.
    await send({ rotom: 'battle', snap: battle(['|-sidestart|p2: Foe|move: Tailwind', '|move|p2b: Zard|Heat Wave|p1a: Chompy', '|move|p1a: Chompy|Dragon Claw|p2b: Zard', '|turn|2']) });
    await expect.poll(async () => (await names())[0][0]).toBe('garchomp');
  });

  test('works out a Choice Scarf, and leaves priority and Quick Claw out of it', async ({ page }) => {
    const { frame, send } = await openPanel(page);
    await send({ rotom: 'battle', snap: battle(['|-activate|p2a: Garchomp|item: Quick Claw', '|move|p2a: Garchomp|Moonblast|p1a: Chompy', '|move|p2b: Zard|Protect|p2b: Zard', '|move|p1a: Chompy|Dragon Claw|p2b: Zard', '|turn|2']) });
    await expect(frame.locator('.lv-build')).toContainText('Whimsicott');
    expect(await speeds(frame)).toEqual([['122–184', false], ['108–167', false]]);
    await send({ rotom: 'battle', snap: battle(['|move|p2b: Zard|Heat Wave|p1a: Chompy', '|move|p1a: Chompy|Dragon Claw|p2b: Zard', '|turn|2']) });
    await expect.poll(async () => (await speeds(frame))[1][0]).toMatch(/Scarf$/);
    await expect(frame.locator('.lv-order button').first()).toContainText('Scarf');
    expect(await frame.evaluate(() => LIVE.g.opp.mons[1].item)).toBe('choicescarf');
  });

  test('asks before closing, saves the team, and does not ask twice', async ({ page }) => {
    const { frame, send } = await openPanel(page), last = k => page.evaluate(k => got.filter(m => m.rotom === k).pop(), k);
    const s = battle(['|turn|2']); s.opp.mons[1].moves = ['Heat Wave']; s.opp.mons[1].item = 'none'; s.opp.mons[1].prevItem = 'Sitrus Berry';
    await send({ rotom: 'battle', snap: s }); await send({ rotom: 'closing' });
    await expect(frame.locator('.lv-ask')).toContainText('before closing'); expect(await last('close')).toBeUndefined();
    await frame.locator('.lv-ask [data-lv=save]').click();
    await expect.poll(() => last('save')).toBeTruthy(); expect((await last('save')).text).toContain('Charizard @ Sitrus Berry');
    await send({ rotom: 'saved' }); await expect.poll(() => last('close')).toBeTruthy();
    await send({ rotom: 'battle', snap: Object.assign(s, { ended: true }) }); await page.waitForTimeout(200);
    await expect(frame.locator('.lv-ask')).toHaveCount(0);
  });
});

test.describe('Userscript', () => {
  const build = (id, o) => Object.assign({ uid: 1, speciesId: id, formeId: id, nickname: '', item: '', ability: '', nature: 'serious', teraType: 'Normal', points: {}, moves: ['', '', '', ''] }, o);
  const session = JSON.stringify({ settings: {}, activeSlotIdx: { mine: 0, opp: 1 }, tb: {}, rosters: [{ name: 'Mine', mons: [build('garchomp')] },
    { name: 'Rival', mons: [build('incineroar', { uid: 2, item: 'sitrusberry', moves: ['fakeout', 'knockoff', '', ''] }), build('charizard', { uid: 3 })] }] });

  test('Showdown (new client): opens a drawer and guesses from the saved roster', async ({ page }) => {
    const host = 'https://play.pokemonshowdown.com';
    await serve(page, host, `<body><div id="room-battle-1"><div class="movemenu"><button data-move="Dragon Claw">Dragon Claw</button></div></div><script>
      const P=(speciesForme,o)=>Object.assign({speciesForme,name:speciesForme,ident:'',hp:100,maxhp:100,boosts:{},volatiles:{},moveTrack:[],status:'',level:50},o);
      const a=P('Garchomp',{ident:'p1: Garchomp',searchid:'p1: Garchomp|Garchomp, L50'}), b=P('Incineroar'), c=P('Charizard');
      const p1={name:'Me',pokemon:[a],active:[a],sideConditions:{}}, p2={name:'Foe',pokemon:[b,c],active:[b],sideConditions:{}};
      window.PS={rooms:{},room:{id:'battle-1',battle:{id:'battle-1',roomid:'battle-1',tier:'[Champions] Test',gameType:'singles',p1,p2,sides:[p1,p2],mySide:p1,farSide:p2,pseudoWeather:[],
        myPokemon:[{ident:'p1: Garchomp',details:'Garchomp, L50',speciesForme:'Garchomp',name:'Garchomp',hp:185,maxhp:185,stats:${JSON.stringify(GARCHOMP.stats)},moves:['dragonclaw'],item:'lifeorb',ability:'roughskin'}]}}};</script>`);
    await installUserscript(page, { session });
    await page.goto(host + '/');
    await expect(page.locator('#rotom-drawer')).toHaveClass(/open/);
    await expect(page.locator('.rotom-dmg')).toHaveText(/^\d+–\d+%$/, { timeout: 15000 });
    const frame = page.frames().find(f => f.url().startsWith(APP));
    await expect(frame.locator('#liveBar')).toContainText('from your saved roster “Rival”');
    expect(await frame.evaluate(() => LIVE.g.opp.mons[0].item)).toBe('sitrusberry');
  });

  test('main Rotom-Calc: offers a kept team, and imports it only on a click', async ({ page }) => {
    const text = 'Incineroar @ Sitrus Berry\nAbility: Intimidate\nStat Points: 32 HP / 0 Atk / 0 Def / 0 SpA / 0 SpD / 0 Spe\nCareful Nature\n- Fake Out\n\nCharizard\nAbility: Blaze\n- Heat Wave';
    const inbox = JSON.stringify([{ key: 'b1', name: '<b>Rival</b>', text, at: 0 }, { key: 'b2', name: 'Someone', text: 'Pikachu\n- Thunderbolt', at: 0 }]);
    await serve(page, 'https://play.pokemonshowdown.com', ''); await installUserscript(page, { inbox });
    await page.addInitScript(s => { if (!localStorage.getItem('rotomDeltaSession.v1')) localStorage.setItem('rotomDeltaSession.v1', s); }, session);
    await page.goto(APP); const bar = page.locator('#rotom-inbox'), rosters = () => page.evaluate(() => state.teamSlots.mine.slice(0, 3).map(s => [s.name, s.mons.length, (s.teams || []).map(t => t.keys.length)]));
    await expect(bar).toContainText('Import <b>Rival</b>’s team from your battle, as a team under Rival?');
    expect(await rosters()).toEqual([['Mine', 1, []], ['Rival', 2, []], ['Roster 3', 0, []]]);
    await bar.getByText('Import', { exact: true }).click();
    await expect(bar).toContainText('Someone’s team from your battle, as a new roster?');
    await bar.getByText('Import', { exact: true }).click(); await expect(bar).toHaveCount(0);
    expect(await rosters()).toEqual([['Mine', 1, []], ['Rival', 2, [2]], ['Someone', 1, []]]);
  });

  test('Drafteon: loads both rosters from the league, trades included', async ({ page }) => {
    const host = 'https://drafteon.com', S = '/leagues/lea_1/seasons/s2';
    const api = p => ({ '/leagues/lea_1': { Name: 'Delta' }, '/leagues/lea_1/seasons': [{ ID: 's1' }, { ID: 's2', CurrentWeek: 2, Draftboard: { ID: 'd1' } }],
      [S + '/teams']: [{ ID: 't1', Name: 'Mine', Manager: { ID: 'u1' } }, { ID: 't2', Name: 'Other', Manager: { ID: 'u2' } }, { ID: 't3', Name: 'Rival', Manager: { ID: 'u3' } }],
      [S + '/trades']: [{ OrderNumber: 4, FromTeamID: 't3', ToTeamID: 't1', PokemonID: 'p4' }, { OrderNumber: 1, ToTeamID: 't1', PokemonID: 'p1' }, { OrderNumber: 2, ToTeamID: 't3', PokemonID: 'p2' }, { OrderNumber: 3, ToTeamID: 't3', PokemonID: 'p4' }, { OrderNumber: 5, FromTeamID: 't1', PokemonID: 'p1' }],
      [S + '/games']: [{ HomeTeamID: 't1', AwayTeamID: 't2', Series: { RoundNumber: 0 }, Stats: {} }, { HomeTeamID: 't3', AwayTeamID: 't1', Series: { RoundNumber: 1 } }],
      '/draftboards/d1/pokemon': [{ ID: 'p1', Name: 'GARCHOMP' }, { ID: 'p2', Name: 'TAUROS', Variant: 'PALDEA_AQUA_BREED' }, { ID: 'p4', Name: 'CHARIZARD', Variant: 'MEGA_X' }], '/whoami': { User: { ID: 'u1' } } })[p];
    await serve(page, host, '<body>', api);
    await installUserscript(page, { session });
    await page.goto(host + '/leagues/lea_1/matchup');
    await page.locator('#rotom-open').click();
    await expect.poll(() => page.frames().length).toBe(2);
    const frame = page.frames().find(f => f.url().startsWith(APP));
    await expect(frame.locator('.lv-team.opp > b')).toHaveText('Rival', { timeout: 15000 });
    expect(await frame.evaluate(() => [LIVE.g.mine.mons.map(b => b.speciesId), LIVE.g.opp.mons.map(b => b.speciesId)])).toEqual([['charizard'], ['taurospaldeaaqua']]);
  });
});
