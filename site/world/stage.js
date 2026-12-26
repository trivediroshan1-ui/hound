// Puts the world on the screen: the camera, what happens at each stop, and the
// drawing. The parts (maths, light, shaders, props, the dog) are in world.js.
//
//   var w = HoundWorld.start(canvas, { still: false });   // null without a fast WebGL 2
//   w.scroll(2.4)      between the third and the fourth stop
//   w.pointer(x, y)    where the pointer is, -1..1 (null when it leaves)
//   w.pet() w.fetch() w.nudge(2) w.coat('coat_cream') w.still(true)
(function () {
  'use strict';
  var K = window.HoundWorldParts; if (!K) return;
  var PI = Math.PI, clamp = K.clamp, mix = K.mix, smooth = K.smooth, damp = K.damp, hex = K.hex, addv = K.addv, at = K.at, FR = K.FR, ground = K.ground, C = K.C, POSE = K.POSE, Dog = K.Dog, trs = K.trs, mul = K.mul, STOPS = K.STOPS, LEGS = K.LEGS, DUSK = K.DUSK, NIGHT = K.NIGHT;
  var HERE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');

  // his coats, the app's own (mobile/src/kennel/kennelItems.ts)
  var COATS = {
    tan: ['#c98a4b', '#7a4a24', '#f1d7b0'], coat_chocolate: ['#7b4a2a', '#4a2a16', '#d9b38c'], coat_cream: ['#ead2a8', '#c79a62', '#fbf1df'],
    coat_gray: ['#9aa0ab', '#5f6470', '#e4e6ea'], coat_golden: ['#e3a83b', '#b5741c', '#fbe3a6'], coat_midnight: ['#3b3f8f', '#24275c', '#a9b1f0'], coat_black_tan: ['#3a3431', '#211d1b', '#c98a4b'],
  };
  Object.keys(COATS).forEach(function (k) { COATS[k] = COATS[k].map(function (h) { return hex(h).map(function (v) { return v * 0.8; }); }); });

  // the camera at each stop, a different shot each time. w: a wide screen, n: a phone.
  // [along, up, toward us, look along, look up, look toward, lens, frame across, frame down]
  var CAM = [
    { w: [-0.5, 1.35, 6.4, 0.55, 1.05, 0, 33, 0.36, 0.0], n: [0.1, 1.55, 7.4, 0.42, 1.05, 0, 38, 0, -0.34] },        // home: his height, a step back
    { w: [-2.6, 2.7, 12.4, 0.1, 1.35, -0.6, 33, 0.19, -0.04], n: [-1.0, 2.6, 12.4, 0.2, 1.45, -0.6, 38, 0, -0.44] },   // Move: a wide shot, from the side of the track
    { w: [-0.9, 0.62, 7.9, 0.1, 1.62, 0, 33, 0.19, 0.02], n: [-0.5, 0.75, 9.2, 0.02, 1.55, 0, 38, 0, -0.42] },     // Fast: from the grass, looking up at the ring
    { w: [0.6, 3.9, 11.6, 0.3, 0.85, -0.2, 33, 0.19, 0.02], n: [0.7, 4.4, 11.0, 0.5, 0.95, 0, 37, 0, -0.44] },      // Together: from a crane, both teams in view
    { w: [-1.2, 0.8, 10.2, 0.3, 1.45, -1, 38, 0.19, 0.0], n: [-0.3, 1.0, 10.8, 0.35, 1.55, -1, 42, 0, -0.42] },        // Play: low and wide, down where the ball lands
    { w: [0.35, 1.45, 7.7, 1.22, 1.42, 0, 31, 0.44, -0.02], n: [0.9, 1.6, 9.5, 1.15, 1.2, 0, 35, 0, -0.36] },       // the door: close, and he's looking at you
    { w: [-2.75, 0.4, 9.2, 0.3, 1.5, 0, 28, 0.36, -0.08], n: [-2.9, 0.42, 10.4, 0.2, 1.7, 0, 30, 0, -0.42] },        // the moon: a long lens, so it hangs huge behind him
    { w: [0.3, 1.5, 7.0, 1.1, 0.95, -0.6, 33, 0.36, 0.0], n: [0.7, 1.8, 7.8, 1.15, 0.95, -0.6, 38, 0, -0.36] },      // asleep
  ];
  // the first shot of all: close on his cushion, before he wakes
  var WAKE = { w: [1.2, 0.72, 4.6, 1.5, 0.5, 0.1, 27, 0.4, 0.06], n: [1.1, 1.2, 6.6, 1.62, 0.9, 0, 36, 0, -0.34] };
  // and how it moves between them: [along, up, toward us, look along, look up, wider lens]
  var MOVES = [
    [-4.6, 0.85, 4.7, 1.0, 0.9, 8],   // after him, low
    [4.8, 1.0, 5.0, -0.9, 0.95, 4],   // ahead of him, looking back
    [-0.8, 5.0, 8.4, 0.5, 0.4, 0],     // up and over
    [-1.5, 0.5, 4.6, 0.8, 0.85, 10],   // through the grass
    [4.4, 1.15, 4.9, -0.8, 1.0, 4],    // home for tea, straight at you
    [-0.6, 3.0, 9.0, 0.2, 4.2, 6],     // up to the stars
    [-4.2, 0.95, 4.8, 0.9, 0.9, 6],    // and home, over his shoulder
  ];

  // the phones, with real screens from the app, held up beside the scene: stop, picture (or clip)
  var PHONES = [{ i: 1, src: 'screen-move.jpg' }, { i: 2, src: 'screen-fasting-1.jpg' }, { i: 3, src: 'screen-board.jpg' }, { i: 4, src: 'day/games.jpg', clip: 'day/games.mp4' }];

  function start(canvas, opt) {
    opt = opt || {};
    var gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !opt.force });
    if (!gl) return null;
    var phone = Math.min(innerWidth, innerHeight) < 620, q = phone ? 0 : 1;

    // ---------- programs ----------
    var PR = {}, bad = null;
    function build(name) {
      var s = K.SH[name], p = gl.createProgram();
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach(function (t, i) { var o = gl.createShader(t); gl.shaderSource(o, K.HEAD + s[i]); gl.compileShader(o); gl.attachShader(p, o); });
      gl.linkProgram(p); return p;
    }
    Object.keys(K.SH).forEach(function (n) { PR[n] = { p: build(n), u: {} }; });
    Object.keys(PR).forEach(function (n) {
      var p = PR[n].p;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { bad = n + ': ' + gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(function (s) { return gl.getShaderInfoLog(s) || ''; }).join('\n'); return; }
      var c = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < c; i++) { var a = gl.getActiveUniform(p, i); PR[n].u[a.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, a.name); }
    });
    if (bad) { if (window.console) console.warn('Hound world: ' + bad); return null; }

    function vao(f) { var v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); return v; }
    function buf(data, target) { var b = gl.createBuffer(); target = target || gl.ARRAY_BUFFER; gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }
    function attr(l, n, stride, o, div) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride * 4, o * 4); if (div) gl.vertexAttribDivisor(l, 1); }
    function solid(b) { var d = new Float32Array(b.v); b.v = null; return { n: d.length / 11, v: vao(function () { buf(d); attr(0, 3, 11, 0); attr(1, 3, 11, 3); attr(2, 3, 11, 6); attr(3, 2, 11, 9); }) }; }

    // ---------- the land ----------
    var land = (function () {
      var b = [], radii = [], i, j, seg = 168; for (i = 0; i < 30; i++) radii.push(i * 1.22); for (i = 0; i < 34; i++) radii.push(36 + Math.pow(i / 33, 1.55) * 112);
      function P(j, i) { var a = i / seg * PI * 2, x = Math.cos(a) * radii[j], z = Math.sin(a) * radii[j]; return [x, ground(x, z), z]; }
      function N(p) { var e = 0.25; return K.norm([ground(p[0] - e, p[2]) - ground(p[0] + e, p[2]), 2 * e, ground(p[0], p[2] - e) - ground(p[0], p[2] + e)]); }
      var g = []; for (j = 0; j < radii.length; j++) { g.push([]); for (i = 0; i <= seg; i++) { var p = P(j, i % seg); g[j].push([p, N(p)]); } }
      function put(v) { b.push(v[0][0], v[0][1], v[0][2], v[1][0], v[1][1], v[1][2], 0, 0, 0, 4, 0); }
      for (j = 0; j < radii.length - 1; j++) for (i = 0; i < seg; i++) { var A = g[j][i], B = g[j][i + 1], C2 = g[j + 1][i + 1], D = g[j + 1][i]; put(A); put(B); put(C2); put(A); put(C2); put(D); }
      return solid({ v: b });
    })();

    // ---------- the props ----------
    var statics = new K.Build(), W = [], spin = null, HOME = { x: 1.55, z: -2.35 };
    function place(i, x, z, local) { var p = at(i, x, z); return trs([p[0], ground(p[0], p[1]), p[1]], K.faceYaw(i, local || 0)); }
    statics.m = place(0, HOME.x, HOME.z, -0.16); K.home(statics);
    statics.m = place(0, 0, 0); K.fence(statics, -7.5, -4.6, -0.9, -4.9); K.fence(statics, 4.3, -4.9, 10, -4.3);
    // the words: each its own piece, so it can fit a narrow screen
    function word(i, t, face, side, w, n) { var b = new K.Build(), wd = b.word(t, 0, 0, 0, 1, 0.42, C[face], C[side], 7); W.push({ i: i, g: solid(b), wd: wd, w: w, n: n }); }
    word(1, 'MOVE', 'green', 'green2', [0.1, -1.7, 1.5, 0], [0, -1.5, 0.92, 0]);
    word(2, 'FAST', 'amber', 'amber2', [-0.1, -3.3, 1.4, 0], [0, -3.2, 1.22, 0]);
    word(3, 'TOGETHER', 'blue', 'blue2', [0.05, -2.7, 0.92, 0], [0, -2.9, 0.58, 0]);
    word(4, 'PLAY', 'lav', 'lav2', [-0.75, -2.6, 1.5, 0], [-0.12, -2.6, 0.98, 0]);
    word(DUSK, 'WALK?', 'amber', 'amber2', [-0.15, -0.55, 0.52, 0], [0.64, -0.4, 0.4, 0]);
    // Move: a finger post
    statics.m = place(1, -4.1, -0.9, 0.2);
    statics.tube(0, 0, 0, 0.055, 1.95, C.wood2, 1, 14); statics.box(0.33, 1.68, 0.05, 0.92, 0.22, 0.05, C.cream, 1, 0.02, -0.16); statics.box(-0.28, 1.4, 0.05, 0.8, 0.2, 0.05, C.cream, 1, 0.02, 0.3); statics.box(0.72, 1.68, 0.075, 0.09, 0.13, 0.02, C.green, 1, 0.01, -0.16);
    // Fast: the ring, on two feet, and his bowl
    var ring = new K.Build(); ring.ring(0, 1.78, 0, 1.5, 0.085, C.ink, 5, 120); ring.ring(0, 1.78, 0, 1.66, 0.022, C.cream, 0, 96);
    for (var h = 0; h < 24; h++) { var a = h / 24 * PI * 2, big = h % 6 === 0; ring.box(Math.sin(a) * 1.35, 1.78 + Math.cos(a) * 1.35, 0, big ? 0.03 : 0.016, big ? 0.12 : 0.06, 0.03, C.cream, 0, 0.005, 0, -a); }
    ring.box(-0.62, 0.1, 0, 0.16, 0.24, 0.36, C.cream, 7, 0.03); ring.box(0.62, 0.1, 0, 0.16, 0.24, 0.36, C.cream, 7, 0.03); ring.box(0, 0.03, 0, 1.7, 0.07, 0.42, C.cream, 7, 0.02);
    ring = solid(ring);
    statics.m = place(2, 0.62, 0.95); K.bowl(statics, 0, 0, 0, 1.15);
    // Together: a mat, with the line to win at down the middle
    statics.m = place(3, 0.2, 0.55, 0.05); statics.box(0, 0.015, 0, 1.7, 0.03, 2.6, C.rug, 7, 0.012); statics.box(0, 0.032, 0, 0.12, 0.006, 2.6, C.cream, 7, 0.002);
    // Play: a windmill hole, a flag and a hoop
    statics.m = place(4, 2.35, -1.5, -0.34);
    statics.lathe(0, 0, 0, [[0, 0], [0.78, 0], [0.74, 0.1], [0.5, 1.75], [0.56, 1.8], [0.56, 1.88], [0, 2.45]], C.cream, 7, 8); statics.lathe(0, 1.83, 0, [[0.6, 0], [0.62, 0.05], [0, 0.72]], C.roof, 7, 8); statics.box(0, 0.24, 0.64, 0.42, 0.5, 0.2, C.dark, 0, 0.05); statics.tube(0, 1.62, 0.42, 0.05, 0.42, C.ink, 2, 12, [1, 0, 0, 0, 0, -1, 0, 1, 0]);
    statics.m = null;
    spin = new K.Build(); for (var bl = 0; bl < 4; bl++) { var ba = bl * PI / 2; spin.box(Math.sin(ba) * 0.68, Math.cos(ba) * 0.68, 0, 0.05, 1.28, 0.03, C.wood2, 1, 0.008, 0, -ba); for (var sl = 0; sl < 6; sl++) { var rr = 0.4 + sl * 0.17; spin.box(Math.sin(ba) * rr + Math.cos(ba) * 0.13, Math.cos(ba) * rr - Math.sin(ba) * 0.13, 0.008, 0.25, 0.115, 0.016, sl % 2 ? C.lav : C.cream, 7, 0.004, 0, -ba); } } spin.ball(0, 0, 0.03, 0.09, C.gold, 2); spin = solid(spin);
    statics.m = place(4, -3.35, -1.2, 0.3); statics.tube(0, 0, 0, 0.022, 2.3, C.cream, 2, 10); statics.box(0.33, 2.02, 0, 0.62, 0.4, 0.02, C.red, 7, 0.008); statics.lathe(0, 0.004, 0, [[0.16, 0], [0.13, 0.012], [0, 0.012]], C.dark, 0, 20);
    // the front door
    var DOOR = { x: 1.1, z: -2.75 }; statics.m = place(DUSK, DOOR.x, DOOR.z, 0.02); K.house(statics);
    statics.m = place(DUSK, 0, 0); K.fence(statics, -8.6, -3.4, -4.6, -2.9);
    // the night stop: a flat rock to sit on
    var KN = at(NIGHT, 0, 0); statics.m = place(NIGHT, 0, 0);
    statics.lathe(0, -0.16, 0, [[0, 0], [1.5, 0], [1.55, 0.14], [1.32, 0.29], [0.7, 0.34], [0, 0.35]], C.rock, 7, 11);
    K.rocks(statics, [[-2.1, 0, -0.7, 0.42], [2.3, 0, -1.2, 0.55], [2.9, 0, -0.5, 0.26], [-2.8, 0, -1.6, 0.6]]);
    statics.m = place(1, 0, 0); K.rocks(statics, [[-4.9, 0, -2.2, 0.5], [3.9, 0, -1.9, 0.3]]);
    statics.m = place(2, 0, 0); K.rocks(statics, [[-3.6, 0, -1.2, 0.36], [4.2, 0, -2.0, 0.5]]);
    statics.m = null;

    // ---------- trees, by hand near the stops and by chance beyond ----------
    var trees = [], R = K.rng(4242), i;
    function tree(x, z, s, kind) { trees.push([x, ground(x, z), z, s, kind, R() * 6.28]); }
    function treeAt(i, x, z, s, k) { var p = at(i, x, z); tree(p[0], p[1], s, k); }
    [[0, -4.6, -6.6, 1.25, 0], [0, 6.6, -6.2, 1.5, 3], [0, -8.4, -8.6, 1.5, 1], [0, 3.4, -9.4, 1.6, 1], [1, -6.4, -5.4, 1.4, 3], [1, 7.2, -5.8, 1.3, 0], [1, 3.8, -8.8, 1.7, 1], [2, 6.0, -4.6, 1.5, 2], [2, -5.6, -6.0, 1.35, 0], [2, -8.2, -7.4, 1.8, 1], [3, -5.4, -5.2, 1.55, 0], [3, 6.8, -5.4, 1.4, 3], [3, 1.6, -9.0, 1.7, 0], [4, -6.6, -5.6, 1.5, 2], [4, 7.4, -6.2, 1.55, 0], [4, 0.8, -9.8, 1.6, 1], [5, -7.4, -6.6, 1.5, 0], [5, 8.7, -4.4, 1.4, 3], [5, 4.28, -2.12, 0.42, 1], [6, -6.8, -6.4, 1.7, 1], [6, 8.4, -7.4, 1.8, 1], [6, -9.4, -4.4, 1.5, 1]].forEach(function (t) { treeAt.apply(null, t); });
    var many = q ? 420 : 260;
    for (i = 0; i < many; i++) { var ang = R() * PI * 2, rad = 33 + Math.pow(R(), 0.8) * 62, tx = Math.cos(ang) * rad, tz = Math.sin(ang) * rad; if (Math.sin(ang * 5 + 1) + Math.sin(ang * 2.3) + R() * 2.4 < 0.7) continue; var dm = K.dot(K.norm([tx - KN[0], 0, tz - KN[1]]), K.norm([K.MOON[0], 0, K.MOON[2]])); if (dm > 0.93) continue; tree(tx, tz, 1.3 + R() * 1.3, R() < 0.55 ? 1 : R() < 0.5 ? 0 : R() < 0.35 ? 2 : 3); }
    // and a few inside the loop, behind the camera's shoulder, seen as it travels
    for (i = 0; i < 9; i++) { var an2 = i / 9 * PI * 2; tree(Math.cos(an2) * 5.5, Math.sin(an2) * 5.5, 1.2 + R() * 0.5, i % 4); }
    // trunks
    trees.forEach(function (t) { if (Math.hypot(t[0], t[2]) > 52) return; var s = t[3], hgt = t[4] === 1 ? 2.6 : 1.7; statics.lathe(t[0], t[1] - 0.1, t[2], [[0.2 * s, 0], [0.12 * s, 0.22 * s], [0.085 * s, 1.0 * s], [0.05 * s, hgt * s], [0, hgt * s]], t[4] === 3 ? C.pale : C.wood2, 1, 8); });
    var props = solid(statics);

    // two crowns: round and pine, each a cloud of leaves; a light one for far away
    function crown(pine, n, size) {
      var d = [], r = K.rng(pine ? 31 : 57), k;
      for (k = 0; k < n; k++) {
        var x, y, z, l;
        if (pine) { var hh = Math.pow(r(), 0.8), tier = Math.floor(hh * 7) / 7, rd = (1 - tier) * 0.78 * (0.55 + 0.45 * Math.sqrt(r())) + 0.03, an = r() * 6.283; x = Math.cos(an) * rd; z = Math.sin(an) * rd; y = 0.62 + tier * 2.45 + (0.78 * (1 - tier) - rd) * 0.42; }
        else { var c = [[0, 2.0, 0, 0.82], [0.52, 1.72, 0.2, 0.56], [-0.5, 1.78, -0.16, 0.58], [0.06, 1.66, -0.5, 0.52], [-0.14, 1.62, 0.5, 0.52], [0.16, 2.48, 0.05, 0.5]][Math.floor(r() * 6)], u = r() * 2 - 1, an3 = r() * 6.283, w = Math.sqrt(1 - u * u), rr2 = c[3] * (0.72 + 0.28 * Math.pow(r(), 0.4)); x = c[0] + Math.cos(an3) * w * rr2; y = c[1] + u * rr2; z = c[2] + Math.sin(an3) * w * rr2; }
        var sz = size * (0.7 + 0.6 * r()), seed = r();
        [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(function (v) { d.push(v[0], v[1], seed, 0, x, y, z, sz); });
      }
      return new Float32Array(d);
    }
    var near = [], far = []; trees.forEach(function (t) { (Math.hypot(t[0], t[2]) < 38 ? near : far).push(t); });
    var crowns = [];
    [[near, 0, q ? 900 : 520, 0.19], [near, 1, q ? 900 : 520, 0.17], [far, 0, 104, 0.35], [far, 1, 104, 0.31]].forEach(function (g) {
      var list = g[0].filter(function (t) { return (t[4] === 1 ? 1 : 0) === g[1]; }), d = crown(g[1], g[2], g[3]), ins = [];
      list.forEach(function (t) { ins.push(t[0], t[1], t[2], t[3], g[1] ? 1.7 : 1.95, t[5], R(), t[4]); }); if (!list.length) return;
      crowns.push({ near: g[0] === near, n: g[2] * 6, c: list.length, v: vao(function () { buf(d); attr(0, 4, 8, 0); attr(1, 4, 8, 4); buf(new Float32Array(ins)); attr(2, 4, 8, 0, 1); attr(3, 4, 8, 4, 1); }) });
    });

    // ---------- grass, in patches along the trail ----------
    var tuft = []; for (i = 0; i < 6; i++) { var L = [[-1, 0], [1, 0], [-0.8, 0.45], [0.8, 0.45], [-0.5, 0.8], [0.5, 0.8], [0, 1]]; [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]].forEach(function (t) { t.forEach(function (j) { tuft.push(L[j][0], L[j][1], 0, i); }); }); }
    var tuftB = buf(new Float32Array(tuft)), patches = [], PN = 36, per = q ? 2400 : 1000, keep = [];
    // where no grass grows: under the props
    [[0, HOME.x, HOME.z, 1.75], [0, HOME.x + 0.2, HOME.z + 2.5, 1.05], [2, 0.62, 0.95, 0.36], [NIGHT, 0, 0, 1.5], [4, 2.35, -1.5, 0.75], [DUSK, 2.6, -2.0, 1.75], [DUSK, 4.28, -2.12, 0.5]].forEach(function (k) { var p = at(k[0], k[1], k[2]); keep.push([p[0], p[1], k[3]]); });
    var bl3 = at(3, 0.2, 0.55), bf = FR[3], dr = at(DUSK, DOOR.x, DOOR.z), df = FR[DUSK];
    for (i = 0; i < PN; i++) {
      var ins2 = [], f = K.frame((i + 0.5) / PN), tries = 0; while (ins2.length < per * 8 && tries++ < per * 3) {
        var s = (i + R()) / PN, fr = K.frame(s), lat = (R() + R() - 1) * 9.5; lat += lat < 0 ? -0.4 : 0.4; var gx = fr.p[0] + fr.N[0] * lat, gz = fr.p[1] + fr.N[1] * lat, dT = K.distTrail(gx, gz);
        if (dT < 0.62 + R() * 0.5) continue; var no = keep.some(function (k) { return Math.hypot(gx - k[0], gz - k[1]) < k[2]; }); if (no) continue;
        var bx = (gx - bl3[0]) * bf.T[0] + (gz - bl3[1]) * bf.T[1], bz = (gx - bl3[0]) * bf.N[0] + (gz - bl3[1]) * bf.N[1]; if (Math.abs(bx) < 0.95 && Math.abs(bz) < 1.4) continue;
        if (Math.abs((gx - dr[0]) * df.T[0] + (gz - dr[1]) * df.T[1]) < 5.6 && (gx - dr[0]) * df.N[0] + (gz - dr[1]) * df.N[1] < 0.12) continue;
        var fl = R() < 0.05 && dT > 1 ? 1 + Math.floor(R() * 3) : 0; ins2.push(gx, ground(gx, gz) - 0.01, gz, 0, R() * 6.28, (0.13 + 0.15 * smooth(0.7, 3.5, dT)) * (0.75 + R() * 0.5) + (fl ? 0.08 : 0), R(), fl);
      }
      patches.push({ x: f.p[0], z: f.p[1], c: ins2.length / 8, v: vao((function (d) { return function () { gl.bindBuffer(gl.ARRAY_BUFFER, tuftB); attr(0, 4, 4, 0); buf(new Float32Array(d)); attr(1, 4, 8, 0, 1); attr(2, 4, 8, 4, 1); }; })(ins2)) });
    }

    // ---------- small things ----------
    var ball = new K.Build(); ball.ball(0, 0, 0, 0.115, hex('#d8d24a'), 7, 24); ball = solid(ball);
    var phoneB = new K.Build(), pw = 0.72, ph = 1.45; // drawn as a real phone: a slab with eased edges, and its screen
    (function () {
      var o = [], r = 0.115, W = pw / 2 + 0.03, H = ph / 2 + 0.03, D = 0.036, e = 0.012; [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(function (c) { for (var i = 0; i <= 8; i++) { var a = (c[2] + i / 8) * PI / 2, x = Math.cos(a), y = Math.sin(a); o.push([c[0] * (W - r) + x * r, c[1] * (H - r) + y * r, x, y]); } });
      function q(p, z, k) { return [p[0] - p[2] * k, p[1] - p[3] * k, z]; }
      for (var i = 0; i < o.length; i++) { var a = o[i], b = o[(i + 1) % o.length], sd = [a[2] + b[2], a[3] + b[3], 0]; [1, -1].forEach(function (s) { phoneB.tri([0, 0, s * D], q(a, s * D, e), q(b, s * D, e), [0, 0, s], C.ink, 2); phoneB.quad(q(a, s * D, e), q(b, s * D, e), q(b, s * (D - e), 0), q(a, s * (D - e), 0), K.norm([sd[0], sd[1], s * 1.4]), C.steel, 2); }); phoneB.quad(q(a, D - e, 0), q(b, D - e, 0), q(b, e - D, 0), q(a, e - D, 0), K.norm(sd), C.ink, 2); }
      [[pw / 2 + 0.034, 0.24, 0.2], [-pw / 2 - 0.034, 0.34, 0.12], [-pw / 2 - 0.034, 0.18, 0.12]].forEach(function (b) { phoneB.box(b[0], b[1], 0, 0.012, b[2], 0.028, C.steel, 2, 0.004); });
    })();
    phoneB = solid(phoneB);
    var glass = new K.Build(); (function () { // a rounded screen; its colour carries the place in the picture
      var r = 0.09, pts = [[0, 0]]; [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(function (c) { for (var i = 0; i <= 6; i++) { var a = (c[2] + i / 6) * PI / 2; pts.push([c[0] * (pw / 2 - r) + Math.cos(a) * r, c[1] * (ph / 2 - r) + Math.sin(a) * r]); } });
      function v(p) { glass.push([p[0], p[1], 0.0375], [0, 0, 1], [p[0] / pw + 0.5, 0.5 - p[1] / ph, 0], 6, 0); } for (var i = 1; i < pts.length; i++) { v(pts[0]); v(pts[i]); v(pts[i === pts.length - 1 ? 1 : i + 1]); }
    })(); glass = solid(glass);
    // rope and strap: a unit of each, stretched between two points
    function cord(col) { var b = new K.Build(); b.lathe(0, 0, 0, [[1, -0.02], [1, 1.02]], col, 7, 12); return solid(b); }
    var rope = cord(C.rope), strap = cord(C.lav2), knot = new K.Build(); knot.egg(0, 0, 0, 0.085, [1.1, 0.9, 0.9], C.rope, 7, 18); knot = solid(knot);
    var flag = new K.Build(); flag.box(0, -0.19, 0, 0.16, 0.34, 0.02, C.red, 7, 0.006); flag.lathe(0, -0.05, 0, [[0, 0], [0.062, 0], [0.062, 0.1], [0, 0.1]], C.red, 7, 16); flag = solid(flag);
    // his person, out for a run
    var runner = new K.Person(), RP = {}; Object.keys(runner.parts).forEach(function (k) { RP[k] = solid(runner.parts[k]); }); runner.parts = null;
    // wings: birds, butterflies, leaves
    var FL = { n: 0, max: 44, d: new Float32Array(44 * 8), b: gl.createBuffer() };
    FL.v = vao(function () { var g = []; [-1, 1].forEach(function (s) { [[0, -1], [0, 1], [s, 1], [0, -1], [s, 1], [s, -1]].forEach(function (q) { g.push(q[0], 0, q[1]); }); }); buf(new Float32Array(g)); attr(0, 3, 3, 0); gl.bindBuffer(gl.ARRAY_BUFFER, FL.b); gl.bufferData(gl.ARRAY_BUFFER, FL.d.byteLength, gl.DYNAMIC_DRAW); attr(1, 4, 8, 0, 1); attr(2, 4, 8, 4, 1); });
    var motes = [], mr = K.rng(9); for (i = 0; i < 90; i++) motes.push(mr(), mr(), mr(), mr());
    var moteV = vao(function () { buf(new Float32Array(motes)); attr(0, 4, 4, 0); });
    var empty = gl.createVertexArray();

    // ---------- pictures ----------
    function tex(w, h, internal, fmt, type, data, filter, wrap) { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, fmt, type, data); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p, filter || gl.LINEAR); }); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(function (p) { gl.texParameteri(gl.TEXTURE_2D, p, wrap || gl.CLAMP_TO_EDGE); }); return t; }
    var td = new Uint8Array(K.TS * K.TS); for (i = 0; i < td.length; i++) td[i] = clamp(K.trailDist[i] / 8 * 255, 0, 255);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); var trailT = tex(K.TS, K.TS, gl.R8, gl.RED, gl.UNSIGNED_BYTE, td);
    var blank = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([24, 26, 40, 255]));
    PHONES.forEach(function (p) { p.t = null; });
    function picture(p) { if (p.t !== null) return; p.t = blank; var im = new Image(); im.decoding = 'async'; im.onload = function () { var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); p.t = t; dirty = true; }; im.src = '/media/' + p.src; }
    // a clip plays on its phone only while it's in view, and never when the page is still
    function clip(p) {
      var on = Math.abs(pos - p.i) < 0.45 && !still && !document.hidden && !api.asleep, v = p.v;
      if (!v && Math.abs(pos - p.i) < 0.9 && !still) { v = p.v = document.createElement('video'); v.muted = true; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.src = '/media/' + p.clip; }
      if (!v) return; if (on && v.paused) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } else if (!on && !v.paused) v.pause();
      if (on && v.readyState > 1 && v.currentTime !== p.at) { p.at = v.currentTime; if (!p.vt) p.vt = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([24, 26, 40, 255])); gl.bindTexture(gl.TEXTURE_2D, p.vt); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, v); p.live = true; }
    }
    // the shadow map
    var SS = q ? 2048 : 1024, shT = gl.createTexture(), shF = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, shT); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SS, SS);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shT, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    // ---------- the dogs ----------
    var hound = null, scout = new Dog('tan', 1), pals = [new Dog('coat_cream', 0.92), new Dog('coat_black_tan', 1.04), new Dog('coat_chocolate', 0.62)];
    scout.collar = hex('#7d6ad0'); pals[0].collar = hex('#5a9ec9'); pals[1].collar = hex('#c9654f'); pals[2].collar = hex('#6fae83');
    var BED = [HOME.x + 0.42, HOME.z + 2.62], waking = !opt.still && (!opt.manual || opt.wake) ? 0 : 99; // seconds since he began to wake; 99: up already
    (function () { var up = waking > 9, p = up ? at(0, 0.0, 0.35) : at(0, BED[0], BED[1]); scout.x = p[0]; scout.z = p[1]; scout.yaw = K.faceYaw(0, up ? -0.1 : -0.75); scout.toward(up ? POSE.sit : POSE.sleep, 1); })();
    // Scout travels small: undo what tools/site-world/pack-hound.mjs did
    function unpack(ab) {
      var u = new Uint8Array(ab), h = new DataView(ab), n = h.getUint32(0, true), fur = h.getUint32(4, true), hard = h.getUint32(8, true), t = fur + hard, P = new Int16Array(n * 4), B = new Uint8Array(n * 20), I = new Uint16Array(t), o = 16, c, i, w;
      for (c = 0; c < 3; c++) { for (w = 0, i = 0; i < n; i++) { var z = u[o + i] | u[o + n + i] << 8; w = (w + ((z >>> 1) ^ -(z & 1))) << 16 >> 16; P[i * 4 + c] = w; } o += n * 2; }
      for (c = 0; c < 18; c++) { for (w = 0, i = 0; i < n; i++) { w = (w + u[o + i]) & 255; B[i * 20 + c] = w; } o += n; }
      for (w = 0, i = 0; i < t; i++) { var v = w - (u[o + i] | u[o + t + i] << 8); I[i] = v; if (v === w) w++; }
      return { fur: fur, hard: hard, P: P, B: B, I: I };
    }
    fetch(HERE + 'hound.pack').then(function (r) { if (!r.ok) throw 0; return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(unpack).then(function (h) {
      hound = { fur: h.fur, hard: h.hard, off: h.fur * 2, v: vao(function () {
        buf(h.P); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, true, 8, 0);
        buf(h.B); var A = function (l, c, t, nm, o) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, t, nm, 20, o); };
        A(1, 2, gl.UNSIGNED_BYTE, true, 0); A(2, 3, gl.BYTE, true, 2); gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, 20, 6); A(4, 4, gl.UNSIGNED_BYTE, true, 10); A(5, 3, gl.UNSIGNED_BYTE, true, 14);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, h.I, gl.STATIC_DRAW);
      }) };
      ready = true; dirty = true; canvas.classList.add('on'); if (opt.onready) opt.onready();
    }).catch(function () { api.dead = true; if (opt.onfail) opt.onfail(); });

    // ---------- where we are ----------
    var ready = false, dirty = true, still = !!opt.still, want = 0, pos = 0, T = 0, last = 0, ptr = null, px = 0, py = 0, petT = -9, throwT = -9, ballP = null, ballOn = 0, arc = 0.05, frames = 0, slow = 0, crawl = 0, scale = 1, W2 = 0, H2 = 0, eye = [0, 0, 0], narrow = 0, moonA = 0, intro = waking < 9 ? 1 : 0, level = 0, levelT = -9, barks = 0, barkT = 0, ends = null, pan = 0, shoot = null, shootT = 4;
    var api = {
      dead: false, opt: opt, dogs: function () { return [scout].concat(pals); }, person: function () { return runner; },
      scroll: function (v) { v = clamp(v, 0, STOPS - 1); if (v !== want) { want = v; dirty = true; } },
      jump: function (v) { want = pos = clamp(v, 0, STOPS - 1); if (v > 0.1 || still) { waking = 99; intro = 0; settle(); } },
      pointer: function (x, y) { ptr = x === null ? null : [x, y]; },
      pet: function () { if (still) return; petT = T; if (waking < 1.2) waking = 1.2; if (opt.onsay) opt.onsay('yip'); scout.hopV = 3.1; scout.tiltTo = Math.random() < 0.5 ? 0.26 : -0.26; },
      fetch: function () { throwT = T; dirty = true; },
      nudge: function (l) { level = l; levelT = T; bark(l + 1); dirty = true; }, bark: function (n) { bark(n || 1); },
      coat: function (c) { if (COATS[c]) { scout.coat = c; dirty = true; } },
      still: function (v) { still = v; dirty = true; if (v) settle(); },
      frame: function (dt) { tick(dt || 0.016); draw(); }, tick: function (dt) { tick(dt); },
      info: function () { return { ready: ready, pos: pos, scale: scale, head: scout.headAt && project(scout.headAt), dog: [scout.x, scout.z, scout.v] }; },
      bed: function () { still = false; want = pos = 0; waking = 0; intro = 1; pan = 0; scout.x = at(0, BED[0], BED[1])[0]; scout.z = at(0, BED[0], BED[1])[1]; scout.yaw = K.faceYaw(0, -0.75); for (var k = 0; k < 40; k++) { tick(0.001); scout.toward(POSE.sleep, 0.5); } still = !!opt.still; }, // his first moment, for tools/site-world
      settle: function () { settle(); }, T: function () { return T; },
      shot: function (type, k) { draw(); return canvas.toDataURL(type || 'image/jpeg', k || 0.9); },
    };
    var VP = null;
    function bark(n) { if (still) return; barks = n; barkT = 0; }
    function project(p) { if (!VP) return null; var x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; return w > 0 ? [x / w, y / w] : null; }

    // Scroll 2.4 is most of the way through the walk from the third stop to the
    // fourth: he waits near each stop and walks between them.
    function trailAt(v) { var i = Math.min(Math.floor(v), STOPS - 2), t = v - i; return (i + smooth(0.2, 0.8, t)) / LEGS; }
    function settle() { for (var k = 0; k < 70; k++) tick(0.05, true); dirty = true; }

    // what he does at each stop: where, which way he faces, how he sits
    function act(i, t, dt) {
      var p, y;
      if (i === 0) {
        if (waking < 9) { // asleep, an eye open, a long stretch, then up
          waking += dt; p = at(0, BED[0], BED[1]);
          if (waking < 1.2) return ['sleep', 0]; if (waking < 1.9) return ['lie', 0.3]; if (waking < 3.3) { scout.go(p[0], p[1], dt, 2, K.faceYaw(0, -0.5)); return ['stretch', 0.8]; } waking = 99;
        }
        p = at(0, 0.02, 0.35); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(0, -0.12)) || scout.v < 0.2) return ['sit', 0.75]; return ['stand', 0.8];
      }
      if (i === 1) { // laps in front of the word, so he's never lost behind it, and she's a stride behind
        p = lap(t * 0.95, narrow ? 1.2 : 2.1, 0.85); if (still) p = at(1, narrow ? 0.35 : 1.0, 0.75);
        scout.go(p[0], p[1], dt, 6.5, still ? K.faceYaw(1, 1.05) : undefined); return ['stand', 0.55];
      }
      if (i === 2) { p = at(2, -0.45, 0.62); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(2, 0.5)) || scout.v < 0.2) return ['sit', 0.25]; return ['stand', 0.7]; }
      if (i === 3) return ['tug', 0.9];
      if (i === 4) return play(t, dt);
      if (i === DUSK) { // at the door: the harder you ask him to, the harder he asks you
        p = at(DUSK, narrow ? 1.86 : 1.72, 0.25); y = K.faceYaw(DUSK, -0.1);
        if (level === 2 && !still) { var z = (T - levelT) % 6.5; if (z > 4.4) { var za = (z - 4.4) * 3.1; p = at(DUSK, (narrow ? 1.86 : 1.72) + Math.sin(za) * 0.75, 0.25 + 0.55 - Math.cos(za) * 0.55); y = undefined; } }
        var there = scout.go(p[0], p[1], dt, 9, y) || scout.v < 0.2;
        if (!still && there && !barks && (barkT += dt) > [99, 3.2, 1.5][level]) bark(level + 1);
        if (level === 2 && !still && there && scout.hop === 0 && Math.sin(T * 5) > 0.97) scout.hopV = 2.5;
        if (!there) return ['stand', 1]; return [level ? 'bark' : 'sit', [0.35, 0.8, 1][level]];
      }
      if (i === NIGHT) { p = at(NIGHT, 0.05, 0.05); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(NIGHT, 1.05)) || scout.v < 0.2) { var c = (t * 0.085) % 1, h = c > 0.62 && c < 0.86 && !still; if (h && !howling && opt.onsay) opt.onsay('howl'); howling = h; return [h ? 'howl' : 'sit', 0.15]; } return ['stand', 0.5]; }
      p = at(0, BED[0], BED[1]); if (scout.go(p[0], p[1], dt, 9, K.faceYaw(0, -0.75)) || scout.v < 0.2) return [T - petT < 5 ? 'lie' : 'sleep', T - petT < 5 ? 0.7 : 0]; return ['stand', 0.6];
    }
    var howling = false;
    function lap(a, rx, rz) { return at(1, (narrow ? -0.25 : 0.55) + Math.cos(a) * rx, 0.55 - Math.sin(a) * rz); }
    // tug of war: him against the black and tan, a cream friend shouting and the pup getting in the way
    function tug(dt, fast) {
      var th = mix(0.2, 1.02, narrow), c = still ? 0.12 : 0.2 * Math.sin(T * 0.62) + 0.13 * Math.sin(T * 1.7 + 1) + 0.03 * Math.sin(T * 9), d = 1.42;
      function spot(s) { return at(3, 0.2 + Math.cos(th) * (s * d + c), 0.55 - Math.sin(th) * (s * d + c)); }
      [[scout, 1], [pals[1], -1]].forEach(function (g) {
        var D = g[0], p = spot(g[1]), dx = p[0] - D.x, dz = p[1] - D.z, far = Math.hypot(dx, dz), face = K.faceYaw(3, g[1] > 0 ? -PI / 2 - th : PI / 2 - th);
        if (far > 0.7 && D === scout && !fast) { D.go(p[0], p[1], dt, 9); D.held = 0; return; }
        var k = fast ? 0.5 : damp(7, dt); D.x += dx * k; D.z += dz * k; var a = face - D.yaw; a -= 2 * PI * Math.floor((a + PI) / (2 * PI)); D.yaw += a * k; D.v *= 0.8; D.turn = far * 30; D.held = Math.min(1, (D.held || 0) + dt * 3 + (fast ? 1 : 0));
      });
      ends = scout.held > 0.5 && scout.headAt && pals[1].headAt ? [mouth(scout), mouth(pals[1])] : null;
    }
    function mouth(g) { var h = g.headAt; return [h[0] - Math.sin(g.yaw) * 0.07, h[1] - 0.075 * g.size, h[2] - Math.cos(g.yaw) * 0.07]; }
    // fetch: the ball goes up and over, he runs it down, brings it back
    var F = { s: 'wait', t: 0, to: [0, 0], from: [0, 0, 0], side: 1 };
    function play(t, dt) {
      var home = at(4, narrow ? 0 : -0.2, 1.05), my = K.faceYaw(4, -0.2), arr; F.t += dt; ballOn = 1;
      if (F.s === 'wait') { arr = scout.go(home[0], home[1], dt, 8, my); ballP = null; if (still) { var b0 = at(4, 0.65, 1.7); ballP = [b0[0], ground(b0[0], b0[1]) + 0.115, b0[1]]; } if ((arr && F.t > 1.5 && !still) || (T - throwT < 0.1 && F.t > 0.3)) { F.s = 'fly'; F.t = 0; F.side = -F.side; var w = narrow ? 1.9 : F.side > 0 ? 2.5 : 1.5; F.to = at(4, F.side * w * (0.8 + Math.random() * 0.25), /* short to the left: the words are there */ -0.35 + Math.random() * 0.7); var st0 = at(4, -0.3, 5.2); F.from = [st0[0], 1.5, st0[1]]; } return [arr || scout.v < 0.2 ? 'bow' : 'stand', 1]; }
      var gy = ground(F.to[0], F.to[1]) + 0.115;
      if (F.s === 'fly') { var u = clamp(F.t / 1.25, 0, 1), e = clamp((F.t - 1.25) / 0.5, 0, 1); ballP = [mix(F.from[0], F.to[0], u), mix(F.from[1], gy, u) + Math.sin(u * PI) * 1.9 + Math.sin(e * PI) * 0.32, mix(F.from[2], F.to[1], u)]; if (F.t > 0.45) scout.go(F.to[0], F.to[1], dt, 7.5); if (F.t > 1.1 && Math.hypot(scout.x - F.to[0], scout.z - F.to[1]) < 0.62) { F.s = 'back'; F.t = 0; } return ['stand', 1]; }
      if (F.s === 'back') { if (F.t > 0.25) scout.go(home[0], home[1], dt, 5.2); if (scout.headAt) { var fy = scout.yaw, hd = scout.headAt; ballP = F.t < 0.25 ? ballP : [hd[0] + Math.sin(fy) * 0.03, hd[1] - 0.1, hd[2] + Math.cos(fy) * 0.03]; } if (Math.hypot(scout.x - home[0], scout.z - home[1]) < 0.3) { F.s = 'wait'; F.t = 0; } return [F.t < 0.3 ? 'eat' : 'stand', 1]; }
      return ['stand', 1];
    }

    function tick(dt, fast) {
      T += dt; ends = null; var d = want - pos; pos += d * damp(fast ? 9 : 5.2, dt); if (Math.abs(want - pos) < 0.0004) pos = want;
      px += ((ptr ? ptr[0] : 0) - px) * damp(3, dt); py += ((ptr ? ptr[1] : 0) - py) * damp(3, dt);
      var i = Math.round(pos), off = pos - i, here = Math.abs(off) < 0.24, A;
      ballOn = 0; if (want > 0.12 || pos > 0.12) { waking = 99; intro = Math.max(0, intro - dt * 1.6); } else intro = Math.min(intro, 1 - smooth(1.3, 4.6, waking > 9 ? 9 : waking)); if (waking > 9 && intro > 0) intro = Math.max(0, intro - dt * 0.42);
      if (barks && (barkT -= dt) <= 0) { scout.say = 1; barks--; barkT = barks ? 0.32 : 0; if (opt.onsay) opt.onsay('bark'); }
      if (here) A = act(i, T, dt);
      else { // on the way: a little ahead of the camera
        scout.held = 0;
        var s = trailAt(pos + (want > pos ? 0.01 : -0.01)), p = K.trail(s); scout.go(p[0], p[1], dt, 13); A = ['stand', 0.8]; if (F.s !== 'wait') { F.s = 'wait'; F.t = 0; }
      }
      var goal = here ? at(i % LEGS, 0, 0) : K.trail(trailAt(pos)); if (Math.hypot(scout.x - goal[0], scout.z - goal[1]) > 15) { var b2 = K.trail(trailAt(pos) - 0.02); scout.x = b2[0]; scout.z = b2[1]; }
      if (T - petT < 1.6) A[1] = 1; else if (T - petT < 1.8) scout.tiltTo = 0;
      if (i === 3 && here) tug(dt, fast);
      if (i === DUSK && here && T - petT > 2 && !still) scout.tiltTo = level ? 0 : Math.sin(T * 0.62) > 0.35 ? 0.24 : Math.sin(T * 0.62) < -0.75 ? -0.2 : 0;
      scout.toward(POSE[A[0]], fast ? 0.4 : damp(A[0] === 'howl' ? 2.6 : A[0] === 'stretch' ? 3.2 : 4.2, dt)); scout.wag += (A[1] - scout.wag) * damp(3, dt);
      // what he looks at: you, unless something better is going on
      var look = null; if (A[0] === 'sit' || A[0] === 'bow' || A[0] === 'bark' || (A[0] === 'stand' && here && scout.v < 0.4) || A[0] === 'lie') { var e2 = eye; look = [e2[0] + FR[i % LEGS].T[0] * px * 3.4, e2[1] - py * 2.2, e2[2] + FR[i % LEGS].T[1] * px * 3.4]; }
      if (i === 0 && waking < 3.4) look = null;
      if (i === 2 && here) { var gl2 = (T * 0.16) % 1; if (gl2 < 0.45 || still) { var bw = at(2, 0.62, 0.95); look = [bw[0], ground(bw[0], bw[1]) + 0.1, bw[1]]; } }
      if (i === 3 && ends) look = pals[1].headAt;
      if (i === NIGHT && here && A[0] === 'sit') look = [scout.x + K.MOON[0] * 20, 7.5, scout.z + K.MOON[2] * 20];
      if (i === 4 && F.s === 'fly' && ballP) look = ballP;
      scout.solve(T, dt, look, still);
      if (Math.abs(pos - 3) < 0.72) pals.forEach(function (g, n) {
        if (!here || i !== 3) { if (n === 1) { var hp = at(3, 0.2 - Math.cos(mix(0.2, 1.02, narrow)) * 1.42, 0.55 + Math.sin(mix(0.2, 1.02, narrow)) * 1.42); g.x = hp[0]; g.z = hp[1]; g.yaw = K.faceYaw(3, PI / 2 - mix(0.2, 1.02, narrow)); g.held = 0; } }
        if (n === 1) { g.toward(POSE[ends || here ? 'tug' : 'stand'], fast ? 0.4 : damp(4, dt)); g.wag = 0.9; g.solve(T, dt, scout.headAt, still); return; }
        var w = [[-0.62, -1.35, 0.35, 'bark'], [], [2.55, 1.55, -1.0, 'bow']][n], nn = [[-1.0, -1.05, 0.55, 'bark'], [], [1.02, 0.75, -0.85, 'bow']][n], c = narrow > 0.5 ? nn : w, pp = at(3, c[0], c[1]);
        g.x = pp[0]; g.z = pp[1]; g.yaw = K.faceYaw(3, c[2]); g.v = 0; g.turn = 0; g.toward(POSE[c[3]], fast ? 0.4 : damp(4, dt)); g.wag = 1;
        if (!still) { if (n === 0 && g.say === 0 && Math.sin(T * 2.1) > 0.97) g.say = 1; if (n === 2 && g.hop === 0 && Math.sin(T * 1.7) > 0.985) g.hopV = 2.6; }
        g.solve(T, dt, n === 2 ? scout.headAt : pals[1].headAt, still);
      });
      if (Math.abs(pos - 1) < 0.8) { // she runs the same laps, a little wider, a little behind
        var ra = T * 0.95 - 0.78, a1 = lap(ra, narrow ? 1.35 : 2.45, 1.15), a2 = lap(ra + 0.02, narrow ? 1.35 : 2.45, 1.15); runner.x = a1[0]; runner.z = a1[1]; runner.yaw = Math.atan2(a2[0] - a1[0], a2[1] - a1[1]);
        if (still) { var sp2 = at(1, narrow ? -0.5 : -0.35, 0.1); runner.x = sp2[0]; runner.z = sp2[1]; runner.yaw = K.faceYaw(1, 1.05); runner.phase = 0.86; }
        runner.solve(T, still ? 0 : dt, Math.hypot(a2[0] - a1[0], a2[1] - a1[1]) / 0.02 * 0.95);
      }
      // now and then a star falls
      if (!still && pos > NIGHT - 0.6 && (shootT -= dt) < 0) { var sx0 = (Math.random() - 0.7) * 0.7, f6 = FR[Math.min(NIGHT, LEGS)], sy0 = 0.34 + Math.random() * 0.2, aim = function (x, y) { return K.norm([f6.T[0] * x - f6.N[0], y, f6.T[1] * x - f6.N[1]]); }; shoot = { t: 0, a: aim(sx0, sy0), b: aim(sx0 - 0.34, sy0 - 0.17) }; shootT = 6 + Math.random() * 7; }
      if (shoot && (shoot.t += dt * 1.5) > 1) shoot = null;
      arc += ((smooth(1.45, 2.35, pos) * 0.72 + 0.02 + (still ? 0 : 0.02 * Math.sin(T * 0.7))) - arc) * damp(2.4, dt);
      moonA = smooth(5.75, 6.1, pos) * (1 - smooth(6.35, 6.8, pos));
      var bx = 0; if (i === 4 && here && ballP && F.s === 'fly') bx = (ballP[0] - FR[4].p[0]) * FR[4].T[0] + (ballP[2] - FR[4].p[1]) * FR[4].T[1]; else if (i === 4 && here) bx = (scout.x - FR[4].p[0]) * FR[4].T[0] + (scout.z - FR[4].p[1]) * FR[4].T[1]; pan += (bx * 0.2 - pan) * damp(2.2, dt);
      PHONES.forEach(function (p) { if (Math.abs(pos - p.i) < 2.2) picture(p); if (p.clip) clip(p); });
    }

    // ---------- the camera ----------
    function camera(asp) {
      if (opt.cam) { eye = opt.cam.eye; return opt.cam; } // for tools/site-world only
      narrow = clamp((1.25 - asp) / 0.45, 0, 1); var i = clamp(Math.floor(pos), 0, STOPS - 2), t = pos - i, k = smooth(0.08, 0.92, t);
      function cam(n) { return K.mixA(CAM[n].w, CAM[n].n, narrow); }
      var a = cam(i), b = cam(i + 1), c = K.mixA(a, b, k), mid = Math.sin(clamp((t - 0.1) / 0.8, 0, 1) * PI), M = MOVES[i];
      var s = (i + smooth(0.14, 0.86, t)) / LEGS, f = K.frame(s), base = ground(f.p[0], f.p[1]);
      if (intro > 0 && i === 0) c = K.mixA(c, K.mixA(WAKE.w, WAKE.n, narrow), intro * intro * (3 - 2 * intro));
      // between stops, the leg's own move
      [0, 1, 2, 3, 4].forEach(function (n) { c[n] = mix(c[n], M[n] * (n === 2 && narrow ? 1.3 : n === 0 || n === 3 ? 1 - narrow * 0.7 : 1), mid * 0.72); }); c[6] += M[5] * mid; c[7] = mix(c[7], 0, mid * 0.75); c[8] = mix(c[8], narrow ? -0.12 : 0, mid * 0.75);
      c[2] *= 1 + 0.17 * narrow * (1 - smooth(0.46, 0.56, asp)) * smooth(0.4, 0.9, pos) * (1 - smooth(5.2, 5.8, pos)); // a tall phone: step back, so both ends of the rope are in
      // where the words take nearly half the screen (a tablet, a phone on its side), the scene moves over
      c[7] += 0.13 * (1 - narrow) * Math.max(clamp((1.66 - asp) / 0.3, 0, 1), canvas.clientHeight < 560 ? 1 : 0) * smooth(0.5, 0.95, pos) * (1 - smooth(5.1, 5.6, pos)) * (1 - mid);
      c[3] += pan; c[0] += pan * 0.35;
      var squat = narrow * smooth(0.48, 0.58, asp); c[8] -= 0.13 * squat; c[2] *= 1 + 0.07 * squat; c[8] -= 0.09 * (narrow - squat) * intro; // a phone with its browser bars showing: the words need more of the sky
      var drift = still ? 0 : 1, sx = px * 0.32 + Math.sin(T * 0.21) * 0.07 * drift, sy = py * 0.14 + Math.sin(T * 0.17 + 1) * 0.035 * drift;
      function P(x, y, z) { return [f.p[0] + f.T[0] * x + f.N[0] * z, base + y, f.p[1] + f.T[1] * x + f.N[1] * z]; }
      eye = P(c[0] + sx, c[1] - sy, c[2]); var g = ground(eye[0], eye[2]) + 0.35; if (eye[1] < g) eye[1] = g;
      return { eye: eye, at: P(c[3], c[4], c[5]), fov: c[6], ox: c[7], oy: c[8] };
    }

    // ---------- drawing ----------
    var cur = null;
    function use(n) { cur = PR[n]; gl.useProgram(cur.p); return cur.u; }
    function f1(n, v) { if (cur.u[n] !== undefined) gl.uniform1f(cur.u[n], v); }
    function f3(n, v) { if (cur.u[n] !== undefined) gl.uniform3f(cur.u[n], v[0], v[1], v[2]); }
    function m4(n, v) { if (cur.u[n] !== undefined) gl.uniformMatrix4fv(cur.u[n], false, v); }
    var I = trs([0, 0, 0]);
    function drawDog(g, shells, view) {
      gl.uniform4fv(cur.u.uB, g.u); m4('uM', g.m); f1('uScale', g.size); var c = COATS[g.coat]; f3('uCoat', c[0]); f3('uDark', c[1]); f3('uLight', c[2]); f3('uCollar', g.collar); f1('uMoonA', g === scout ? moonA : 0);
      f1('uShells', shells); f1('uFur', 0.034); gl.bindVertexArray(hound.v);
      if (shells > 1) { gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.drawElementsInstanced(gl.TRIANGLES, hound.fur, gl.UNSIGNED_SHORT, 0, shells); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); }
      f1('uShells', 1); gl.drawElements(gl.TRIANGLES, hound.hard + (shells > 1 ? 0 : hound.fur), gl.UNSIGNED_SHORT, shells > 1 ? hound.off : 0);
    }
    function pieces(depth, cam) { // everything solid that moves or fits the screen
      function one(g, m, s) { m4('uM', m); f1('uScale', s || 1); gl.bindVertexArray(g.v); gl.drawArrays(gl.TRIANGLES, 0, g.n); }
      W.forEach(function (w) {
        if (Math.abs(pos - w.i) > 1.3) return; var o = K.mixA(w.w, w.n, narrow), rise = smooth(0, 1, clamp(1.35 - Math.abs(pos - w.i) * 1.35, 0, 1)), p = at(w.i, o[0], o[1]);
        one(w.g, trs([p[0], ground(p[0], p[1]) - 0.03 - (1 - rise) * o[2] * 1.15, p[1]], K.faceYaw(w.i, 0), o[2]), o[2]);
      });
      if (Math.abs(pos - 2) < 1.3) { var rp = at(2, narrow ? 0 : 0.1, -0.95), rs = mix(1, 0.92, narrow); f1('uArc', arc); one(ring, trs([rp[0], ground(rp[0], rp[1]), rp[1]], K.faceYaw(2, 0), rs), rs); }
      if (Math.abs(pos - 4) < 1.4) { var wp = at(4, 2.35, -1.5), wy = K.faceYaw(4, -0.34); one(spin, trs([wp[0] + Math.sin(wy) * 0.86, ground(wp[0], wp[1]) + 1.62, wp[1] + Math.cos(wy) * 0.86], wy, 1, 0, still ? 0.4 : -T * 0.55)); }
      if (ballP && ballOn) one(ball, trs(ballP, T * 3, 1, T * 5));
      function span(g, a, b, r) { var d = K.sub(b, a), l = Math.hypot(d[0], d[1], d[2]) || 1e-4, y = [d[0] / l, d[1] / l, d[2] / l], x = K.norm(K.cross(Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], y)), z = K.cross(x, y); one(g, new Float32Array([x[0] * r, x[1] * r, x[2] * r, 0, y[0] * l, y[1] * l, y[2] * l, 0, z[0] * r, z[1] * r, z[2] * r, 0, a[0], a[1], a[2], 1]), r); }
      if (Math.abs(pos - 1) < 0.8) runner.out.forEach(function (o) { one(RP[o[0]], o[1]); });
      if (ends) { // the rope: straight when they pull, a little slack when they don't
        var A = ends[0], Z = ends[1], sag = still ? 0.03 : 0.035 + 0.03 * Math.sin(T * 2.3), was = A, n; for (n = 1; n <= 8; n++) { var u = n / 8, q = [mix(A[0], Z[0], u), mix(A[1], Z[1], u) - Math.sin(u * PI) * sag, mix(A[2], Z[2], u)]; span(rope, was, q, 0.042); was = q; }
        [[A, Z], [Z, A]].forEach(function (e) { var d = K.norm(K.sub(e[0], e[1])), s2 = K.norm([d[2], 0, -d[0]]), e1 = [e[0][0] + s2[0] * 0.13, e[0][1] - 0.03, e[0][2] + s2[2] * 0.13], e2 = [e1[0] + d[0] * 0.1 + s2[0] * 0.05, e1[1] - 0.34, e1[2] + d[2] * 0.1 + s2[2] * 0.05]; span(rope, e[0], e1, 0.042); span(rope, e1, e2, 0.042); one(knot, trs(e2)); });
        one(flag, trs([(A[0] + Z[0]) / 2, (A[1] + Z[1]) / 2 - sag, (A[2] + Z[2]) / 2], K.faceYaw(3, 0) + (still ? 0 : Math.sin(T * 3) * 0.2)));
      }
      if (Math.round(pos) === DUSK && scout.headAt && (level === 0 || still)) { // his lead, in his mouth
        var hd = mouth(scout), hy = scout.yaw + scout.hy, rx = Math.cos(hy), rz = -Math.sin(hy), fx = Math.sin(hy), fz = Math.cos(hy), sw = still ? 0 : Math.sin(T * 1.6) * 0.02, L = [[-0.3, -0.7, -0.1], [-0.33, -0.46, -0.08], [-0.24, -0.2, -0.03], [-0.09, -0.05, 0], [0.06, -0.04, 0], [0.19, -0.16, -0.02], [0.27, -0.42, -0.04], [0.21, -0.66, -0.02], [0.08, -0.72, 0], [0.0, -0.6, 0.02]], pts = [];
        for (var li = 0; li < L.length - 1; li++) for (var lq = 0; lq < 4; lq++) { // through the points in a curve
          var P0 = L[Math.max(li - 1, 0)], P1 = L[li], P2 = L[li + 1], P3 = L[Math.min(li + 2, L.length - 1)], lt = lq / 4, v3 = [0, 1, 2].map(function (n) { return 0.5 * (2 * P1[n] + (P2[n] - P0[n]) * lt + (2 * P0[n] - 5 * P1[n] + 4 * P2[n] - P3[n]) * lt * lt + (3 * P1[n] - P0[n] - 3 * P2[n] + P3[n]) * lt * lt * lt); }), x4 = v3[0] - sw * v3[1] * 3;
          pts.push([hd[0] + rx * x4 + fx * (v3[2] - 0.05), hd[1] + v3[1], hd[2] + rz * x4 + fz * (v3[2] - 0.05)]);
        }
        for (var j = 1; j < pts.length; j++) span(strap, pts[j - 1], pts[j], 0.021);
      }
    }
    function draw() {
      var dpr = Math.min(window.devicePixelRatio || 1, q ? 1.75 : 2) * scale, w = Math.max(1, Math.round(canvas.clientWidth * dpr)), hh = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (w !== W2 || hh !== H2) { canvas.width = W2 = w; canvas.height = H2 = hh; }
      var cam = camera(w / hh), Lt = K.lightAt(pos), V = K.lookAt(cam.eye, cam.at), Pm = K.persp(cam.fov, w / hh, 0.25, 260, cam.ox, cam.oy); VP = mul(Pm, V);
      var rt = [V[0], V[4], V[8]], up = [V[1], V[5], V[9]], fw = [-V[2], -V[6], -V[10]], windF = FR[Math.round(pos) % LEGS].T, wind = [windF[0] * 0.8, 0, windF[1] * 0.8]; if (still) wind = [wind[0] * 0.5, 0, wind[2] * 0.5];
      var tt = still ? 3 : T, foc = [cam.at[0], 0.6, cam.at[2]], half = 11, dogs = ready ? [scout].concat(Math.abs(pos - 3) < 0.72 ? pals : []) : [];
      // the shadow map, held steady by stepping in whole texels
      var LV = K.lookAt(addv(foc, Lt.dir, 40), foc), LP = K.ortho(half, 5, 80), SM = mul(LP, LV), tx = SM[12] * SS / 2, ty = SM[13] * SS / 2; LP[12] += (Math.round(tx) - tx) * 2 / SS; LP[13] += (Math.round(ty) - ty) * 2 / SS; SM = mul(LP, LV);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shF); gl.viewport(0, 0, SS, SS); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(false, false, false, false); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 4);
      use('solidD'); m4('uVP', SM); m4('uM', I); gl.bindVertexArray(props.v); gl.drawArrays(gl.TRIANGLES, 0, props.n); pieces(true, cam);
      if (dogs.length) { use('dogD'); m4('uVP', SM); gl.bindVertexArray(hound.v); dogs.forEach(function (g) { gl.uniform4fv(cur.u.uB, g.u); m4('uM', g.m); gl.drawElements(gl.TRIANGLES, hound.fur + hound.hard, gl.UNSIGNED_SHORT, 0); }); }
      use('leafD'); m4('uVP', SM); f3('uRt', [LV[0], LV[4], LV[8]]); f3('uUp', [LV[1], LV[5], LV[9]]); crowns.forEach(function (c) { if (!c.near) return; gl.bindVertexArray(c.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, c.n, c.c); });
      gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, hh); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shT); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, trailT); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, blank);
      var lp = at(0, HOME.x, HOME.z), ly = K.faceYaw(0, -0.16), lx = 0.92, lz = 1.55, lampP = [lp[0] + Math.cos(ly) * lx + Math.sin(ly) * lz, ground(lp[0], lp[1]) + 1.3, lp[1] - Math.sin(ly) * lx + Math.cos(ly) * lz], lampK = Lt.night * (pos > 6.4 || pos < 1 ? 1 : 0), dk = smooth(4.35, 4.8, pos) * (1 - smooth(5.45, 5.85, pos));
      if (dk > 0) { var dp = at(DUSK, DOOR.x + 0.38, DOOR.z + 0.55); lampP = [dp[0], ground(dp[0], dp[1]) + 2.45, dp[1]]; lampK = dk * 0.92; }
      function lights() {
        f3('uDir', Lt.dir); f3('uCol', Lt.col.map(function (v) { return v * Lt.pow; })); f3('uAmb', Lt.amb.map(function (v) { return v * Lt.am * 1.55; })); f3('uGnd', Lt.gnd.map(function (v) { return v * Lt.am; })); f3('uFog', Lt.fog); f3('uCam', cam.eye); f1('uFd', Lt.fd); f1('uEx', Lt.ex); f1('uNight', Lt.night); f1('uShOn', 1); f1('uShPx', 1 / SS); m4('uSM', SM); m4('uVP', VP); f1('uT', tt); f3('uWind', wind);
        f3('uLampP', lampP); f3('uLampC', [2.7 * lampK, 1.45 * lampK, 0.62 * lampK]); if (cur.u.uSh) gl.uniform1i(cur.u.uSh, 0); if (cur.u.uTrail) gl.uniform1i(cur.u.uTrail, 1); if (cur.u.uPic) gl.uniform1i(cur.u.uPic, 2);
      }
      use('solid'); lights(); f1('uGlow', lampK); f1('uArc', arc); m4('uM', I); f1('uScale', 1);
      gl.bindVertexArray(props.v); gl.drawArrays(gl.TRIANGLES, 0, props.n); pieces(false, cam); phones(cam, rt, up, fw, w / hh); m4('uM', I); f1('uScale', 1); gl.bindVertexArray(land.v); gl.drawArrays(gl.TRIANGLES, 0, land.n);
      if (dogs.length) { use('dog'); lights(); gl.enable(gl.CULL_FACE); dogs.forEach(function (g, n) { drawDog(g, Math.max(5, Math.round((n ? 8 : 15) * (q ? 1.15 : 0.7) * mix(0.7, 1, scale)))); }); gl.disable(gl.CULL_FACE); }
      use('grass'); lights(); var push = new Float32Array(16); dogs.forEach(function (g, n) { if (n < 4) { push[n * 4] = g.x; push[n * 4 + 1] = g.z; push[n * 4 + 2] = 0.72 * g.size; } }); gl.uniform4fv(cur.u.uPush, push);
      patches.forEach(function (p) { var dx = p.x - cam.eye[0], dz = p.z - cam.eye[2], d = Math.hypot(dx, dz); if (d > 26 || (d > 7 && (dx * fw[0] + dz * fw[2]) / d < 0.25)) return; gl.bindVertexArray(p.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, tuft.length / 4, Math.round(p.c * (d > 17 ? 0.55 : 1) * mix(0.55, 1, scale))); });
      use('leaf'); lights(); f3('uRt', rt); f3('uUp', up); gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); crowns.forEach(function (c) { gl.bindVertexArray(c.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, c.n, c.c); }); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      use('sky'); lights(); var tn = Math.tan(cam.fov * PI / 360); f3('uF', fw); f3('uX', rt); f3('uY', up); gl.uniform2f(cur.u.uTan, tn * w / hh, tn); gl.uniform2f(cur.u.uOff, -cam.ox, -cam.oy); f3('uTop', Lt.top); f3('uMid', Lt.mid); f3('uLow', Lt.low); f3('uMoon', K.MOON); f1('uMoonS', smooth(5.3, 5.8, pos)); gl.uniform4f(cur.u.uShoot, shoot ? shoot.a[0] : 0, shoot ? shoot.a[1] : 0, shoot ? shoot.a[2] : 0, shoot ? shoot.t : 0); f3('uShootB', shoot ? shoot.b : [0, 1, 0]); f1('uStar', still ? Lt.star * 0.8 : Lt.star); f3('uSunA', K.SUNRISE); f3('uSunB', K.SUNSET); f1('uSa', 1 - smooth(0.1, 0.8, pos)); f1('uSb', smooth(3.3, 3.9, pos) * (1 - smooth(4.1, 4.6, pos)));
      gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
      wings(); if (FL.n) { use('flap'); lights(); gl.bindBuffer(gl.ARRAY_BUFFER, FL.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, FL.d.subarray(0, FL.n * 8)); gl.bindVertexArray(FL.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, 12, FL.n); }
      use('mote'); m4('uVP', VP); f3('uCam', cam.eye); f3('uCtr', [cam.at[0], 0, cam.at[2]]); f1('uT', tt); f1('uPx', hh / tn / 2); f1('uNight', Lt.night); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.bindVertexArray(moteV); gl.drawArrays(gl.POINTS, 0, 90); gl.depthMask(true); gl.disable(gl.BLEND);
    }
    // birds by day, butterflies by the flowers, leaves at golden hour
    var flock = { i: 0, t: 6 }, lr = K.rng(21), LV2 = []; for (i = 0; i < 26; i++) LV2.push([lr(), lr(), lr(), lr()]);
    function wings() {
      FL.n = 0; function add(p, yaw, size, flap, roll, pitch, kind) { if (FL.n >= FL.max) return; FL.d.set([p[0], p[1], p[2], Math.floor(((yaw % 6.2832 + 6.2832) % 6.2832) * 100) + Math.min(size, 1.98) / 2, flap, roll, pitch, kind], FL.n++ * 8); }
      var tt = still ? 5 : T, n;
      var tf = still ? 6.5 : tt - flock.t; if (!still && (tf > 26 || tf < 0)) { flock.t = tt; flock.i = clamp(Math.round(pos), 0, 4); tf = 0; }
      if (pos < 4.7 && tf < 17) for (n = 0; n < 7; n++) { // a loose V, high over the hills
        var side = n % 2 ? 1 : -1, rank = Math.ceil(n / 2), fi = still ? clamp(Math.round(pos), 0, 4) : flock.i, x = -20 + tf * 2.9 - rank * 0.8 + side * rank * 0.75, w = at(fi, x, -14 - tf * 1.5 + rank * 0.8 + side * rank * 0.75), b = tt * 7 + n * 1.3, glide = smooth(0.2, 0.8, Math.sin(tt * 0.5 + n * 0.4));
        add([w[0], 10.2 + Math.sin(tt * 0.4 + n) * 0.25 + rank * 0.1 + tf * 0.06, w[1]], K.faceYaw(fi, 2.2), 0.6, mix(Math.sin(b) * 0.75 + 0.12, 0.2, glide), 0, -0.12, 0);
      }
      [[1, 1.9, 3.0, 1.15], [1, -1.2, 2.6, 1.4], [2, 1.35, 1.7, 1.1], [2, -1.35, 2.2, 1.45], [2, 0.3, -0.2, 1.4], [3, -1.6, 2.6, 1.3]].forEach(function (q, k) {
        var a = 1 - smooth(0.35, 0.7, Math.abs(pos - q[0])); if (a <= 0) return; var o = narrow ? 0.55 : 1, u = tt * 0.42 + k * 2.1, x2 = q[1] * o + Math.sin(u * 1.3) * 0.7 * o + Math.sin(u * 3.1) * 0.16, z2 = q[2] + Math.cos(u) * 0.6, w = at(q[0], x2, z2), dx = Math.cos(u * 1.3) * 0.91 * o, dz = -Math.sin(u) * 0.6;
        add([w[0], ground(w[0], w[1]) + q[3] - 0.5 * narrow + Math.sin(u * 2.3) * 0.26 + Math.sin(tt * 9 + k) * 0.02, w[1]], K.faceYaw(q[0], Math.atan2(dx, dz)), 0.17 * a, 0.45 + 0.7 * Math.sin(tt * 15 + k * 2), 0.2 * Math.sin(u * 2), 0.85, k % 2 ? 1.4 : 1);
      });
      var fall = smooth(3.45, 3.8, pos) * (1 - smooth(4.35, 4.7, pos)); if (fall > 0) LV2.forEach(function (q, k) {
        if (k > (narrow ? 14 : 25)) return; var v = (q[1] + tt * (0.05 + q[3] * 0.03)) % 1, x3 = (q[0] - 0.5) * 13 + v * 2.4 + Math.sin(tt * 0.9 + q[2] * 20) * 0.35, w = at(4, x3, q[2] * 9.5 - 4.6);
        add([w[0], ground(w[0], w[1]) + 0.03 + (1 - v) * 5.2, w[1]], q[3] * 6.28 + tt * (q[0] - 0.5) * 1.6, 0.27 * fall * smooth(0, 0.06, v) * (1 - smooth(0.95, 1, v)), 0.42, Math.sin(tt * (1.4 + q[0]) + q[1] * 9) * 1.1, tt * (0.8 + q[2]) + q[3] * 6, 2 + q[2] * 0.9);
      });
    }
    function phones(cam, rt, up, fw, asp) { // sized and placed by the screen, so they fit any window
      var tn = Math.tan(cam.fov * PI / 360), big = mix(0.55 * clamp((asp - 0.7) / 0.85, 0.72, 1), 0.27, narrow), D = 3.4, sc = big * 2 * D * tn / 1.52, wide = big * 1.04 / asp;
      PHONES.forEach(function (p) {
        var near2 = 1 - Math.abs(pos - p.i) * 2.1; if (near2 <= 0) return; var k = smooth(0, 0.7, near2), fl = still ? 0 : Math.sin(T * 0.9 + p.i) * 0.012;
        var x = 1 - wide / 2 - mix(0.055, 0.045, narrow) + (1 - k) * 0.7, y = mix(0.02, -0.4 - 0.07 * smooth(0.48, 0.58, asp), narrow) - (1 - k) * 0.5 + fl, a = (x - cam.ox) * tn * asp * D, b = (y - cam.oy) * tn * D;
        var c = [cam.eye[0] + fw[0] * D + rt[0] * a + up[0] * b, cam.eye[1] + fw[1] * D + rt[1] * a + up[1] * b, cam.eye[2] + fw[2] * D + rt[2] * a + up[2] * b];
        var m = mul(new Float32Array([rt[0], rt[1], rt[2], 0, up[0], up[1], up[2], 0, -fw[0], -fw[1], -fw[2], 0, c[0], c[1], c[2], 1]), trs([0, 0, 0], mix(-0.52, -0.4, narrow) + px * 0.16 + (1 - k) * 1.2 + (still ? 0 : Math.sin(T * 0.5 + p.i) * 0.04), sc, 0.02 - py * 0.05));
        m4('uM', m); f1('uScale', sc); gl.bindVertexArray(phoneB.v); gl.drawArrays(gl.TRIANGLES, 0, phoneB.n);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, p.live && !still ? p.vt : p.t || blank); gl.bindVertexArray(glass.v); gl.drawArrays(gl.TRIANGLES, 0, glass.n);
      });
    }

    // ---------- the clock ----------
    var lost = false, raf = 0; canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; canvas.classList.remove('on'); if (opt.onfail) opt.onfail(); });
    window.addEventListener('resize', function () { dirty = true; });
    function loop(now) {
      raf = requestAnimationFrame(loop); if (lost || !ready || document.hidden || opt.manual) { last = now; return; }
      var ms = now - last; if (ms < 15) return; last = now; var dt = Math.min(ms / 1000, 0.05);
      if (still) { if (!dirty) return; dirty = false; pos = want; for (var k = 0; k < 40; k++) tick(0.05, true); draw(); return; }
      if (api.asleep) return;
      tick(dt); draw();
      // too slow for smooth: soften the picture a step, and back up if there's room
      frames++; slow += ms; if (frames === 50) { var av = slow / 50; frames = 0; slow = 0; if (av > 27 && scale > 0.55) scale = Math.max(0.55, scale - 0.12); else if (av > 60 && ++crawl > 2 && opt.onslow) { opt.onslow(); crawl = 0; } else if (av < 17.6 && scale < 1) scale = Math.min(1, scale + 0.06); }
    }
    raf = requestAnimationFrame(loop);
    return api;
  }

  window.HoundWorld = { start: start, COATS: COATS };
})();
