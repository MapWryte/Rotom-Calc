/* Where the live-battle code (live.js, live.css) attaches to the main Rotom-Calc (../index.html).
 * Each hook is [exact text in index.html, replacement]. Everything else in index.html is used as is.
 * If an edit to index.html changes one of these lines, tests/showdown-live.spec.js fails and names it. */
function rotomLivePatch(html, js, css){
  const HOOKS = [
    // page furniture
    ['<title>Rotom-Calc — Delta Episode</title>', '<title>Rotom-Calc Live</title>'],
    ['\n</style>\n</head>', '\n' + css + '\n</style>\n</head>'],
    ['</svg>Rotom-Calc <span', '</svg>Rotom-Calc Live <span'],
    ['<div class="view" id="view-calc" data-pane="mid">\n', '<div class="view" id="view-calc" data-pane="mid">\n  <div class="live-bar" id="liveBar" style="display:none;"></div>\n'],
    ["? [['teams','Teams'],['calc','Calculators']", "? [['calc','Calculators']"],
    // teams, field and prompts come from the battle
    ['  if (!slot || !slot.pickTeam || !Array.isArray(slot.teams) || !tbCalcFilterOn()) return slot;', '  if (liveActive()) return LIVE.g[side];\n  if (!slot || !slot.pickTeam || !Array.isArray(slot.teams) || !tbCalcFilterOn()) return slot;'],
    ['  return {\n    weather: c.field.weather, terrain: c.field.terrain,\n    spreadTarget:', '  return livePatchCtx({\n    weather: c.field.weather, terrain: c.field.terrain,\n    spreadTarget:'],
    ["    defStageFor: (stat)=> defCtx[stat+'Stage']||0,\n  };\n}\n/** Ability-driven", "    defStageFor: (stat)=> defCtx[stat+'Stage']||0,\n  }, atkBuild, defBuild, moveObj);\n}\n/** Ability-driven"],
    ['function renderAbilityPrompts(container, atkBuild, atkCtx, defBuild, defCtx){\n', "function renderAbilityPrompts(container, atkBuild, atkCtx, defBuild, defCtx){\n  if (liveActive() && !LIVE.snap.league){ container.innerHTML = ''; return; }\n"],
    ['function renderCalcView(){\n  const c = state.calc;\n', 'function renderCalcView(){\n  const c = state.calc;\n  liveSync(); renderLiveBar();\n'],
    // the main Rotom-Calc owns the saved data; this version only reads it
    ['function tbSaveNow(){ try{', 'function tbSaveNow(){ return; try{'],
    ['function renderAll(){\n  tbAutoAssign();', js + '\nfunction renderAll(){\n  tbAutoAssign();'],
    ['  renderAll();\n}\ndocument.addEventListener(\'DOMContentLoaded\', init);', '  renderAll();\n  liveInit();\n}\ndocument.addEventListener(\'DOMContentLoaded\', init);'],
  ];
  html = html.replace(/\r\n/g, '\n'); js = js.replace(/\r\n/g, '\n');
  HOOKS.forEach(([find, put], i)=>{
    const n = html.split(find).length - 1;
    if (n !== 1) throw new Error(`hook ${i+1} matches ${n} times in index.html: "${find.trim().split('\n')[0].slice(0,80)}"`);
    html = html.split(find).join(put);
  });
  return html;
}
if (typeof module !== 'undefined') module.exports = { rotomLivePatch };
