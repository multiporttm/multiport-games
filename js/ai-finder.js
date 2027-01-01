/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// "AI" game finder: describe the game you want and get the closest matches.
// Runs entirely in the browser (nothing typed here is sent anywhere): it ranks
// every game by how well its name, category and description match the words
// (and close synonyms) in the request, weighting rare words more heavily.
(function () {
  'use strict';
  var STOP = new Set('a an and are as at be but by can for from game games get i in into is it like me my of on one or play something that the there to want with would you your some give find looking where have has it\'s im i\'m'.split(' '));
  var SYN = {
    shoot:['shooter','gun','blaster','laser','bullet'], shooter:['shoot','gun'], gun:['shoot','shooter'],
    car:['racing','drive','driving','race'], cars:['racing','car','drive'], drive:['driving','car','racing'], race:['racing','racer','speed'], racing:['race','car','drive'],
    scary:['horror','spooky','haunted','zombie','ghost'], horror:['scary','spooky','haunted','zombie'], spooky:['horror','haunted','ghost'],
    puzzle:['brain','logic','solve','match'], brain:['puzzle','logic','trivia','quiz'], logic:['puzzle','brain'],
    quiz:['trivia','questions','knowledge'], trivia:['quiz','questions'],
    fight:['battle','combat','brawl','boxing'], battle:['fight','war','combat'], war:['battle','army','tank'],
    jump:['platformer','hop','leap'], platformer:['jump','run'], run:['runner','sprint','dash'], runner:['run','endless','sprint'],
    build:['construct','craft','make','making'], make:['making','craft','build'], craft:['make','build','crafting'],
    cook:['cooking','chef','kitchen','recipe'], cooking:['cook','chef','kitchen','food'], food:['cooking','kitchen','restaurant'],
    farm:['farming','crops','harvest','garden'], garden:['plant','farm','flowers'],
    space:['alien','planet','rocket','galaxy','star'], alien:['space','ufo'], rocket:['space','launch'],
    animal:['pet','zoo','dog','cat','wildlife'], pet:['animal','dog','cat'], dog:['pet','puppy'], cat:['pet','kitten'],
    word:['letters','spelling','vocabulary','anagram'], words:['word','letters','spelling'], spelling:['word','letters'], math:['numbers','arithmetic','maths','calculate'], numbers:['math','counting'],
    sport:['sports','ball','team'], sports:['sport','ball','match'], soccer:['football','goal'], football:['soccer','touchdown'], basketball:['hoop','dunk'],
    relax:['calm','chill','peaceful','casual'], calm:['relax','peaceful'], easy:['casual','simple','relax'], hard:['challenge','difficult','skill'], challenge:['skill','hard','difficult'],
    fast:['quick','speed','reflex','rapid'], reflex:['fast','reaction','timing'], timing:['reflex','rhythm'], music:['rhythm','song','beat','instrument'], rhythm:['music','beat'],
    '3d':['webgl','three','realistic','graphics'], graphics:['3d','visual','webgl'], realistic:['3d','physics'], physics:['realistic','gravity','simulation'],
    boss:['enemy','fight','monster'], monster:['creature','beast','kaiju','boss'], robot:['mech','machine','android'],
    kid:['kids','children','educational','family'], kids:['kid','children','learn'], learn:['education','educational','teach','school'], school:['education','learn','class'],
    sim:['simulator','simulation','management','tycoon'], simulator:['simulation','sim','manage'], manage:['management','tycoon','run','operate'], tycoon:['manage','business','shop'],
    maze:['labyrinth','escape','path'], escape:['maze','run','flee'], explore:['adventure','discover','exploration'], adventure:['explore','quest','journey'],
    card:['cards','poker','solitaire'], cards:['card','poker','deck'], board:['chess','checkers','strategy'], strategy:['tactics','plan','tower'],
    fish:['fishing','aquarium','ocean'], water:['ocean','sea','boat','swim'], fly:['flying','plane','flight','aircraft'], plane:['aircraft','flying','flight'],
    zombie:['undead','horror','survive'], survive:['survival','zombie','endure'], survival:['survive','wilderness'],
    draw:['art','paint','drawing','sketch'], art:['draw','paint','creative'], paint:['art','painting','color']
  };
  function stem(w) { return w.replace(/(ing|ers|er|ies|es|ed|s)$/, function (m) { return m === 'ies' ? 'y' : ''; }); }
  function tokens(s) {
    return (s.toLowerCase().match(/[a-z0-9']+/g) || []).filter(function (w) { return w.length > 1 && !STOP.has(w); });
  }

  var DATA = null, loading = null;
  function load() {
    if (DATA) return Promise.resolve(DATA);
    if (loading) return loading;
    loading = fetch('js/ai-index.json').then(function (r) { if (!r.ok) throw new Error('index'); return r.json(); }).then(function (rows) {
      var df = Object.create(null), docs = [], byId = Object.create(null);
      GAMES.forEach(function (g) { byId[g.id] = g; });
      rows.forEach(function (row) {
        var g = byId[row[0]]; if (!g) return;
        var cats = (typeof catsOf === 'function' ? catsOf(g) : [g.tag]).join(' ');
        var nameT = tokens(g.name).map(stem), descT = tokens(row[1]).map(stem), catT = tokens(cats).map(stem);
        var set = new Set(nameT.concat(descT, catT));
        set.forEach(function (t) { df[t] = (df[t] || 0) + 1; });
        docs.push({ g: g, id: g.id, name: nameT, desc: descT, cat: catT, text: row[1], hay: g.id + ' ' + g.name.toLowerCase() });
      });
      DATA = { docs: docs, df: df, n: docs.length };
      return DATA;
    });
    return loading;
  }

  function search(query, max) {
    var base = tokens(query).map(stem); if (!base.length) return [];
    var terms = Object.create(null);
    base.forEach(function (t) { terms[t] = Math.max(terms[t] || 0, 1); });
    tokens(query).forEach(function (raw) {
      (SYN[raw] || SYN[stem(raw)] || []).forEach(function (s) { var k = stem(s); terms[k] = Math.max(terms[k] || 0, .45); });
    });
    var res = [];
    DATA.docs.forEach(function (d) {
      var score = 0, hit = 0;
      Object.keys(terms).forEach(function (t) {
        var w = terms[t], idf = Math.log(1 + DATA.n / (1 + (DATA.df[t] || 0)));
        var s = 0;
        if (d.name.indexOf(t) !== -1) s += 3; else if (t.length >= 4 && d.hay.indexOf(t) !== -1) s += 2;
        if (d.cat.indexOf(t) !== -1) s += 1.5;
        var c = 0; d.desc.forEach(function (x) { if (x === t) c++; }); if (c) s += 1 + Math.min(c - 1, 2) * .3;
        if (s) { score += s * idf * w; if (w === 1) hit++; }
      });
      if (score > 0) {
        var bonus = 1 + .35 * (hit / Math.max(1, base.length));   // reward matching more of what was asked
        res.push({ d: d, score: score * bonus });
      }
    });
    res.sort(function (a, b) { return b.score - a.score || a.d.g.name.localeCompare(b.d.g.name); });
    return res.slice(0, max || 12);
  }

  var overlay, input, list, status;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function build() {
    if (overlay) return;
    overlay = el('div'); overlay.id = 'ai-overlay';
    var box = el('div'); box.id = 'ai-modal'; if (document.body.classList.contains('home')) { box.className = 'glass'; box.setAttribute('data-glass', ''); } box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'AI game finder');
    var h2 = el('h2'); h2.innerHTML = (window.Icons ? window.Icons.html('sparkle') + ' ' : '') + 'AI Game Finder'; box.appendChild(h2);
    box.appendChild(el('p', 'ai-sub', 'Describe the game you want and I\'ll find the closest matches in the catalog.'));
    var row = el('div', 'ai-row');
    input = el('input'); input.type = 'text'; input.id = 'ai-input'; input.maxLength = 200; input.placeholder = 'e.g. a scary game where I shoot zombies';
    var go = el('button', 'ai-go', 'Find'); go.type = 'button';
    row.appendChild(input); row.appendChild(go); box.appendChild(row);
    var chips = el('div', 'ai-chips');
    ['relaxing farming game', 'fast reflex game with timing', 'realistic 3D racing', 'brain puzzle with words', 'cooking and kitchen', 'space shooter'].forEach(function (s) {
      var b = el('button', 'ai-chip', s); b.type = 'button'; b.addEventListener('click', function () { input.value = s; run(); }); chips.appendChild(b);
    });
    box.appendChild(chips);
    status = el('div', 'ai-status'); status.setAttribute('aria-live', 'polite'); box.appendChild(status);
    list = el('div', 'ai-results'); box.appendChild(list);
    var close = el('button', 'ai-close', 'Close'); close.type = 'button'; box.appendChild(close);
    overlay.appendChild(box); document.body.appendChild(overlay);
    if (window.LiquidGlass && box.className === 'glass') window.LiquidGlass.attach(box);
    go.addEventListener('click', run);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') run(); e.stopPropagation(); });
    close.addEventListener('click', hide);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) hide(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && overlay.classList.contains('open')) hide(); });
  }
  function show() { build(); overlay.classList.add('open'); input.focus(); load().catch(function () {}); }
  function hide() { overlay.classList.remove('open'); }

  function render(items, heading) {
    list.textContent = '';
    status.textContent = heading;
    items.forEach(function (d) {
      var g = d.g, a = el('a', 'ai-card'); a.href = g.url || ('games/' + g.id);
      if (g.url) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      a.style.setProperty('--c1', g.c1); a.style.setProperty('--c2', g.c2);
      var tx = el('div', 'ai-txt');
      tx.appendChild(el('div', 'ai-name', g.name));
      tx.appendChild(el('div', 'ai-desc', d.text || ''));
      var ic = el('div', 'ai-ico'), im = document.createElement('img');
      im.src = 'thumbs/' + g.id + '.jpg'; im.alt = ''; im.width = 48; im.height = 48; im.loading = 'lazy';
      im.addEventListener('error', function () { im.remove(); }, { once: true });
      ic.appendChild(im); a.appendChild(ic); a.appendChild(tx); list.appendChild(a);
    });
  }
  var runId = 0;
  function run() {
    var q = input.value.trim(); list.textContent = '';
    if (!q) { status.textContent = 'Type what kind of game you are in the mood for.'; return; }
    var my = ++runId;
    status.textContent = 'Searching ' + GAMES.length.toLocaleString() + ' games…';
    load().then(function () {
      if (my !== runId) return;
      var r = search(q, 60);
      if (!r.length) { list.textContent = ''; status.textContent = 'No close matches. Try different words, like a theme (space, farm, zombies) or a style (puzzle, racing, relaxing).'; return; }
      var local = r.slice(0, 12).map(function (x) { return x.d; });
      render(local, 'Top ' + local.length + ' matches for \u201c' + q + '\u201d \u2014 asking AI to refine\u2026');
      var cands = r.map(function (x) { return { id: x.d.id, name: x.d.g.name, d: (x.d.text || '').slice(0, 140) }; });
      var ctl = new AbortController(), t = setTimeout(function () { ctl.abort(); }, 30000);
      fetch('/api/ai-find', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q, candidates: cands }), signal: ctl.signal })
        .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('ai')); })
        .then(function (data) {
          if (my !== runId || !data.ids || !data.ids.length) throw new Error('none');
          var byId = Object.create(null); r.forEach(function (x) { byId[x.d.id] = x.d; });
          var picked = data.ids.filter(function (i) { return byId[i]; }).map(function (i) { return byId[i]; });
          var rest = local.filter(function (d) { return picked.indexOf(d) === -1; }).slice(0, Math.max(0, 12 - picked.length));
          var model = String(data.model || '').split('/').pop();
          render(picked.concat(rest), 'Best matches for \u201c' + q + '\u201d \u2014 picked by AI (' + model + ')');
        })
        .catch(function () { if (my === runId) status.textContent = 'Top ' + local.length + ' matches for \u201c' + q + '\u201d'; })
        .then(function () { clearTimeout(t); });
    }).catch(function () { status.textContent = 'Could not load the game index. Please try again.'; });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('ai-btn'); if (b) b.addEventListener('click', show);
  });
  window.AIFinder = { search: function (q, n) { return load().then(function () { return search(q, n).map(function (x) { return x.d.id; }); }); } };
})();
