// The home page's own script: walks Scout through his day as you scroll, and
// the small things round it (the menu, the clock, the nudges, the coats, the
// ball, the sound, the pause button).
// The 3D world is world/world.js and world/stage.js.
(function () {
  'use strict';
  var root = document.documentElement, $ = function (id) { return document.getElementById(id); };
  var chapters = [].slice.call(document.querySelectorAll('.chapter')), canvas = $('world'), clock = $('clock'), motion = $('motion');
  var quiet = window.matchMedia('(prefers-reduced-motion: reduce)'), world = null, flat = false, pos = 0, centers = [], end = 0, shown = '', hush = null;

  function saved() { try { return localStorage.getItem('hound-motion'); } catch (e) { return null; } }
  var paused = quiet.matches || saved() === 'off';

  // ---------- without the 3D: a picture behind each chapter ----------
  function goFlat() { if (flat) return; flat = true; world = null; root.classList.add('flat'); chapters.forEach(function (c) { c.style.removeProperty('--seen'); c.firstElementChild.style.pointerEvents = ''; }); measure(); }

  // ---------- where the page is, as a stop and a bit: 2.4 ----------
  function measure() {
    var vh = window.innerHeight, y = window.pageYOffset;
    centers = chapters.map(function (c, i) { var r = c.getBoundingClientRect(); return i === 0 ? 0 : r.top + y + (r.height - vh) / 2; });
    var last = chapters[chapters.length - 1].getBoundingClientRect(); end = last.bottom + y;
    update();
  }
  function place(y) {
    for (var i = 0; i < centers.length - 1; i++) if (y < centers[i + 1]) return i + Math.max(0, (y - centers[i]) / (centers[i + 1] - centers[i]));
    return centers.length - 1;
  }

  var TIMES = [370, 510, 760, 915, 1100, 1140, 1250, 1320]; // minutes past midnight at each stop
  function tell(p) {
    var i = Math.min(Math.floor(p), TIMES.length - 2), m = Math.round((TIMES[i] + (TIMES[i + 1] - TIMES[i]) * (p - i)) / 5) * 5, h = Math.floor(m / 60), a = Math.PI * (1 - (m - 370) / 950);
    var s = ((h + 11) % 12 + 1) + ':' + ('0' + (m % 60)).slice(-2) + (h < 12 ? ' am' : ' pm');
    if (s === shown) return; shown = s; $('clock-time').textContent = s;
    var sun = $('clock-sun'); sun.setAttribute('cx', (22 + Math.cos(a) * 18).toFixed(1)); sun.setAttribute('cy', (23 - Math.sin(a) * 18).toFixed(1)); sun.style.fill = m > 1170 ? '#cfd3f2' : '#f3c06a';
  }

  var links = [].slice.call(document.querySelectorAll('.home-nav a[href^="#"]'));
  function update() {
    var y = window.pageYOffset, vh = window.innerHeight; pos = place(y);
    if (!flat) {
      chapters.forEach(function (c, i) { var d = Math.abs(pos - i), s = i === chapters.length - 1 && pos >= i ? 1 : Math.max(0, Math.min(1, (0.4 - d) / 0.14)); s = s * s * (3 - 2 * s); c.style.setProperty('--seen', s.toFixed(3)); c.firstElementChild.style.pointerEvents = s > 0.5 ? '' : 'none'; });
      tell(pos);
    }
    if (hush) hush(pos, y > end);
    if (world) { world.scroll(paused ? Math.round(pos) : pos); world.asleep = y > end - vh * 0.12; }
    clock.classList.toggle('away', y > end - vh * 0.8); root.classList.toggle('past', y > end - 60);
    links.forEach(function (a) { var on = Math.abs(pos - Number(document.querySelector(a.getAttribute('href')).getAttribute('data-stop'))) < 0.5 && y < end; if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  }

  // A link to a chapter goes to where Scout is waiting, not to its top edge.
  function goTo(id, jump) {
    var el = id && $(id), ch = el && el.closest('.chapter'); if (!ch || flat) return false;
    window.scrollTo({ top: centers[chapters.indexOf(ch)], behavior: jump || paused ? 'auto' : 'smooth' }); return true;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a) return;
    var id = a.getAttribute('href').slice(1); if (goTo(id)) { e.preventDefault(); history.replaceState(null, '', '#' + id); var h = $(id).closest('.chapter').querySelector('h2'); if (h) { h.tabIndex = -1; setTimeout(function () { h.focus({ preventScroll: true }); }, paused ? 0 : 900); } }
  });

  // Tab to something in a chapter that isn't on yet, and the page goes there.
  $('day').addEventListener('focusin', function (e) { var c = e.target.closest('.chapter'); if (c && !flat && Math.abs(pos - chapters.indexOf(c)) > 0.3) window.scrollTo({ top: centers[chapters.indexOf(c)], behavior: 'auto' }); });

  // ---------- start ----------
  function calm() { root.classList.toggle('calm', paused); motion.setAttribute('aria-pressed', String(paused)); motion.setAttribute('aria-label', paused ? 'Play the motion' : 'Pause the motion'); }
  calm(); measure();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', measure);
  window.addEventListener('load', function () { measure(); if (location.hash) goTo(location.hash.slice(1), true); });

  function begin() {
    try { world = window.HoundWorld ? window.HoundWorld.start(canvas, { still: paused, force: /[?&]3d=1/.test(location.search), onfail: goFlat, onsay: say, onslow: function () { paused = true; calm(); if (world) world.still(true); update(); } }) : null; } catch (e) { world = null; if (window.console) console.warn(e); }
    if (!world) { goFlat(); return; }
    window.houndWorld = world; world.jump(paused ? Math.round(pos) : pos); update();
  }
  // after the words are on the screen, so they never wait for the 3D
  if (document.readyState === 'complete') setTimeout(begin, 30); else window.addEventListener('load', function () { setTimeout(begin, 30); });

  motion.addEventListener('click', function () { paused = !paused; try { localStorage.setItem('hound-motion', paused ? 'off' : 'on'); } catch (e) { /* private window */ } calm(); if (world) world.still(paused); update(); });
  quiet.addEventListener && quiet.addEventListener('change', function () { paused = quiet.matches; calm(); if (world) world.still(paused); update(); });

  // ---------- the pointer: he looks at it, and the cards lean ----------
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (fine) {
    window.addEventListener('pointermove', function (e) {
      if (paused) return; var x = e.clientX / window.innerWidth * 2 - 1, y = e.clientY / window.innerHeight * 2 - 1;
      if (world) world.pointer(x, y); root.style.setProperty('--tx', x.toFixed(3)); root.style.setProperty('--ty', y.toFixed(3));
    }, { passive: true });
    document.addEventListener('pointerleave', function () { if (world) world.pointer(null); });
    [].forEach.call(document.querySelectorAll('[data-tilt]'), function (t) {
      t.addEventListener('pointermove', function (e) { if (paused) return; var r = t.getBoundingClientRect(); t.style.setProperty('--rx', ((e.clientX - r.left) / r.width * 12 - 6).toFixed(1)); t.style.setProperty('--ry', (6 - (e.clientY - r.top) / r.height * 12).toFixed(1)); });
      t.addEventListener('pointerleave', function () { t.style.removeProperty('--rx'); t.style.removeProperty('--ry'); });
    });
  }

  // tap Scout and he hops
  document.getElementById('day').addEventListener('click', function (e) {
    if (!world || e.target.closest('a,button,.card3')) return; var h = world.info().head; if (!h) return;
    var x = (h[0] + 1) / 2 * window.innerWidth, y = (1 - h[1]) / 2 * window.innerHeight, near = Math.max(90, window.innerHeight * 0.2);
    if (Math.abs(e.clientX - x) < near && e.clientY > y - near * 0.7 && e.clientY < y + near * 2) world.pet();
  });
  $('throw').addEventListener('click', function () { if (world) world.fetch(); });
  [].forEach.call(document.querySelectorAll('[data-coat]'), function (b) {
    b.addEventListener('click', function () { if (world) { world.coat(b.getAttribute('data-coat')); world.pet(); } sound('pop'); [].forEach.call(document.querySelectorAll('[data-coat]'), function (o) { o.setAttribute('aria-pressed', String(o === b)); }); });
  });

  // ---------- the menu, on a phone ----------
  var menuKey = $('menu-key'), menu = $('menu');
  function openMenu(on) { menu.classList.toggle('open', on); menuKey.setAttribute('aria-expanded', String(on)); }
  menuKey.addEventListener('click', function () { openMenu(!menu.classList.contains('open')); });
  menu.addEventListener('click', function (e) { if (e.target.closest('a')) openMenu(false); });
  document.addEventListener('click', function (e) { if (!e.target.closest('.home-top')) openMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.classList.contains('open')) { openMenu(false); menuKey.focus(); } });

  // ---------- the right store first ----------
  // On a phone, Get Hound goes straight to that phone's store; /get is for
  // everyone else (and for anyone without scripts). store-links.js tags them.
  var ua = navigator.userAgent || '', mine = /android/i.test(ua) ? 'android' : /iphone|ipod|ipad/i.test(ua) ? 'ios' : '';
  if (mine) {
    var box = $('stores'), first = box.querySelector('[data-store="' + mine + '"]'), other = box.querySelector('[data-store]:not([data-store="' + mine + '"])');
    box.insertBefore(first, other); other.classList.replace('key-main', 'key-soft');
    [].forEach.call(document.querySelectorAll('[data-get]'), function (a) { a.setAttribute('href', first.getAttribute('href')); });
  }

  // ---------- nudges: what each setting really sends ----------
  // The titles, the times and the sums are the app's (TODAY_TITLES, SLOTS and
  // effortHint in mobile/src/goals/hound.ts), for a 10,000-step day.
  var PINGS = [
    { says: 'One reminder in the evening, only if a goal is still open', list: [["Hound's on you", '7:00 PM', '6:40 PM', 6200, 40]] },
    { says: 'Up to 3 a day: midday, afternoon and evening', list: [["Hound's on you", '12:30 PM', '11:55 AM', 2400, 75], ['Still on you', '5:00 PM', '4:35 PM', 4900, 50], ['Last call', '8:00 PM', '7:30 PM', 6200, 40]] },
    { says: 'Up to 5 a day, until every goal is done', list: [["Hound's on you", '10:00 AM', '9:20 AM', 900, 90], ['Still on you', '1:00 PM', '12:30 PM', 2400, 75], ["The Hound doesn't let go", '4:00 PM', '3:45 PM', 4900, 50], ['Not done yet', '7:00 PM', '6:40 PM', 6200, 40], ['Last call', '9:00 PM', '8:50 PM', 8500, 15]] },
  ], pingT = [];
  function ping(p) {
    var li = document.createElement('li'), b = document.createElement('b'), t = document.createElement('time'), x = document.createElement('span');
    b.textContent = p[0]; t.textContent = p[1]; x.textContent = 'As of ' + p[2] + ': ' + p[3].toLocaleString('en-US') + ' steps, ' + (10000 - p[3]).toLocaleString('en-US') + " to go. That's about a " + p[4] + '-minute walk.';
    li.appendChild(b); li.appendChild(t); li.appendChild(x); return li;
  }
  [].forEach.call(document.querySelectorAll('[data-level]'), function (b) {
    b.addEventListener('click', function () {
      var l = Number(b.getAttribute('data-level')), box = $('pings'), set = PINGS[l]; pingT.forEach(clearTimeout); pingT = [];
      [].forEach.call(document.querySelectorAll('[data-level]'), function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      $('level-says').textContent = set.says; box.textContent = ''; box.style.setProperty('--n', String(set.list.length - 1));
      // one at a time, a bark each; all at once when the page is still
      set.list.forEach(function (p, i) { if (paused) box.insertBefore(ping(p), box.firstChild); else pingT.push(setTimeout(function () { box.insertBefore(ping(p), box.firstChild); }, 60 + i * 330)); });
      if (world) world.nudge(l);
    });
  });

  // ---------- sound: off until asked for ----------
  // His voice and the crickets are the app's own (mobile/assets/sounds).
  var soundKey = $('sound'), AC = window.AudioContext || window.webkitAudioContext, ac = null, loud = false, clips = {}, night = null;
  if (!AC) soundKey.hidden = true;
  function load(n) { if (!clips[n]) clips[n] = fetch('/media/day/sound/' + n + '.m4a').then(function (r) { return r.arrayBuffer(); }).then(function (b) { return new Promise(function (ok, no) { ac.decodeAudioData(b, ok, no); }); }); return clips[n]; }
  function sound(n) { if (!loud || document.hidden) return; load(n).then(function (b) { if (!loud) return; var s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = n === 'howl' ? 0.4 : 0.5; s.connect(g); g.connect(ac.destination); s.start(); }).catch(function () { /* a sound that won't load is only quiet */ }); }
  function say(n) { sound(n); }
  hush = function (p, past) { // crickets from dusk, only while the walk is on the screen
    if (!loud) return; var v = past ? 0 : Math.max(0, Math.min(1, (p - 4.5) / 0.8)) * 0.3;
    if (v > 0 && !night) { night = ac.createGain(); night.gain.value = 0; night.connect(ac.destination); load('crickets').then(function (b) { var s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.connect(night); s.start(); }).catch(function () {}); }
    if (night) night.gain.setTargetAtTime(v, ac.currentTime, 0.4);
  };
  soundKey.addEventListener('click', function () {
    loud = !loud; soundKey.setAttribute('aria-pressed', String(loud)); soundKey.setAttribute('aria-label', loud ? 'Turn the sound off' : 'Turn the sound on');
    if (loud) { ac = ac || new AC(); ac.resume(); load('bark'); load('howl'); sound('yip'); update(); } else if (ac) ac.suspend();
  });
  document.addEventListener('visibilitychange', function () { if (ac && loud) { if (document.hidden) ac.suspend(); else ac.resume(); } });

  // ---------- stand still and he notices. Once a visit. ----------
  var psst = $('psst'), idle = 0, said = false;
  function calmDown() { idle = 0; psst.classList.remove('on'); }
  ['scroll', 'keydown', 'pointerdown'].forEach(function (n) { window.addEventListener(n, function (e) { if (!(e.target && e.target.closest && e.target.closest('.psst'))) calmDown(); }, { passive: true }); });
  setInterval(function () {
    if (!world || paused || document.hidden || said || pos < 0.6 || pos > 5.4 || window.pageYOffset > end) return;
    if (++idle < 24) return; said = true; psst.classList.add('on'); world.bark(2); setTimeout(function () { psst.classList.remove('on'); }, 9000);
  }, 1000);
  psst.addEventListener('click', function () { calmDown(); window.scrollTo({ top: centers[Math.min(Math.round(pos) + 1, centers.length - 1)], behavior: 'smooth' }); });
})();
