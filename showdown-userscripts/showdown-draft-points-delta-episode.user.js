// ==UserScript==
// @name         PS Draft Points (Delta Episode)
// @version      5
// @match        https://play.pokemonshowdown.com/*
// @grant        none
// ==/UserScript==
(function () {
  'use strict';

  // from THE_DELTA_EPISODE_-_DRAFTBOARD.csv, ALLOWED rows only: Name:points|Name:points
  const RAW = 'Abomasnow:10|Absol:16|Aegislash:13|Aerodactyl:17|Aggron:11|Alakazam:15|Alcremie:6|Altaria:6|Ampharos:6|Annihilape:17|Appletun:5|Araquanid:12|Arbok:2|Arboliva:4|Arcanine:12|Arcanine-Hisui:15|Archaludon:20|Ariados:4|Armarouge:13|Aromatisse:4|Audino:4|Aurorus:4|Avalugg:2|Avalugg-Hisui:2|Azumarill:12|Banette:9|Barbaracle:8|Basculegion:20|Basculegion-F:20|Bastiodon:1|Baxcalibur:17|Beartic:4|Beedrill:4|Bellibolt:12|Blastoise:16|Blaziken:15|Camerupt:14|Castform:1|Ceruledge:14|Chandelure:14|Charizard:23|Chesnaught:8|Chimecho:3|Cinderace:12|Clawitzer:5|Clefable:16|Cobalion:16|Cofagrigus:7|Conkeldurr:14|Corviknight:16|Crabominable:11|Cryogonal:5|Decidueye:4|Decidueye-Hisui:5|Dedenne:1|Delphox:20|Diggersby:8|Ditto:8|Dondozo:16|Dragalge:12|Dragapult:16|Dragonite:18|Drampa:8|Eelektross:11|Emboar:4|Emolga:3|Empoleon:10|Espathra:13|Espeon:4|Excadrill:18|Falinks:4|Farfetchd:1|Farigiraf:19|Feraligatr:9|Flamigo:7|Flapple:4|Flareon:2|Floette-Eternal:20|Florges:4|Flygon:3|Forretress:1|Froslass:21|Furfrou:1|Gallade:14|Garbodor:3|Garchomp:24|Gardevoir:18|Garganacl:9|Gengar:22|Gholdengo:18|Glaceon:3|Glalie:10|Glimmora:18|Gliscor:7|Gogoat:2|Golisopod:18|Golurk:8|Goodra:7|Goodra-Hisui:12|Gourgeist:4|Grafaiai:9|Grapploct:8|Greninja:15|Grimmsnarl:17|Grumpig:2|Gyarados:16|Hatterene:13|Hawlucha:10|Heatran:23|Heliolisk:8|Heracross:10|Hippowdon:8|Houndoom:8|Houndstone:8|Hydrapple:11|Hydreigon:16|Incineroar:19|Indeedee:22|Indeedee-F:22|Infernape:11|Inteleon:7|Jolteon:7|Kangaskhan:15|Kingambit:19|Kleavor:5|Klefki:11|Kommo-o:16|Krookodile:10|Latias:24|Latios:25|Leafeon:3|Liepard:9|Lopunny:12|Lucario:18|Luxray:3|Lycanroc:4|Lycanroc-Dusk:5|Lycanroc-Midnight:2|Mabosstiff:4|Machamp:2|Malamar:5|Mamoswine:12|Manectric:10|Maushold:16|Mawile:17|Medicham:10|Meganium:10|Meowscarada:14|Meowstic:18|Meowstic-F:18|Metagross:20|Milotic:15|Mimikyu:14|Morpeko:4|Mr Mime:6|Mr Rime:4|Mudsdale:7|Musharna:3|Ninetales:10|Ninetales-Alola:16|Noivern:9|Oranguru:9|Orthworm:5|Overqwil:11|Palafin:15|Pangoro:3|Passimian:3|Pawmot:8|Pelipper:18|Perrserker:5|Persian:4|Persian-Alola:5|Pidgeot:4|Pikachu:3|Pincurchin:4|Pinsir:7|Politoed:16|Polteageist:4|Porygon Z:8|Primarina:17|Pyroar:10|Quaquaval:8|Qwilfish:4|Raichu:19|Raichu-Alola:7|Rampardos:3|Regice:10|Regidrago:20|Regieleki:23|Regigigas:16|Regirock:10|Registeel:10|Reuniclus:10|Rhyperior:8|Rillaboom:20|Roserade:4|Rotom:4|Rotom-Fan:3|Rotom-Frost:6|Rotom-Heat:14|Rotom-Mow:9|Rotom-Wash:15|Runerigus:6|Sableye:15|Salamence:20|Salazzle:10|Samurott:5|Samurott-Hisui:9|Sandaconda:3|Sceptile:10|Scizor:17|Scolipede:8|Scovillain:10|Scrafty:16|Serperior:8|Seviper:3|Sharpedo:6|Simipour:4|Simisage:4|Simisear:4|Sinistcha:19|Sirfetchd:4|Skarmory:12|Skeledirge:7|Slowbro:9|Slowbro-Galar:8|Slowking:9|Slowking-Galar:12|Slurpuff:4|Sneasler:19|Snorlax:10|Spiritomb:2|Squawkabilly:6|Staraptor:18|Starmie:10|Steelix:10|Stunfisk:1|Stunfisk-Galar:1|Swalot:2|Swampert:19|Sylveon:17|Talonflame:16|Tatsugiri:21|Tauros:6|Tauros-Paldea-Aqua:12|Tauros-Paldea-Blaze:10|Tauros-Paldea-Combat:6|Terrakion:18|Thievul:3|Tinkaton:12|Torkoal:17|Torterra:4|Toucannon:2|Toxapex:5|Toxicroak:4|Toxtricity:7|Trevenant:4|Tsareena:12|Typhlosion:8|Typhlosion-Hisui:16|Tyranitar:19|Tyrantrum:4|Umbreon:9|Vanilluxe:8|Vaporeon:6|Venusaur:16|Victreebel:3|Vileplume:6|Virizion:14|Vivillon:16|Volcarona:16|Watchog:1|Weavile:10|Whimsicott:19|Wigglytuff:4|Wyrdeer:5|Zangoose:9|Zoroark:7|Zoroark-Hisui:11';

  const toID = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const POOL = RAW.split('|').map(s => { const i = s.lastIndexOf(':'); return { name: s.slice(0, i), pts: +s.slice(i + 1) }; });
  const PTS = Object.fromEntries(POOL.map(m => [toID(m.name), m.pts]));
  const key = name => toID(name).replace(/mega[xyz]?$/, ''); // Mega holders use the base value
  const ptsOf = a => PTS[key(a.getAttribute('data-entry').slice(8))];

  function setText(el, txt) { if (el.textContent !== txt) el.textContent = txt; }

  function decorate() {
    // 1) row badge: replace the tier text with the draft cost
    document.querySelectorAll('li.result > a[data-entry^="pokemon|"]').forEach(a => {
      const col = a.querySelector('.numcol');
      if (!col) return;
      const p = ptsOf(a);
      setText(col, p == null ? '\u2014' : String(p));
      col.style.fontWeight = 'bold';
      col.style.color = p == null ? '#888' : '#ffb74d';
      a.style.opacity = p == null ? '0.4' : '';
    });

    // 2) section headers: replace the tier name with the points range of the rows under it
    document.querySelectorAll('li.result > h3').forEach(h => {
      const pts = [];
      let sawMon = false;
      for (let li = h.parentElement.nextElementSibling; li && !li.querySelector(':scope > h3'); li = li.nextElementSibling) {
        const a = li.querySelector(':scope > a[data-entry^="pokemon|"]');
        if (a) { sawMon = true; const p = ptsOf(a); if (p != null) pts.push(p); }
      }
      if (!sawMon) return; // item / ability / move pickers have no Pokemon rows: leave their headers alone
      const lo = Math.min(...pts), hi = Math.max(...pts);
      setText(h, pts.length ? 'Draft pool \u00b7 ' + (lo === hi ? lo : lo + '\u2013' + hi) + ' pts' : 'Not in draft pool');
    });

    // 3) column header: "Tier" -> "Pts"
    document.querySelectorAll('button.numsortcol').forEach(b => { if (b.textContent.trim() === 'Tier') b.textContent = 'Pts'; });
  }


  // ---------- points filter panel ----------
  // Expression: space/comma separated conditions, all must match. Examples:
  //   >=20     <10     =15     20     12-18     >=12 <20
  function parseExpr(expr) {
    const conds = [];
    for (let tok of expr.replace(/pts?/gi, '').replace(/(>=|<=|==|=|>|<)\s+/g, '$1').replace(/\u2265/g, '>=').replace(/\u2264/g, '<=').split(/[\s,]+/)) {
      if (!tok) continue;
      let m;
      if ((m = /^(>=|<=|==|=|>|<)?(\d+)$/.exec(tok))) conds.push({ op: m[1] || '=', a: +m[2] });
      else if ((m = /^(\d+)-(\d+)$/.exec(tok))) conds.push({ op: 'range', a: +m[1], b: +m[2] });
      else return null;
    }
    return conds;
  }
  const test = (c, p) => c.op === '>=' ? p >= c.a : c.op === '<=' ? p <= c.a : c.op === '>' ? p > c.a :
    c.op === '<' ? p < c.a : c.op === 'range' ? p >= c.a && p <= c.b : p === c.a;

  const style = document.createElement('style');
  style.textContent = `
  #psp-btn{position:fixed;left:140px;bottom:12px;z-index:99999;padding:8px 16px;border:0;border-radius:999px;background:linear-gradient(#ef6c00,#bf360c);color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;box-shadow:0 2px 10px #000a}
  #psp-btn:hover{filter:brightness(1.15)}
  #psp-panel{position:fixed;left:140px;bottom:56px;z-index:99999;width:330px;max-height:62vh;display:none;flex-direction:column;padding:14px;border-radius:14px;background:#1d1520;color:#eee;border:1px solid #4a2c4f;box-shadow:0 10px 32px #000c;font:13px system-ui,sans-serif}
  #psp-panel input{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #5a3a60;background:#2a1f2e;color:#fff;font:inherit}
  #psp-panel input:focus{outline:2px solid #ef6c00;border-color:transparent}
  #psp-hint{color:#a994ad;font-size:11px;margin:6px 0 8px}
  #psp-list{overflow-y:auto}
  .psp-row{display:flex;gap:8px;padding:5px 0;border-top:1px solid #3d2a42}
  .psp-pts{flex:none;width:30px;text-align:right;font-weight:700;color:#ffb74d}
  .psp-names{display:flex;flex-wrap:wrap;gap:4px}
  .psp-names span{background:#3d2a42;border-radius:999px;padding:2px 9px;cursor:pointer}
  .psp-names span:hover{background:#ef6c00;color:#fff}
  `;
  document.head.appendChild(style);

  const btn = document.createElement('button');
  btn.id = 'psp-btn';
  btn.textContent = '\u2605 Points';
  const panel = document.createElement('div');
  panel.id = 'psp-panel';
  panel.style.display = 'none';
  panel.innerHTML =
    '<input id="psp-in" placeholder="e.g. >=20   <10   =15   12-18   >=12 <20" autocomplete="off" spellcheck="false">' +
    '<div id="psp-hint"></div><div id="psp-list"></div>';
  document.body.append(btn, panel);
  const inp = panel.querySelector('#psp-in'), hint = panel.querySelector('#psp-hint'), list = panel.querySelector('#psp-list');

  function render() {
    const conds = parseExpr(inp.value);
    localStorage.setItem('pspExpr', inp.value);
    if (conds === null) { hint.textContent = 'Could not read that. Try >=20, <10, =15 or 12-18.'; list.innerHTML = ''; return; }
    const hits = POOL.filter(m => conds.every(c => test(c, m.pts)));
    hint.textContent = hits.length + ' of ' + POOL.length + ' pool mons \u00b7 click a name to put it in the search box';
    const byPts = new Map();
    hits.sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name)).forEach(m => {
      if (!byPts.has(m.pts)) byPts.set(m.pts, []);
      byPts.get(m.pts).push(m.name);
    });
    list.innerHTML = [...byPts].map(([p, names]) =>
      '<div class="psp-row"><div class="psp-pts">' + p + '</div><div class="psp-names">' +
      names.map(n => '<span data-n="' + n.replace(/"/g, '&quot;') + '">' + n + '</span>').join('') + '</div></div>').join('');
  }

  function pressEnter(el) {
    const ev = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true });
    try { Object.defineProperty(ev, 'keyCode', { get: () => 13 }); Object.defineProperty(ev, 'which', { get: () => 13 }); } catch (e) { /* ignore */ }
    el.dispatchEvent(ev);
  }

  function fillSearch(name) {
    const visible = el => el.offsetParent !== null || el.getClientRects().length > 0;
    const textLike = el => el && el.tagName === 'INPUT' && /^(text|search|)$/i.test(el.type) && !panel.contains(el);
    // 1) whatever box you already have the cursor in (the panel never steals focus), 2) the species field, 3) the search box
    const box =
      (textLike(document.activeElement) && document.activeElement) ||
      [...document.querySelectorAll('input[name="pokemon"]')].find(visible) ||
      document.querySelector('.searchboxwrapper input[name="value"]') ||
      document.querySelector('input[type="search"][name="value"]') ||
      [...document.querySelectorAll('input.textbox, input.set-field')].find(el => visible(el) && !panel.contains(el));
    if (!box) { hint.textContent = 'No input found. Click into the Pok\u00e9mon box first, then click the name.'; return; }
    hint.textContent = 'Filled <input name="' + (box.name || '?') + '"> with ' + name;
    box.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, name);
    box.dispatchEvent(new Event('input', { bubbles: true }));   // runs the search
    setTimeout(() => pressEnter(box), 80);                       // picks the top result, same as pressing Enter yourself
  }

  panel.addEventListener('mousedown', e => { if (e.target !== inp) e.preventDefault(); }); // don't steal focus from the search box
  list.addEventListener('click', e => { const n = e.target.getAttribute && e.target.getAttribute('data-n'); if (n) fillSearch(n); });
  inp.addEventListener('input', render);
  inp.addEventListener('keydown', e => { if (e.key === 'Escape') panel.style.display = 'none'; });
  btn.onclick = () => {
    if (panel.style.display === 'none') { panel.style.display = 'flex'; inp.value = localStorage.getItem('pspExpr') || '>=20'; render(); inp.focus(); }
    else panel.style.display = 'none';
  };

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; decorate(); });
  }).observe(document.body, { childList: true, subtree: true });
  decorate();
})();
