// The 3D world behind the home page: a day in the life of Scout, the hound.
//
// No library and no build step: WebGL 2 drawn from this file, so it fits the
// site's Content-Security-Policy (scripts from here only) and stays small.
//
//   Scout      hound.pack, sculpted and tied to bones by tools/site-world/build-hound.mjs.
//              His paws are placed and the legs solved to reach them, so he
//              never slides; his fur is thin shells over the skin.
//   the trail  a loop with a stop per chapter of the page. Scrolling walks him
//              from one stop to the next while the sun crosses the sky.
//   the props  built here from boxes, tubes and the letters in letters.js.
//
// It is kind to the device: at most 60 frames a second and fewer when idle,
// sharpness that drops when a phone is slow, nothing drawn when the tab is
// hidden. With reduced motion (or Pause motion) it draws still pictures only.
// Without a fast WebGL 2, home.js leaves the painted sky from home.css.
(function () {
  'use strict';

  // ======================================================================
  // small maths
  // ======================================================================
  var PI = Math.PI, TAU = PI * 2;
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function mix(a, b, k) { return a + (b - a) * k; }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function mixA(a, b, k) { return a.map(function (v, i) { return v + (b[i] - v) * k; }); }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function addv(a, b, k) { k = k === undefined ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm(a) { var l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function wrapA(a) { return a - TAU * Math.floor((a + PI) / TAU); }
  function damp(k, dt) { return 1 - Math.exp(-k * dt); }
  function rng(s) { return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function hex(h) { var n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { return Math.pow(v / 255, 2.2); }); }

  // 4x4, column by column
  function mul(a, b) { var o = new Float32Array(16), c, r; for (c = 0; c < 4; c++) for (r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; }
  function lookAt(e, t) { var z = norm(sub(e, t)), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); }
  function persp(f, a, n, r, sx, sy) { var k = 1 / Math.tan(f * PI / 360); return new Float32Array([k / a, 0, 0, 0, 0, k, 0, 0, -sx, -sy, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]); }
  function ortho(s, n, r) { return new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (r - n), 0, 0, 0, -(r + n) / (r - n), 1]); }
  function trs(p, ry, s, rx, rz) {
    var c = Math.cos(ry || 0), q = Math.sin(ry || 0), m = new Float32Array([c, 0, -q, 0, 0, 1, 0, 0, q, 0, c, 0, 0, 0, 0, 1]);
    if (rx) { var a = Math.cos(rx), b = Math.sin(rx); m = mul(m, new Float32Array([1, 0, 0, 0, 0, a, b, 0, 0, -b, a, 0, 0, 0, 0, 1])); }
    if (rz) { var d = Math.cos(rz), e = Math.sin(rz); m = mul(m, new Float32Array([d, e, 0, 0, -e, d, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])); }
    s = s === undefined ? 1 : s; for (var i = 0; i < 12; i++) m[i] *= s;
    m[12] = p[0]; m[13] = p[1]; m[14] = p[2]; return m;
  }

  // 3x3 rotations for the bones, row by row
  function R3(rx, ry, rz) {
    var a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
    // yaw, then pitch, then roll
    return [c * e + d * b * f, -c * f + d * b * e, d * a, a * f, a * e, -b, -d * e + c * b * f, d * f + c * b * e, c * a];
  }
  function m3(a, b) { var o = [], r, c; for (r = 0; r < 3; r++) for (c = 0; c < 3; c++) o.push(a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]); return o; }
  function m3v(m, v) { return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]; }

  // ======================================================================
  // the trail: a loop with a stop per chapter
  // ======================================================================
  // Between chapters he walks a seventh of the loop; the last stop is home again.
  //   0 home at dawn  1 Move  2 Fast  3 Together  4 Play  5 the front door
  //   6 the moon  7 home, asleep
  var STOPS = 8, LEGS = STOPS - 1, DUSK = 5, NIGHT = 6, LOOP = [];
  (function () {
    for (var i = 0; i < 720; i++) {
      var a = PI / 2 + (i / 720) * TAU, r = 22 + 1.3 * Math.sin(a * 3 + 0.6) + 0.8 * Math.sin(a * 5 + 2);
      LOOP.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  })();
  function trail(s) {
    var f = (s - Math.floor(s)) * 720, i = Math.floor(f) % 720, a = LOOP[i], b = LOOP[(i + 1) % 720], k = f - Math.floor(f);
    return [mix(a[0], b[0], k), mix(a[1], b[1], k)];
  }
  function frame(s) { // T: the way he walks (screen right); N: toward the camera
    var a = trail(s - 0.004), b = trail(s + 0.004), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), p = trail(s);
    dx /= l; dz /= l; return { p: p, T: [dx, dz], N: [-dz, dx] };
  }
  var FR = []; for (var fi = 0; fi < STOPS; fi++) FR.push(frame(fi / LEGS));
  function at(i, x, z) { var f = FR[i]; return [f.p[0] + f.T[0] * x + f.N[0] * z, f.p[1] + f.T[1] * x + f.N[1] * z]; }
  function faceYaw(i, local) { // a turn about y, for local 0 = facing the camera, + = turned to screen right
    var f = FR[i], x = Math.sin(local), z = Math.cos(local); return Math.atan2(f.T[0] * x + f.N[0] * z, f.T[1] * x + f.N[1] * z);
  }

  var TS = 128, TSPAN = 76, trailDist = new Float32Array(TS * TS); // how far each spot is from the trail
  (function () {
    for (var j = 0; j < TS; j++) for (var i = 0; i < TS; i++) {
      var x = (i + 0.5) / TS * TSPAN - TSPAN / 2, z = (j + 0.5) / TS * TSPAN - TSPAN / 2, m = 1e9;
      for (var k = 0; k < 720; k += 3) { var d = (LOOP[k][0] - x) * (LOOP[k][0] - x) + (LOOP[k][1] - z) * (LOOP[k][1] - z); if (d < m) m = d; }
      trailDist[j * TS + i] = Math.sqrt(m);
    }
  })();
  function distTrail(x, z) {
    var u = clamp((x + TSPAN / 2) / TSPAN * TS - 0.5, 0, TS - 1.001), v = clamp((z + TSPAN / 2) / TSPAN * TS - 0.5, 0, TS - 1.001);
    var i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * TS + i;
    return mix(mix(trailDist[o], trailDist[o + 1], a), mix(trailDist[o + TS], trailDist[o + TS + 1], a), b);
  }

  function noise2(x, z) { return Math.sin(x * 0.61 + 1.3) * Math.cos(z * 0.53 + 0.4) + 0.5 * Math.sin(x * 1.27 + z * 0.9 + 2.1) + 0.3 * Math.cos(z * 1.9 - x * 1.1); }
  function ground(x, z) {
    var r = Math.hypot(x, z), a = Math.atan2(z, x);
    var h = noise2(x * 0.45, z * 0.45) * 0.09 * smooth(0.6, 3.2, r > 36 ? 9 : distTrail(x, z));
    var hills = smooth(31, 62, r);
    h += hills * (3.0 + 1.9 * Math.sin(a * 3 + 1) + 1.8 * Math.sin(a * 7 + 2.4) + 1.2 * noise2(x * 0.11, z * 0.11));
    h += smooth(66, 120, r) * (6 + 4 * Math.sin(a * 4 + 0.5) + 3.4 * Math.sin(a * 9 + 1.2) + 2 * Math.sin(a * 17));
    return h;
  }

  // ======================================================================
  // the light, by the time of day. One entry a stop.
  // Colours are muted on purpose: nothing on the page is pure white, and the
  // brightest sky sits well under it, so it's easy on the eyes.
  // sun: across (screen right), up, toward the camera, seen from that stop
  // ======================================================================
  var LIGHT = [
    { top: '#3b4470', mid: '#8d86ad', low: '#f0b99c', sun: [0.62, 0.17, -0.72], col: '#ffb98a', pow: 2.3, amb: '#8a90bd', gnd: '#6d6170', am: 0.92, fog: '#c9a5a6', fd: 0.0105, ex: 1.02, star: 0.35, night: 0.3 },
    { top: '#6d9bbd', mid: '#a9c6cf', low: '#ead9bd', sun: [-0.62, 0.55, 0.42], col: '#ffe9cf', pow: 2.5, amb: '#a5bfd2', gnd: '#7c7f5e', am: 0.72, fog: '#c6d3cd', fd: 0.0088, ex: 0.92, star: 0, night: 0 },
    { top: '#5f97bd', mid: '#9dc4d0', low: '#dfe2cc', sun: [-0.35, 0.86, 0.38], col: '#fff3e0', pow: 2.45, amb: '#a9c4d4', gnd: '#83845f', am: 0.72, fog: '#c3d5d2', fd: 0.0082, ex: 0.88, star: 0, night: 0 },
    { top: '#6893bc', mid: '#a9c0cb', low: '#ecd6b2', sun: [0.66, 0.52, 0.4], col: '#ffe4c0', pow: 2.55, amb: '#a4bad0', gnd: '#83795a', am: 0.7, fog: '#d0cfbf', fd: 0.0088, ex: 0.9, star: 0, night: 0 },
    { top: '#5a5f98', mid: '#c08fa3', low: '#f6b27c', sun: [0.72, 0.2, -0.42], col: '#ffa968', pow: 2.7, amb: '#9d92bd', gnd: '#7d6355', am: 0.74, fog: '#dda78f', fd: 0.0105, ex: 0.98, star: 0.05, night: 0.12 },
    { top: '#2f3a6b', mid: '#7a6f9c', low: '#e09a86', sun: [-0.42, 0.5, 0.62], col: '#c9b8e8', pow: 1.15, amb: '#7f83b8', gnd: '#5a5268', am: 0.78, fog: '#7f7196', fd: 0.0112, ex: 1.08, star: 0.3, night: 0.62 },
    { top: '#10142a', mid: '#252a52', low: '#574f86', sun: [0.42, 0.42, -0.72], col: '#b9c4ff', pow: 1.55, amb: '#5b639f', gnd: '#34364f', am: 0.66, fog: '#393c68', fd: 0.0125, ex: 1.12, star: 1, night: 1 },
    { top: '#0e1226', mid: '#1f2447', low: '#40406f', sun: [-0.5, 0.62, 0.3], col: '#a9b6f5', pow: 0.95, amb: '#4b5490', gnd: '#2c2e46', am: 0.62, fog: '#2c305a', fd: 0.013, ex: 1.12, star: 1, night: 1 },
  ];
  LIGHT.forEach(function (L, i) {
    ['top', 'mid', 'low', 'col', 'amb', 'gnd', 'fog'].forEach(function (k) { L[k] = hex(L[k]); });
    var f = FR[i], d = L.sun; L.dir = norm([f.T[0] * d[0] + f.N[0] * d[2], d[1], f.T[1] * d[0] + f.N[1] * d[2]]);
  });
  function lightAt(p) {
    var i = clamp(Math.floor(p), 0, STOPS - 2), k = smooth(0.12, 0.88, p - i), a = LIGHT[i], b = LIGHT[i + 1], o = {};
    for (var n in a) if (n !== 'sun') o[n] = typeof a[n] === 'number' ? mix(a[n], b[n], k) : mixA(a[n], b[n], k);
    o.dir = norm(o.dir);
    // golden hour to dusk the sun sets, and dusk to night the moon rises, so the light dips between
    if (i === 4 || i === DUSK) { var q = 1 - Math.sin(k * PI) * 0.75; o.pow *= q; o.dir = k < 0.5 ? norm([a.dir[0], a.dir[1] * (1 - 1.7 * k), a.dir[2]]) : norm(mixA([b.dir[0], 0.08, b.dir[2]], b.dir, (k - 0.5) * 2)); }
    return o;
  }
  // the moon hangs behind him at the night stop
  var MOON = (function () { var f = FR[NIGHT], x = 0.33, y = 0.165, z = -1; return norm([f.T[0] * x + f.N[0] * z, y, f.T[1] * x + f.N[1] * z]); })();
  // and the sun you see comes up behind the first stop and goes down behind the fifth
  function skyBody(i, x, y) { var f = FR[i]; return norm([f.T[0] * x - f.N[0], y, f.T[1] * x - f.N[1]]); }
  var SUNRISE = skyBody(0, 0.52, 0.075), SUNSET = skyBody(4, 0.45, 0.12);

  // ======================================================================
  // shaders
  // ======================================================================
  var HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n';
  var NOISE = [
    'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'float h31(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}',
    'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}',
    'float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}',
  ].join('\n');
  var LIT = [
    'uniform vec3 uDir,uCol,uAmb,uGnd,uFog,uCam,uLampP,uLampC;uniform float uFd,uEx,uNight,uShOn;uniform mat4 uSM;uniform sampler2DShadow uSh;uniform float uShPx;',
    'float shade(vec3 P,vec3 N){if(uShOn<.5)return 1.;vec4 q=uSM*vec4(P+N*.035,1.);vec3 c=q.xyz*.5+.5;vec2 e=abs(c.xy-.5);float edge=smoothstep(.5,.42,max(e.x,e.y));if(edge<=0.||c.z>1.)return 1.;',
    ' float s=0.;c.z-=.0012;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)s+=texture(uSh,vec3(c.xy+vec2(x,y)*uShPx*1.35,c.z));return mix(1.,s/9.,edge);}',
    'vec3 lamp(vec3 P,vec3 N){vec3 L=uLampP-P;float d=length(L);return uLampC*(max(dot(N,L/d),0.)*.8+.2)/(1.+d*d*.55);}',
    'vec3 lit(vec3 a,vec3 N,vec3 P,float ao,float wrap,float sh){float l=clamp((dot(N,uDir)+wrap)/(1.+wrap),0.,1.);vec3 amb=mix(uGnd,uAmb,N.y*.5+.5);return a*(uCol*l*sh+amb*ao+lamp(P,N));}',
    'vec3 fog(vec3 c,vec3 P){float d=length(P-uCam);float f=1.-exp(-pow(d*uFd,1.35));vec3 v=normalize(P-uCam);float g=pow(max(dot(v,uDir),0.),6.);return mix(c,uFog+uCol*g*.05,clamp(f,0.,1.));}',
    'vec3 tone(vec3 c){c*=uEx;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=mix(vec3(dot(c,vec3(.25,.62,.13))),c,.84);return pow(clamp(c,0.,1.),vec3(1./2.2));}',
  ].join('\n');
  var GROUND = [
    'vec3 meadow(vec2 p){float n=fbm(p*.16),m=vn(p*.9);vec3 a=vec3(.075,.112,.052),b=vec3(.14,.172,.08),c=vec3(.2,.178,.09);vec3 g=mix(a,b,smoothstep(.25,.7,n));g=mix(g,c,smoothstep(.56,.86,vn(p*.075+9.))*.55);return g*(.86+.28*m);}',
  ].join('\n');
  var SKIN = [
    'uniform vec4 uB[78];',
    'mat4x3 bone(uvec4 b,vec4 w){vec4 r0=vec4(0),r1=vec4(0),r2=vec4(0);for(int i=0;i<4;i++){int k=int(b[i])*3;r0+=uB[k]*w[i];r1+=uB[k+1]*w[i];r2+=uB[k+2]*w[i];}return transpose(mat3x4(r0,r1,r2));}',
  ].join('\n');

  var SH = {
    // ---- Scout and his friends. Instances are fur shells; one plain pass draws eyes, nose and collar.
    dog: [
      'layout(location=0)in vec3 aP;layout(location=1)in vec2 aM;layout(location=2)in vec4 aN;layout(location=3)in uvec4 aB;layout(location=4)in vec4 aW;layout(location=5)in vec3 aC;\n' + SKIN +
      'uniform mat4 uVP,uM;uniform float uShells,uFur,uT,uScale;uniform vec3 uWind;out vec3 vP,vN,vB;out vec3 vC;out float vH,vL,vAo;flat out int vMat;' +
      'void main(){mat4x3 S=bone(aB,aW);float h=uShells>1.?float(gl_InstanceID)/(uShells-1.):0.;vec3 b=aP*2.2;vMat=int(aM.x*255.+.5);float L=aM.y;vec3 p=S*vec4(b,1.);vec3 n=normalize(mat3(S)*aN.xyz);' +
      'vec3 lay=normalize(mat3(S)*vec3(aN.x*.4,-.55,-.75));vec3 g=normalize(n*(1.-.42*h)+lay*.5*h);' +
      'p+=g*h*L*uFur;vec4 w=uM*vec4(p,1.);w.xyz+=uWind*h*h*L*.018*(.6+.4*sin(uT*3.+w.x*4.+w.y*3.));vP=w.xyz;vN=mat3(uM)*n/uScale;vB=b;vC=aC;vH=h;vL=L;vAo=aN.w;gl_Position=uVP*w;}',
      'in vec3 vP,vN,vB;in vec3 vC;in float vH,vL,vAo;flat in int vMat;out vec4 o;uniform vec3 uCoat,uDark,uLight,uCollar;uniform float uMoonA,uShells;\n' + NOISE + LIT +
      'void main(){vec3 N=normalize(vN),V=normalize(uCam-vP);float sh=shade(vP,N);vec3 c;' +
      'if(vMat==0||vMat==7){' +
      ' float mott=vn(vB.xy*9.+vB.z*7.);vec3 a=mix(uCoat,uDark,vC.y*(.86+.14*mott));a=mix(a,uLight,smoothstep(.25,.75,vC.x+(mott-.5)*.22));a=mix(a,vec3(.17,.045,.05),vC.z);' +
      ' vec3 hq=(vB-vec3(0.,1.475,.71))/1.13;float hx=abs(hq.x);if(hq.z>.07&&hq.z<.36&&hx<.12&&vC.x>.3){float ly=mix(-.071,-.022,smoothstep(.27,.09,hq.z));float e=smoothstep(.0085,.004,abs(hq.y-ly))*smoothstep(.075,.1,hq.z);e=max(e,smoothstep(.0055,.002,hx)*smoothstep(-.08,-.06,hq.y)*step(hq.y,-.02)*step(.28,hq.z));a=mix(a,vec3(.035,.02,.018),e*.85);}if(vMat==7){N=normalize(N+V*1.4);a*=.94;}' +
      ' float al=1.;if(uShells>1.&&vH>0.){vec3 q=mat3(.80,.36,-.48,-.60,.48,-.64,0.,.80,.60)*vB*128.;q+=.35*sin(q.yzx*.7);vec3 id=floor(q);float r=h31(id);vec3 f=fract(q)-.5;float d=length(f)*1.35;float tip=.35+.65*r;float cut=vH/tip;if(cut>1.||vL<.04)discard;al=smoothstep(1.02,.72,d+cut*.62);if(al<.12)discard;a*=.86+.3*r;}' +
      ' float deep=mix(.62,1.08,vH);if(uShells<=1.)deep=.9;' +
      ' c=lit(a,N,vP,mix(vAo,1.,.18)*deep,.32,mix(sh,1.,.06))*mix(.82,1.,deep);' +
      ' float rim=pow(1.-max(dot(N,V),0.),3.);float back=max(dot(-V,uDir)*.5+.5,0.);c+=uCol*rim*(.10+.5*back*back)*mix(sh,1.,.4)*(.35+a)*.55;c+=uAmb*rim*.14;' +
      ' c+=vec3(.42,.46,1.)*rim*uMoonA*.85;' +
      ' if(vMat==7)al=1.;o=vec4(tone(fog(c,vP)),al);return;}' +
      'vec3 H=normalize(uDir+V);float s=max(dot(N,H),0.);vec3 R=reflect(-V,N);float sky=smoothstep(-.1,.8,R.y);' +
      'if(vMat==1){c=lit(vec3(.022,.017,.018),N,vP,1.,.2,sh);c+=uCol*pow(s,38.)*.45*sh+uAmb*sky*.075*(.7+.3*vn(vB.xy*260.));}' +
      'else if(vMat==2){vec3 e=vec3(vB.x-sign(vB.x)*.10057,vB.y-1.5541,vB.z-.8772);float r=length(e.xy-vec2(-sign(vB.x)*.004,.002))/.0514;vec3 iris=mix(vec3(.075,.034,.015),vec3(.014,.008,.006),smoothstep(.45,.8,r));c=mix(vec3(.005),iris,smoothstep(.5,.6,r));c=c*(uAmb+uCol*.6)*1.5;c+=uCol*pow(s,170.)*2.2*mix(sh,1.,.5);vec3 K=normalize(V+vec3(0.,.75,0.)-.22*cross(V,vec3(0,1,0)));c+=vec3(.85,.88,.95)*smoothstep(.955,.975,dot(N,K))*(.45+.55*(1.-uNight*.5));c+=uAmb*sky*.13*smoothstep(.3,1.,1.-dot(N,V));if(uMoonA>.01)c+=vec3(.5,.56,1.)*uMoonA*.16*smoothstep(1.,.2,r);}' +
      'else if(vMat==3){c=lit(uCollar,N,vP,.9,.15,sh)+uCol*pow(s,24.)*.12*sh;}' +
      'else if(vMat==4){c=lit(vec3(.52,.15,.17),N,vP,.9,.4,sh)+uCol*pow(s,30.)*.14;}' +
      'else if(vMat==5){vec2 q=(vB.xy-vec2(0.,1.09))/.04;float paw=smoothstep(.36,.3,length(q-vec2(0,-.2)));for(int i=0;i<4;i++){float t=float(i)-1.5;paw=max(paw,smoothstep(.17,.12,length(q-vec2(t*.34,.42-abs(t)*.17))));}vec3 a=mix(vec3(.78,.56,.2),vec3(.2,.12,.05),paw);c=lit(a,N,vP,1.,.2,sh)+a*(uCol*pow(s,34.)*1.3*sh+uAmb*sky*.55);}' +
      'else c=lit(vec3(.12,.03,.035),N,vP,.5,.3,sh);' +
      'o=vec4(tone(fog(c,vP)),1.);}',
    ],
    // ---- props and hills: one list of points with a colour and a kind
    solid: [
      'layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec3 aC;layout(location=3)in vec2 aK;uniform mat4 uVP,uM;uniform float uScale;out vec3 vP,vN,vC,vO;out vec2 vK;void main(){vec4 w=uM*vec4(aP,1.);vP=w.xyz;vO=aP;vN=mat3(uM)*aN/uScale;vC=aC;vK=aK;gl_Position=uVP*w;}',
      'in vec3 vP,vN,vC,vO;in vec2 vK;out vec4 o;uniform float uT,uArc,uGlow;uniform sampler2D uTrail,uPic;\n' + NOISE + LIT + GROUND +
      'void main(){vec3 N=normalize(vN),V=normalize(uCam-vP);float sh=shade(vP,N);int k=int(vK.x+.5);vec3 a=vC;float gl=0.,ao=1.;vec3 em=vec3(0);' +
      'if(k==1){float g=vn(vec2(vO.x*3.+vO.z*3.+vK.y*17.,vO.y*26.+vK.y*9.));float g2=vn(vec2(vO.x*26.+vO.z*22.,vO.y*3.+vK.y*31.));a*=.8+.34*mix(g,g2,step(.5,fract(vK.y*7.)));gl=.05;}' +              // wood
      'else if(k==2)gl=.42;' +                                                                                       // glossy
      'else if(k==3){em=a*uGlow*3.4;a*=.6;}' +                                                                       // lit at night
      'else if(k==4){a=meadow(vP.xz);float d=texture(uTrail,vP.xz/76.+.5).r*8.;float n=vn(vP.xz*2.3)*.45+vn(vP.xz*7.)*.2;float t=smoothstep(1.12,.62,d+n-.3);vec3 e=mix(vec3(.34,.245,.15),vec3(.44,.335,.215),vn(vP.xz*3.1));e*=.86+.26*vn(vP.xz*21.);a=mix(a,e,t);if(length(vP.xz)>40.)a=mix(a,vec3(.09,.13,.07),smoothstep(40.,70.,length(vP.xz))*(.35+.4*fbm(vP.xz*.12)));}' + // earth
      'else if(k==5){float u=vK.y;float on=step(u,uArc);vec3 A=vec3(.25,.62,.36),B=vec3(.95,.5,.12),C=vec3(.48,.38,.92);vec3 s=u<.5?mix(A,B,smoothstep(.1,.5,u)):mix(B,C,smoothstep(.55,.95,u));float tip=smoothstep(.02,.0,abs(u-uArc));a=mix(vec3(.2,.2,.25),s,on);em=s*on*(.38+.5*uNight)+vec3(1.,.9,.75)*tip*.7;gl=.35;}' + // the fasting ring
      'else if(k==6){vec2 q=vC.xy;vec3 s=pow(texture(uPic,q).rgb,vec3(2.2));em=s*mix(1.02,.72,uNight);a=vec3(.004);gl=.006;}' + // a phone's screen
      'else if(k==7){a*=.9+.16*vn(vO.xy*40.+vO.z*33.);}else if(k==8)gl=.16;' +                                                           // cloth, plaster
      'vec3 c=lit(a,N,vP,ao,k==4?.12:k==8?.34:.16,sh);vec3 H=normalize(uDir+V);float s=pow(max(dot(N,H),0.),mix(18.,90.,gl));c+=uCol*s*gl*sh;float fr=pow(1.-max(dot(N,V),0.),4.);c+=mix(uGnd,uAmb,smoothstep(-.2,.6,reflect(-V,N).y))*fr*gl*.7;c+=em/max(uEx,.01);' +
      'o=vec4(tone(fog(c,vP)),1.);}',
    ],
    // ---- grass: each instance a tuft of blades, bent by the wind and by paws
    grass: [
      'layout(location=0)in vec4 aV;layout(location=1)in vec4 aI;layout(location=2)in vec4 aJ;uniform mat4 uVP;uniform float uT,uNarrow;uniform vec3 uWind;uniform vec4 uPush[4];out vec3 vP,vC;out float vH;\n' + NOISE + GROUND +
      'void main(){float a=aJ.x+aV.w*2.4;float c=cos(a),s=sin(a);float h=aV.y;float H=aJ.y*(.75+.5*fract(aV.w*3.7+aJ.x));vec2 off=vec2(cos(aV.w*5.+aJ.x*3.),sin(aV.w*5.+aJ.x*3.))*.085*(.4+fract(aV.w*1.7));vec3 p=vec3(aV.x*.016*(1.-h*h),h*H,0.);float lean=(.10+.22*fract(aV.w*2.3+aJ.z))*h*h*H*2.;p.z+=lean;p.xz=mat2(c,s,-s,c)*p.xz+off;vec3 w=aI.xyz+p;' +
      'float g=vn(aI.xz*.22-uT*vec2(.55,.35));float b=h*h*H;w.xz+=uWind.xz*(g*1.15+.12*sin(uT*2.6+aI.x*1.7+aI.z))*b*1.1;' +
      'for(int i=0;i<4;i++){vec2 d=w.xz-uPush[i].xy;float q=smoothstep(uPush[i].z,0.,length(d));w.xz+=normalize(d+1e-4)*q*b*1.6;w.y-=q*h*H*.6;}' +
      'vP=w;vH=h;vec3 m=meadow(aI.xz);vC=mix(m,m*vec3(1.4,1.36,1.15)+vec3(.02,.022,.0),h)*(.82+.36*aJ.z);if(aJ.w>.5){vec3 f=aJ.w<1.5?vec3(.78,.74,.68):aJ.w<2.5?vec3(.52,.42,.76):vec3(.84,.6,.2);vC=mix(vC,f,smoothstep(.8,.86,h)*step(fract(aV.w*.5),.45));}gl_Position=uVP*vec4(w,1.);}',
      'in vec3 vP,vC;in float vH;out vec4 o;\n' + LIT +
      'void main(){vec3 N=vec3(0,1,0);float sh=shade(vP,N);vec3 V=normalize(uCam-vP);float ao=mix(.42,1.,vH);vec3 c=lit(vC,N,vP,ao,.35,sh*mix(.55,1.,vH));float th=pow(max(dot(-V,uDir),0.),3.);c+=vC*uCol*th*vH*sh*.9;o=vec4(tone(fog(c,vP)),1.);}',
    ],
    // ---- leaves: cards round a crown, lit as if the crown were one soft shape
    leaf: [
      'layout(location=0)in vec4 aV;layout(location=1)in vec4 aL;layout(location=2)in vec4 aI;layout(location=3)in vec4 aJ;uniform mat4 uVP;uniform float uT;uniform vec3 uRt,uUp,uWind;out vec3 vP,vN;out vec2 vU;out vec3 vC;out float vA;' +
      'void main(){float c=cos(aJ.y),s=sin(aJ.y);vec3 l=aL.xyz;l.xz=mat2(c,s,-s,c)*l.xz;vec3 ctr=aI.xyz+l*aI.w;float sw=sin(uT*1.3+ctr.x*.5+ctr.z*.4)*.5+sin(uT*2.9+l.x*3.+l.y*2.)*.22;ctr+=uWind*sw*.05*aI.w*max(aL.y*.4,.2);float r=aV.z*6.28+sin(uT*2.1+aV.z*40.)*.09;vec2 q=mat2(cos(r),sin(r),-sin(r),cos(r))*aV.xy*aL.w*aI.w;vec3 w=ctr+uRt*q.x+uUp*q.y;vP=w;vU=aV.xy;vec3 n=vec3(l.x,(aL.y-aJ.x)*1.0,l.z);vN=normalize(n+vec3(0,.12,0));' +
      'float k=fract(aV.z*7.3+aJ.z*3.1);vec3 A=aJ.w<.5?vec3(.088,.135,.058):aJ.w<1.5?vec3(.045,.09,.058):aJ.w<2.5?vec3(.27,.17,.062):vec3(.145,.17,.072);vC=A*(.72+.6*k);vA=clamp(length(n)*.72,.3,1.);gl_Position=uVP*vec4(w,1.);}',
      'in vec3 vP,vN,vC;in vec2 vU;in float vA;out vec4 o;\n' + LIT +
      'void main(){float al=0.;for(int i=0;i<7;i++){float f=float(i),t=f*2.4+.7;vec2 o=vec2(cos(t),sin(t))*(.16+.075*f);vec2 q=vU-o;float g=t*1.7;q=mat2(cos(g),sin(g),-sin(g),cos(g))*q;float e=length(vec2(q.x/.36,q.y/(.155*(1.-.35*q.x/.36))));al=max(al,smoothstep(1.12,.88,e));}if(al<.2)discard;vec3 N=normalize(vN),V=normalize(uCam-vP);float sh=shade(vP,N);vec3 c=lit(vC,N,vP,vA,.45,mix(sh,1.,.12));float th=pow(max(dot(-V,uDir),0.),2.5);c+=vC*uCol*th*.75*vA;o=vec4(tone(fog(c,vP)),al);}',
    ],
    sky: [
      'out vec2 vU;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vU=p;gl_Position=vec4(p,.99999,1.);}',
      'in vec2 vU;out vec4 o;uniform vec3 uF,uX,uY,uTop,uMid,uLow,uMoon,uSunA,uSunB;uniform vec2 uTan,uOff;uniform float uStar,uT,uMoonS,uSa,uSb;uniform vec4 uShoot;uniform vec3 uShootB;\n' + NOISE + LIT +
      'vec3 disc(vec3 d,vec3 s,float k){float a=max(dot(d,s),0.);return k*(vec3(1.,.72,.42)*pow(a,420.)*1.1+vec3(1.,.55,.3)*pow(a,26.)*.34+vec3(1.,.5,.32)*pow(a,5.)*.13);}' +
      'void main(){vec3 d=normalize(uF+uX*(vU.x+uOff.x)*uTan.x+uY*(vU.y+uOff.y)*uTan.y);float y=max(d.y,0.);vec3 c=mix(uLow,uMid,smoothstep(0.,.2,y));c=mix(c,uTop,smoothstep(.12,.62,y));c+=disc(d,uSunA,uSa)+disc(d,uSunB,uSb);' +
      'vec2 q=d.xz/(d.y+.16);float cl=fbm(q*.85+uT*.006)*.65+fbm(q*2.1-uT*.004)*.35;cl=smoothstep(.5,.82,cl)*smoothstep(.03,.24,d.y);c=mix(c,mix(uLow,vec3(dot(uLow,vec3(.33))),.35)*1.06+uCol*.05,cl*mix(.62,.16,uNight));' +
      'if(uStar>.01){vec2 g=vec2(atan(d.z,d.x)*52.,d.y*70.);vec2 i=floor(g);float r=h21(i);vec2 f=fract(g)-.5-(vec2(h21(i+3.),h21(i+7.))-.5)*.6;float s=smoothstep(.09,.0,length(f))*step(.9,r)*(.62+.38*sin(uT*1.6+r*90.));c+=vec3(.85,.88,1.)*s*uStar*smoothstep(.08,.3,d.y)*(1.-cl);}' +
      'if(uShoot.w>0.){vec3 A=uShoot.xyz,q=uShootB-A;float h=clamp(dot(d-A,q)/dot(q,q),0.,uShoot.w);float r=length(d-A-q*h);float tail=smoothstep(uShoot.w-.45,uShoot.w,h);c+=vec3(.9,.93,1.)*smoothstep(.0032,.0006,r)*tail*smoothstep(1.,.75,uShoot.w)*(1.-cl);}' +
      'if(uMoonS>.01){float a=dot(d,uMoon);vec3 mx=normalize(cross(vec3(0,1,0),uMoon)),my=cross(uMoon,mx);vec2 m=vec2(dot(d,mx),dot(d,my))/.115;float r=length(m);float dd=smoothstep(1.,.975,r)*step(0.,a);float sea=fbm(m*2.1+4.);float cr=fbm(m*6.+1.);float z=sqrt(max(1.-r*r,0.));vec3 mc=vec3(.86,.85,.82)*(.72+.28*z)*(.74+.4*smoothstep(.36,.62,sea))*(.92+.16*cr);c=mix(c,mc*.92,dd*uMoonS);c+=vec3(.5,.52,.85)*uMoonS*(exp(-max(r-1.,0.)*1.5)*.26*(1.-dd)+pow(max(a,0.),8.)*.05);}' +
      'vec3 h=mix(uFog,c,smoothstep(-.02,.085,d.y));o=vec4(tone(h)+(h21(gl_FragCoord.xy)-.5)/255.,1.);}',
    ],
    // ---- motes of light: pollen by day, fireflies by night
    mote: [
      'layout(location=0)in vec4 aI;uniform mat4 uVP;uniform vec3 uCam,uCtr;uniform float uT,uPx,uNight;out float vA;void main(){vec3 p=fract(aI.xyz+vec3(sin(uT*.13+aI.w*9.)*.05+uT*.004,sin(uT*.21+aI.w*17.)*.06,cos(uT*.11+aI.w*5.)*.05)-uCtr*vec3(.0625,0.,.0625))-.5;vec3 w=vec3(uCtr.x+p.x*16.,.2+(p.y+.5)*mix(3.6,2.1,uNight),uCtr.z+p.z*16.);float d=length(w-uCam);float bl=.5+.5*sin(uT*(1.2+aI.w*2.)+aI.w*60.);vA=mix(.3,.95*bl*bl,uNight)*smoothstep(1.,2.6,d)*smoothstep(.5,.3,max(abs(p.x),abs(p.z)));gl_Position=uVP*vec4(w,1.);gl_PointSize=uPx*mix(.022,.05,uNight)*(.6+.8*aI.w)/gl_Position.w;}',
      'in float vA;out vec4 o;uniform float uNight;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*3.6)*(1.-smoothstep(.8,1.,r));o=vec4(mix(vec3(1.,.95,.8)*.5,vec3(1.,.86,.45),uNight)*a*vA,a*vA*.0);}',
    ],
    // ---- wings: birds, butterflies and falling leaves. Two cards hinged down the middle.
    flap: [
      'layout(location=0)in vec3 aV;layout(location=1)in vec4 aI;layout(location=2)in vec4 aJ;uniform mat4 uVP;out vec3 vP,vN;out vec2 vU;flat out float vK;' +
      'void main(){float k=aJ.w,s=aV.x,f=aJ.x,c=cos(f),q=sin(f);float span=k<.5?1.:k<1.5?.72:.42,ch=k<.5?.2:k<1.5?.62:.5;float ax=abs(s);vec3 p=vec3(s*span*c,ax*span*q,aV.z*ch*(k<.5?mix(1.,.12,ax):1.)-(k<.5?ax*.28:0.));vec3 n=vec3(-sign(s+1e-4)*q,c,0.);' +
      'float r=aJ.y,cr=cos(r),sr=sin(r);p.xy=mat2(cr,sr,-sr,cr)*p.xy;n.xy=mat2(cr,sr,-sr,cr)*n.xy;float t=aJ.z,ct=cos(t),st=sin(t);p.yz=mat2(ct,st,-st,ct)*p.yz;n.yz=mat2(ct,st,-st,ct)*n.yz;float y=floor(aI.w)*.01,z=fract(aI.w)*2.,cy=cos(y),sy=sin(y);p.xz=mat2(cy,-sy,sy,cy)*p.xz;n.xz=mat2(cy,-sy,sy,cy)*n.xz;' +
      'vec3 w=aI.xyz+p*z;vP=w;vN=n;vU=aV.xz;vK=k;gl_Position=uVP*vec4(w,1.);}',
      'in vec3 vP,vN;in vec2 vU;flat in float vK;out vec4 o;\n' + NOISE + LIT +
      'void main(){vec3 N=normalize(vN),V=normalize(uCam-vP);if(dot(N,V)<0.)N=-N;float x=abs(vU.x),z=vU.y;vec3 a;if(vK<.5)a=vec3(.05,.052,.075);' +
      'else if(vK<1.5){float e=length(vec2(x*1.05-.52,z>0.?z*.92-.3:z*1.15+.36));if(e>.56&&x>.05)discard;a=vK<1.2?vec3(.72,.33,.03):vec3(.3,.22,.66);a=mix(a,a*1.7,smoothstep(.3,.0,e));a=mix(a,vec3(.05,.035,.05),max(smoothstep(.44,.54,e)*.8,1.-smoothstep(.03,.07,x)));}' +
      'else{float e=length(vec2(x/.94,z));if(e>1.)discard;a=mix(vec3(.5,.2,.05),vec3(.56,.36,.07),h21(vec2(vK*91.,2.)));a*=.75+.35*smoothstep(.0,.12,x);}' +
      'vec3 c=lit(a,N,vP,1.,.45,1.);if(vK>.5)c+=a*uCol*pow(max(dot(-V,uDir),0.),2.)*.4;o=vec4(tone(fog(c,vP)),1.);}',
    ],
    // ---- shadows: depth only
    dogD: ['layout(location=0)in vec3 aP;layout(location=3)in uvec4 aB;layout(location=4)in vec4 aW;\n' + SKIN + 'uniform mat4 uVP,uM;void main(){gl_Position=uVP*uM*vec4(bone(aB,aW)*vec4(aP*2.2,1.),1.);}', 'void main(){}'],
    solidD: ['layout(location=0)in vec3 aP;uniform mat4 uVP,uM;void main(){gl_Position=uVP*uM*vec4(aP,1.);}', 'void main(){}'],
    leafD: ['layout(location=0)in vec4 aV;layout(location=1)in vec4 aL;layout(location=2)in vec4 aI;layout(location=3)in vec4 aJ;uniform mat4 uVP;uniform vec3 uRt,uUp;out vec2 vU;void main(){float c=cos(aJ.y),s=sin(aJ.y);vec3 l=aL.xyz;l.xz=mat2(c,s,-s,c)*l.xz;vec3 w=aI.xyz+l*aI.w+(uRt*aV.x+uUp*aV.y)*aL.w*aI.w;vU=aV.xy;gl_Position=uVP*vec4(w,1.);}', 'in vec2 vU;void main(){if(length(vU)>.62)discard;}'],
  };

  // ======================================================================
  // building things: a list of points, 11 numbers each
  // ======================================================================
  function Build() { this.v = []; this.m = null; }
  Build.prototype.push = function (p, n, c, k, u) {
    if (this.m) { var m = this.m; p = [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]]; n = norm([m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]]); }
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], k || 0, u || 0);
  };
  Build.prototype.tri = function (a, b, c, n, col, k, u) { n = n || norm(cross(sub(b, a), sub(c, a))); this.push(a, n, col, k, u); this.push(b, n, col, k, u); this.push(c, n, col, k, u); };
  Build.prototype.quad = function (a, b, c, d, n, col, k, u) { this.tri(a, b, c, n, col, k, u); this.tri(a, c, d, n, col, k, u); };
  // a box with its edges eased, so they catch the light. (x, y, z) is its middle.
  Build.prototype.box = function (x, y, z, w, h, d, col, k, e, ry, rz, rx) {
    var u = ((x * 12.9 + y * 78.2 + z * 37.7) % 1 + 1) % 1, self = this, H = [w / 2, h / 2, d / 2]; e = Math.min(e === undefined ? 0.012 : e, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9);
    var R = R3(rx || 0, ry || 0, rz || 0);
    function P(sx, sy, sz, ax) { var q = [sx * (H[0] - (ax === 0 ? 0 : e)), sy * (H[1] - (ax === 1 ? 0 : e)), sz * (H[2] - (ax === 2 ? 0 : e))]; q = m3v(R, q); return [q[0] + x, q[1] + y, q[2] + z]; }
    function put(l, n) { n = m3v(R, norm(n)); var g = cross(sub(l[1], l[0]), sub(l[2], l[0])); if (dot(g, n) < 0) l = l.slice().reverse(); if (l.length === 4) self.quad(l[0], l[1], l[2], l[3], n, col, k, u); else self.tri(l[0], l[1], l[2], n, col, k, u); }
    [-1, 1].forEach(function (s) {
      put([P(s, -1, -1, 0), P(s, 1, -1, 0), P(s, 1, 1, 0), P(s, -1, 1, 0)], [s, 0, 0]);
      put([P(-1, s, -1, 1), P(1, s, -1, 1), P(1, s, 1, 1), P(-1, s, 1, 1)], [0, s, 0]);
      put([P(-1, -1, s, 2), P(1, -1, s, 2), P(1, 1, s, 2), P(-1, 1, s, 2)], [0, 0, s]);
      [-1, 1].forEach(function (t) {
        put([P(s, t, -1, 0), P(s, t, 1, 0), P(s, t, 1, 1), P(s, t, -1, 1)], [s, t, 0]);
        put([P(s, -1, t, 0), P(s, 1, t, 0), P(s, 1, t, 2), P(s, -1, t, 2)], [s, 0, t]);
        put([P(-1, s, t, 1), P(1, s, t, 1), P(1, s, t, 2), P(-1, s, t, 2)], [0, s, t]);
        [-1, 1].forEach(function (q) { put([P(s, t, q, 0), P(s, t, q, 1), P(s, t, q, 2)], [s, t, q]); });
      });
    });
  };
  // a shape turned on a lathe: prof is a list of [radius, height]
  Build.prototype.lathe = function (x, y, z, prof, col, k, seg, R) {
    seg = seg || 28; var self = this;
    function pt(i, j) { var a = i / seg * TAU, p = [Math.cos(a) * prof[j][0], prof[j][1], Math.sin(a) * prof[j][0]]; if (R) p = m3v(R, p); return [p[0] + x, p[1] + y, p[2] + z]; }
    function nr(i, j) {
      var a = prof[Math.max(j - 1, 0)], b = prof[Math.min(j + 1, prof.length - 1)], t = i / seg * TAU, dr = b[0] - a[0], dy = b[1] - a[1], n = norm([Math.cos(t) * dy, -dr, Math.sin(t) * dy]); return R ? m3v(R, n) : n;
    }
    for (var j = 0; j < prof.length - 1; j++) for (var i = 0; i < seg; i++) {
      var A = pt(i, j), B = pt(i + 1, j), C = pt(i + 1, j + 1), D = pt(i, j + 1), a = nr(i, j), b = nr(i + 1, j), c = nr(i + 1, j + 1), d = nr(i, j + 1);
      self.push(A, a, col, k); self.push(D, d, col, k); self.push(C, c, col, k); self.push(A, a, col, k); self.push(C, c, col, k); self.push(B, b, col, k);
    }
  };
  Build.prototype.tube = function (x, y, z, r, h, col, k, seg, R) { var e = Math.min(r * 0.18, 0.02); this.lathe(x, y, z, [[0, 0], [r - e, 0], [r, e], [r, h - e], [r - e, h], [0, h]], col, k, seg, R); };
  Build.prototype.ball = function (x, y, z, r, col, k, seg) { var p = [], n = 10; for (var i = 0; i <= n; i++) { var t = -PI / 2 + PI * i / n; p.push([Math.cos(t) * r, Math.sin(t) * r]); } this.lathe(x, y, z, p, col, k, seg || 18); };
  // a ring standing up, facing the camera; u runs clockwise from the top
  // everything pushed since `from`, stretched about a point
  Build.prototype.stretch = function (from, c, k) { var v = this.v; for (var i = from; i < v.length; i += 11) { var n = norm([v[i + 3] / k[0], v[i + 4] / k[1], v[i + 5] / k[2]]); for (var j = 0; j < 3; j++) { v[i + j] = c[j] + (v[i + j] - c[j]) * k[j]; v[i + 3 + j] = n[j]; } } };
  Build.prototype.egg = function (x, y, z, r, k3, col, k, seg) { var f = this.v.length; this.ball(x, y, z, r, col, k, seg || 28); this.stretch(f, [x, y, z], k3); };
  // a limb hanging from its joint, with rounded ends: rings as [how far down, how thick]
  Build.prototype.limb = function (len, rings, col, k) {
    var p = [], n = 6, i, a = rings[0][1], b = rings[rings.length - 1][1];
    for (i = 0; i <= n; i++) { var t = i / n * PI / 2; p.push([Math.sin(t) * b, -len - Math.cos(t) * b]); }
    for (i = rings.length - 2; i > 0; i--) p.push([rings[i][1], -rings[i][0]]);
    for (i = n; i >= 0; i--) { var q = i / n * PI / 2; p.push([Math.sin(q) * a, Math.cos(q) * a]); }
    this.lathe(0, 0, 0, p, col, k, 24);
  };
  Build.prototype.ring = function (x, y, z, R, r, col, k, seg) {
    seg = seg || 96; var rows = 12, self = this;
    function q(i, j) { var a = i / seg * TAU, b = j / rows * TAU, sx = Math.sin(a), cy = Math.cos(a), w = R + r * Math.cos(b); return { p: [x + sx * w, y + cy * w, z + r * Math.sin(b)], n: [sx * Math.cos(b), cy * Math.cos(b), Math.sin(b)] }; }
    for (var i = 0; i < seg; i++) for (var j = 0; j < rows; j++) { var A = q(i, j), B = q(i + 1, j), C = q(i + 1, j + 1), D = q(i, j + 1), u = (i + 0.5) / seg; [A, C, B, A, D, C].forEach(function (g) { self.push(g.p, g.n, col, k, u); }); }
  };
  // words from letters.js, standing up and facing +z; returns their width
  Build.prototype.word = function (text, x, y, z, size, depth, col, side, k) {
    var G = window.HOUND_LETTERS, self = this, total = 0, gap = 0.02;
    text.split('').forEach(function (c) { total += (G[c].w + gap) * size; });
    var ox = x - total / 2, D = depth / 2, b = Math.min(0.035 * size, D * 0.6);
    text.split('').forEach(function (c) {
      var g = G[c], pts = [], ins = [], id = 0;
      g.c.forEach(function (f) {
        var P = [], n; for (var i = 0; i < f.length; i += 2) P.push([f[i] * size, f[i + 1] * size]); n = P.length;
        function nrm(a, q) { var dx = q[0] - a[0], dy = q[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }
        var out = P.map(function (p, i) { var a = nrm(P[(i + n - 1) % n], p), c2 = nrm(p, P[(i + 1) % n]), m = [a[0] + c2[0], a[1] + c2[1]], l = Math.max(0.35, (1 + a[0] * c2[0] + a[1] * c2[1])); return [m[0] / l, m[1] / l]; });
        P.forEach(function (p, i) { pts.push(p); ins.push([p[0] - out[i][0] * b, p[1] - out[i][1] * b]); });
        for (var i2 = 0; i2 < n; i2++) {
          var j = (i2 + 1) % n, A = P[i2], B = P[j], N = nrm(A, B), prev = nrm(P[(i2 + n - 1) % n], A), next = nrm(B, P[(j + 1) % n]);
          var na = prev[0] * N[0] + prev[1] * N[1] > 0.8 ? norm([prev[0] + N[0], prev[1] + N[1], 0]) : [N[0], N[1], 0], nb = next[0] * N[0] + next[1] * N[1] > 0.8 ? norm([next[0] + N[0], next[1] + N[1], 0]) : [N[0], N[1], 0];
          var v = function (p, zz) { return [ox + p[0], y + p[1], z + zz]; };
          var a0 = v(A, -D), b0 = v(B, -D), a1 = v(A, D - b), b1 = v(B, D - b), a2 = v(ins[id + i2], D), b2 = v(ins[id + j] || ins[id], D);
          [[a0, na], [b0, nb], [b1, nb], [a0, na], [b1, nb], [a1, na]].forEach(function (g2) { self.push(g2[0], g2[1], side, k); });
          var ea = norm([na[0], na[1], 0.9]), eb = norm([nb[0], nb[1], 0.9]);
          b2 = v([B[0] - out[j][0] * b, B[1] - out[j][1] * b], D);
          [[a1, ea], [b1, eb], [b2, eb], [a1, ea], [b2, eb], [a2, ea]].forEach(function (g2) { self.push(g2[0], g2[1], col, k); });
        }
        id += n;
      });
      for (var t = 0; t < g.t.length; t += 3) { [0, 1, 2].forEach(function (q) { var p = ins[g.t[t + q]]; self.push([ox + p[0], y + p[1], z + D], [0, 0, 1], col, k); }); }
      ox += (g.w + gap) * size;
    });
    return total;
  };

  // ======================================================================
  // the props, a set per stop, in that stop's own frame:
  // x to screen right, z toward the camera
  // ======================================================================
  var C = { wood: hex('#a9794f'), wood2: hex('#8f6542'), pale: hex('#cdb08a'), roof: hex('#6d6480'), roof2: hex('#5e566f'), cream: hex('#e4d9c6'), lav: hex('#a99cec'), lav2: hex('#7565c0'), ink: hex('#1c1e2c'), dark: hex('#0d0e15'), steel: hex('#aab0ba'), green: hex('#6fae83'), green2: hex('#47805c'), amber: hex('#e0a04a'), amber2: hex('#a86f2a'), blue: hex('#6fa9d0'), blue2: hex('#44779d'), gold: hex('#dcb868'), gold2: hex('#a37f38'), red: hex('#c06a58'), rock: hex('#8c8a88'), rug: hex('#8d84ab'), siding: hex('#9b948b'), slate: hex('#57546a'), slate2: hex('#4b485d'), stone: hex('#a29c97'), skin: hex('#b9794f'), hair: hex('#2b1d18'), rope: hex('#d9c39a') };

  function home(b) {
    // the doghouse: planks, a shingled roof, his name over the door, a lantern
    var x = 0, z = 0, W = 2.3, D = 2.2, H = 1.55, i, s;
    b.box(x, 0.09, z, W + 0.34, 0.18, D + 0.5, C.wood2, 1, 0.02);
    for (i = 0; i < 8; i++) {
      var y = 0.18 + (i + 0.5) * (H / 8), hh = H / 8 - 0.008, j = (i % 2) * 0.004;
      b.box(-W / 2, y, 0, 0.07, hh, D, C.wood, 1, 0.012); b.box(W / 2, y, 0, 0.07, hh, D, C.wood, 1, 0.012); b.box(0, y, -D / 2, W, hh, 0.07, C.wood, 1, 0.012);
      var door = y < 1.22 ? 0.56 : 0; if (y > 0.92 && door) door = 0.56 * Math.sqrt(Math.max(0, 1 - Math.pow((y - 0.92) / 0.36, 2)));
      if (door) for (s = -1; s < 2; s += 2) b.box(s * (W / 2 + door) / 2, y, D / 2 + j, W / 2 - door, hh, 0.07, C.wood, 1, 0.012); else b.box(0, y, D / 2 + j, W, hh, 0.07, C.wood, 1, 0.012);
    }
    for (i = 0; i < 5; i++) { var yy = 0.18 + H + (i + 0.5) * 0.19, ww = W * (1 - (i + 0.5) / 5.4); for (s = -1; s < 2; s += 2) b.box(0, yy, s * D / 2, ww, 0.182, 0.07, C.wood, 1, 0.012); }
    b.box(0, 0.8, D / 2 - 0.35, W - 0.2, 1.5, 0.02, C.dark, 0);                       // the dark inside
    for (s = -1; s < 2; s += 2) {                                                         // door frame
      b.box(s * 0.6, 0.55, D / 2 + 0.04, 0.09, 0.78, 0.1, C.cream, 0, 0.004);
      for (i = 0; i < 9; i++) { var a = (i + 0.5) / 9 * PI / 2; b.box(s * Math.cos(a) * 0.6, 0.93 + Math.sin(a) * 0.4, D / 2 + 0.04, 0.09, Math.hypot(0.6 * Math.sin(a), 0.4 * Math.cos(a)) * PI / 18 + 0.028, 0.1, C.cream, 0, 0.004, 0, s * Math.atan2(0.6 * Math.sin(a), 0.4 * Math.cos(a))); }
    }
    var sl = Math.atan2(1.02, W / 2 + 0.06), len = 1.68;
    for (s = -1; s < 2; s += 2) for (i = 0; i < 7; i++) {
      var t = (i + 0.5) / 7, cx = s * (W / 2 + 0.24) * (1 - t), cy = 0.18 + H - 0.2 + t * 1.2;
      for (j = 0; j < 7; j++) b.box(cx, cy + 0.03, (j - 3) * 0.375 + (i % 2) * 0.03, 0.31, 0.045, 0.365, (i * 3 + j * 5) % 4 ? C.roof : C.roof2, 7, 0.012, 0, -s * (sl - 0.1));
    }
    b.box(0, 0.18 + H + 1.045, 0, 0.16, 0.09, D + 0.66, C.roof2, 7, 0.03);
    b.box(0, 1.6, D / 2 + 0.075, 1.24, 0.3, 0.05, C.cream, 1, 0.025);
    b.word('SCOUT', 0, 1.51, D / 2 + 0.115, 0.18, 0.04, C.lav2, C.lav2, 2);
    // the lantern, on a bracket
    b.box(0.92, 1.42, D / 2 + 0.16, 0.04, 0.04, 0.26, C.ink, 2, 0.01); b.box(0.92, 1.36, D / 2 + 0.27, 0.13, 0.02, 0.13, C.ink, 2, 0.006); b.box(0.92, 1.26, D / 2 + 0.27, 0.09, 0.17, 0.09, hex('#ffcf87'), 3, 0.01); b.box(0.92, 1.165, D / 2 + 0.27, 0.13, 0.02, 0.13, C.ink, 2, 0.006);
    // his cushion
    b.lathe(0.1, 0.02, 2.55, [[0, 0], [0.92, 0], [1.02, 0.07], [0.98, 0.15], [0.8, 0.17], [0.72, 0.115], [0, 0.105]], C.rug, 7, 40);
    // a bowl
    bowl(b, -1.55, 0, 1.75, 1);
  }
  // the house his people live in: boards, a door with its lamp, two lit windows
  function house(b) {
    var W = 5.4, H = 4.3, board = 0.29, n = Math.round(H / board), i, s, glow = hex('#ffc67c'), trim = C.cream, DX = 1.5, gaps = [[DX - 0.82, DX + 0.82, 0, 3.38], [3.05, 4.55, 1.35, 3.1], [-1.75, -0.15, 1.35, 3.1]];
    b.box(0, 2.2, -2.3, W * 2 - 0.1, 4.4, 4.2, hex('#6a655f'), 0);
    for (i = 0; i < n; i++) { // boards, broken where there's a door or a window
      var y = (i + 0.5) * board, x = -W; gaps.slice().sort(function (a, c) { return a[0] - c[0]; }).forEach(function (g) { if (y < g[2] || y > g[3]) return; b.box((x + g[0]) / 2, y, 0, g[0] - x, board - 0.012, 0.07, C.siding, 1, 0.014, 0, 0, -0.05); x = g[1]; });
      b.box((x + W) / 2, y, 0, W - x, board - 0.012, 0.07, C.siding, 1, 0.014, 0, 0, -0.05);
    }
    for (s = -1; s < 2; s += 2) b.box(s * W, H / 2, 0.02, 0.16, H, 0.16, trim, 7, 0.014);
    for (i = 0; i < 9; i++) b.box(0, H + 0.08 + i * 0.2, 0.62 - i * 0.29, W * 2 + 0.8, 0.07, 0.42, i % 2 ? C.slate : C.slate2, 7, 0.02, 0, 0, 0.6); // the roof
    b.box(0, H + 0.02, 0.72, W * 2 + 0.8, 0.17, 0.07, trim, 7, 0.02);
    // the door: panels, a glazed top, a brass knob
    b.box(DX, 1.68, 0.0, 1.42, 3.2, 0.09, C.lav2, 7, 0.02); [[-0.34, 0.75], [0.34, 0.75]].forEach(function (q) { b.box(DX + q[0], q[1], 0.05, 0.5, 0.95, 0.04, C.lav, 7, 0.03); });
    for (i = 0; i < 6; i++) b.box(DX + (i % 3 - 1) * 0.4, 2.02 + Math.floor(i / 3) * 0.62, 0.045, 0.35, 0.55, 0.02, glow, 3, 0.01);
    b.ball(DX - 0.56, 1.46, 0.13, 0.062, C.gold, 2, 18); b.box(DX - 0.56, 1.46, 0.055, 0.1, 0.24, 0.02, C.gold2, 2, 0.01);
    for (s = -1; s < 2; s += 2) b.box(DX + s * 0.8, 1.7, 0.05, 0.17, 3.4, 0.16, trim, 7, 0.02); b.box(DX, 3.45, 0.05, 1.95, 0.2, 0.2, trim, 7, 0.02);
    // the windows
    [[3.8, 2.22], [-0.95, 2.22]].forEach(function (q) {
      b.box(q[0], q[1], -0.03, 1.42, 1.66, 0.03, glow, 3, 0.01); for (s = -1; s < 2; s += 2) b.box(q[0] + s * 0.58, q[1], 0.0, 0.27, 1.66, 0.02, hex('#d99a5e'), 3, 0.01);
      b.box(q[0], q[1], 0.02, 0.05, 1.66, 0.05, trim, 7, 0.01); b.box(q[0], q[1] + 0.12, 0.02, 1.42, 0.05, 0.05, trim, 7, 0.01);
      for (s = -1; s < 2; s += 2) { b.box(q[0] + s * 0.77, q[1], 0.05, 0.14, 1.86, 0.14, trim, 7, 0.016); b.box(q[0], q[1] + s * 0.9, 0.06, 1.7, 0.14, 0.18, trim, 7, 0.016); }
    });
    // two steps and the mat
    b.box(DX, 0.05, 0.62, 2.7, 0.2, 1.3, C.stone, 7, 0.03); b.box(DX, 0.17, 0.05, 2.0, 0.08, 0.3, trim, 7, 0.02); b.box(DX, 0.165, 0.68, 1.35, 0.035, 0.74, C.red, 7, 0.01); b.box(DX, 0.185, 0.68, 1.13, 0.008, 0.53, C.cream, 7, 0.003);
    // the lamp by the door
    b.box(DX - 1.12, 2.72, 0.1, 0.1, 0.26, 0.05, C.ink, 2, 0.02); b.box(DX - 1.12, 2.78, 0.2, 0.04, 0.04, 0.2, C.ink, 2, 0.01); b.box(DX - 1.12, 2.7, 0.3, 0.2, 0.03, 0.2, C.ink, 2, 0.01); b.box(DX - 1.12, 2.53, 0.3, 0.14, 0.28, 0.14, glow, 3, 0.02); b.box(DX - 1.12, 2.37, 0.3, 0.2, 0.03, 0.2, C.ink, 2, 0.01);
    // a pot by the step, and somebody's running shoes, waiting
    b.lathe(3.18, 0, 0.62, [[0, 0], [0.24, 0], [0.34, 0.52], [0.38, 0.53], [0.38, 0.62], [0.32, 0.62], [0.3, 0.55], [0, 0.55]], C.red, 7, 28);
    shoe(b, 2.28, 0.15, 0.86, 0.35); shoe(b, 2.58, 0.15, 0.98, -0.1);
  }
  // a running shoe, toe toward +z. Its sole is flat on y.
  function shoe(b, x, y, z, yaw) {
    var v = b.v, f = v.length, m = b.m; b.m = null;
    b.egg(0, 0.045, 0.06, 0.13, [0.72, 0.34, 1.95], C.cream, 7, 26); b.egg(0, 0.1, 0.09, 0.12, [0.7, 0.72, 1.72], C.amber, 7, 26); b.egg(0, 0.17, -0.07, 0.11, [0.72, 0.95, 1.0], C.amber, 7, 24); b.egg(0, 0.235, -0.075, 0.075, [0.78, 0.55, 1.05], C.ink, 0, 20);
    b.box(0, 0.165, 0.12, 0.09, 0.02, 0.16, C.cream, 7, 0.006, 0, 0, 0.42);
    for (var i = f; i < v.length; i += 11) { if (v[i + 1] < 0.012) { v[i + 1] = 0.012; } } b.m = m;
    var c = Math.cos(yaw), s = Math.sin(yaw);
    for (i = f; i < v.length; i += 11) { [0, 3].forEach(function (o) { var a = v[i + o], d = v[i + o + 2]; v[i + o] = a * c + d * s; v[i + o + 2] = -a * s + d * c; }); v[i] += x; v[i + 1] += y; v[i + 2] += z; if (m) { [0, 3].forEach(function (o) { var p = [v[i + o], v[i + o + 1], v[i + o + 2]], w = o ? 0 : 1; for (var j = 0; j < 3; j++) v[i + o + j] = m[j] * p[0] + m[4 + j] * p[1] + m[8 + j] * p[2] + m[12 + j] * w; }); } }
  }
  function bowl(b, x, y, z, s) { b.lathe(x, y, z, [[0, 0.012], [0.3, 0.012], [0.32, 0.03], [0.245, 0.17], [0.235, 0.18], [0.222, 0.17], [0.2, 0.07], [0, 0.055]].map(function (p) { return [p[0] * s, p[1] * s]; }), C.steel, 2, 36); }
  function fence(b, x0, z0, x1, z1) {
    var n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.34), ry = -Math.atan2(z1 - z0, x1 - x0), i;
    for (i = 0; i <= n; i++) { var k = i / n, x = mix(x0, x1, k), z = mix(z0, z1, k), big = i % 6 === 0; b.box(x, big ? 0.52 : 0.45, z, big ? 0.13 : 0.1, big ? 1.12 : 0.84, big ? 0.13 : 0.035, C.pale, 1, 0.014, ry); }
    [0.28, 0.7].forEach(function (y) { b.box((x0 + x1) / 2, y, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0), 0.07, 0.04, C.pale, 1, 0.01, ry); });
  }
  function rocks(b, list) { var r = rng(77); list.forEach(function (q) { var p = []; for (var i = 0; i <= 7; i++) { var t = i / 7; p.push([q[3] * Math.sin(PI * Math.pow(t, 0.8)) * (0.9 + 0.2 * r()), q[3] * 0.72 * t]); } p[0][0] = q[3] * 0.8; p[7][0] = 0; b.lathe(q[0], q[1] - 0.06, q[2], p, C.rock, 7, 9); }); }

  // ======================================================================
  // his bones and his poses
  // ======================================================================
  var BONES = [[-1, 0, 0.95, -0.46], [0, 0, 0.98, -0.14], [1, 0, 0.96, 0.18], [2, 0, 1.1, 0.42], [3, 0, 1.42, 0.65], [4, 0, 1.385, 0.82], [4, 0.17, 1.64, 0.69], [6, 0.235, 1.48, 0.71], [4, -0.17, 1.64, 0.69], [8, -0.235, 1.48, 0.71], [0, 0, 1.07, -0.7], [10, 0, 1.25, -0.9], [11, 0, 1.5, -1.0], [2, 0.16, 0.86, 0.33], [13, 0.17, 0.56, 0.25], [14, 0.165, 0.2, 0.31], [2, -0.16, 0.86, 0.33], [16, -0.17, 0.56, 0.25], [17, -0.165, 0.2, 0.31], [0, 0.13, 0.9, -0.48], [19, 0.165, 0.59, -0.33], [20, 0.16, 0.33, -0.64], [0, -0.13, 0.9, -0.48], [22, -0.165, 0.59, -0.33], [23, -0.16, 0.33, -0.64], [4, 0, 1.5541, 0.8772]];
  function piv(b) { return [BONES[b][1], BONES[b][2], BONES[b][3]]; }
  // A pose is a list of numbers, so any two can be blended.
  //  0 hips up, 1 hips along, 2 hips pitch, 3 spine pitch, 4 chest pitch, 5 neck pitch, 6 head pitch, 7 jaw, 8 lids, 9 tail up, 10 ear lift
  //  then for front left, front right, back left, back right: out, up, along, foot pitch
  var POSE = {
    stand: [0, 0, 0, 0, 0, 0, 0, 0.12, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0],
    sit: [-0.535, 0.02, -0.72, -0.12, 0.13, 0.3, 0.42, 0.1, 0, -0.75, 0, /**/ 0, 0, -0.1, 0, /**/ 0, 0, -0.1, 0, /**/ 0.07, 0, 0.36, -1.32, /**/ 0.07, 0, 0.36, -1.32],
    lie: [-0.66, -0.02, -0.05, 0.02, 0.02, -0.1, 0.12, 0.05, 0, -0.9, 0, /**/ 0.02, 0, 0.4, -0.85, /**/ 0.02, 0, 0.4, -0.85, /**/ 0.1, 0, 0.32, -1.3, /**/ 0.1, 0, 0.32, -1.3],
    sleep: [-0.68, -0.02, -0.02, 0.05, 0.06, 0.84, -0.66, 0, 1, -1.1, 0, /**/ 0.07, 0, 0.4, -0.85, /**/ 0.07, 0, 0.4, -0.85, /**/ 0.12, 0, 0.32, -1.3, /**/ 0.12, 0, 0.32, -1.3],
    bow: [0.0, -0.08, 0.5, 0.1, 0.02, -0.6, -0.14, 0.4, 0, 0.35, 0.2, /**/ 0.03, 0, 0.36, -0.95, /**/ 0.03, 0, 0.36, -0.95, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0],
    howl: [-0.535, 0.02, -0.76, -0.14, 0.08, 0.04, -0.12, 0.55, 0.75, -0.8, -0.1, /**/ 0, 0, -0.1, 0, /**/ 0, 0, -0.1, 0, /**/ 0.07, 0, 0.36, -1.32, /**/ 0.07, 0, 0.36, -1.32],
    // leaning back on a rope
    tug: [-0.2, -0.16, -0.1, 0.02, 0.06, 0.2, 0.06, 0.02, 0.3, 0.12, 0.3, /**/ 0.05, 0, 0.24, -0.1, /**/ 0.05, 0, 0.1, -0.1, /**/ 0.07, 0, 0.16, 0, /**/ 0.07, 0, 0.04, 0],
    // up on his toes, telling you about it
    bark: [-0.02, 0.02, -0.06, -0.04, -0.02, 0.04, 0.12, 0.2, 0, 0.45, 0.25, /**/ 0.02, 0, 0.05, 0, /**/ 0.02, 0, 0.05, 0, /**/ 0.02, 0, 0, 0, /**/ 0.02, 0, 0, 0],
    // up on his feet after a night's sleep: front down, back up, a long stretch
    stretch: [0.02, -0.14, 0.52, 0.1, 0.04, -0.5, -0.5, 0.55, 0.9, 0.5, -0.05, /**/ 0.03, 0, 0.42, -1.0, /**/ 0.03, 0, 0.42, -1.0, /**/ 0, 0, -0.05, 0, /**/ 0, 0, -0.05, 0],
    eat: [0, 0, 0.06, 0.08, 0.08, 1.05, 0.25, 0.15, 0.3, 0, 0, /**/ 0, 0, 0.05, 0, /**/ 0, 0, 0.0, 0, /**/ 0, 0, 0, 0, /**/ 0, 0, 0, 0],
  };
  var NP = POSE.stand.length;

  function Dog(coat, size) {
    this.x = 0; this.z = 0; this.yaw = 0; this.y = 0; this.v = 0; this.phase = 0; this.hop = 0; this.hopV = 0;
    this.pose = POSE.stand.slice(); this.size = size || 1; this.coat = coat; this.run = 0;
    this.hy = 0; this.hp = 0; this.wag = 1; this.wagP = 0; this.blink = 0; this.nextBlink = 2; this.tilt = 0; this.tiltTo = 0; this.moon = 0;
    this.u = new Float32Array(78 * 4); this.m = trs([0, 0, 0]); this.sway = 0; this.earV = 0; this.ear = 0; this.say = 0; this.turn = 0; this.held = 0; this.tw = 0; this.seed = Math.random() * 10;
  }
  Dog.prototype.toward = function (want, k) { for (var i = 0; i < NP; i++) this.pose[i] += (want[i] - this.pose[i]) * k; };
  // walk to a spot; returns true once there
  Dog.prototype.go = function (x, z, dt, top, yaw) {
    var dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz), want = clamp((d - 0.06) * 2.6, 0, top || 9), turn = 0;
    if (d > 0.14) { turn = wrapA(Math.atan2(dx, dz) - this.yaw); want *= clamp(1.15 - Math.abs(turn) * 0.62, 0.12, 1); }
    else if (yaw !== undefined) { turn = wrapA(yaw - this.yaw); want = 0; }
    var rate = clamp(turn * 6, -5.5, 5.5) * (d > 0.14 ? 1 : 0.62), st = rate * dt; if (Math.abs(st) > Math.abs(turn)) st = turn;
    this.yaw += st; this.turn = dt > 0 ? st / dt : 0;
    this.v += (want - this.v) * damp(want > this.v ? 5 : 8, dt);
    var step = Math.min(this.v * dt, d); this.x += Math.sin(this.yaw) * step; this.z += Math.cos(this.yaw) * step;
    return d < 0.2 && (yaw === undefined || Math.abs(turn) < 0.12);
  };
  Dog.prototype.solve = function (t, dt, look, still) {
    var P = this.pose, sp = this.v / this.size, walk = smooth(0.1, 0.9, sp), turnStep = clamp(Math.abs(this.turn || 0) * 0.28, 0, 0.8) * (1 - walk), g = Math.max(walk, turnStep), gal = smooth(5, 7.6, sp), i;
    this.run += (g - this.run) * damp(9, dt); var r = this.run;
    var stride = mix(0.95, 2.7, clamp(sp / 9, 0, 1)); this.phase += dt * (sp > 0.1 ? sp / stride : turnStep * 1.5);
    var ph = this.phase, duty = mix(0.56, 0.36, clamp(sp / 8, 0, 1)), A = Math.min(stride * duty / 2, mix(0.3, 0.46, gal)) * mix(0.35, 1, walk);
    var off = [0, 0.5, 0.5, 0].map(function (o, n) { return mix(o, [0.5, 0.62, 0, 0.11][n], gal); });
    var bob = r * mix(0.02 * Math.cos(ph * TAU * 2), 0.075 * Math.cos((ph - 0.05) * TAU), gal), rock = r * gal * 0.16 * Math.sin((ph + 0.12) * TAU), flex = r * gal * 0.2 * Math.cos((ph + 0.1) * TAU);
    var br = Math.sin(t * 1.9 + this.seed) * (1 - r);
    // gravity for hops
    if (this.hop > 0 || this.hopV > 0) { this.hopV -= 13 * dt; this.hop = Math.max(0, this.hop + this.hopV * dt); if (this.hop === 0) this.hopV = 0; }

    // where he looks, as a turn and a nod from straight ahead
    var ty = 0, tp = 0;
    if (look) { var lx = look[0] - this.x, lz = look[2] - this.z, a = wrapA(Math.atan2(lx, lz) - this.yaw), hy = this.y + 1.5 * this.size + P[0] * 0.6; if (Math.abs(a) < 2.3) { ty = clamp(a, -1.15, 1.15); tp = clamp(-Math.atan2(look[1] - hy, Math.hypot(lx, lz)), -0.5, 0.55); } }
    this.hy += (ty - this.hy) * damp(5, dt); this.hp += (tp - this.hp) * damp(5, dt);
    this.tilt += (this.tiltTo - this.tilt) * damp(6, dt);
    if (!still) { this.nextBlink -= dt; if (this.nextBlink < 0) { this.blink = 1; this.nextBlink = 1.6 + Math.random() * 3.6; } }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    this.wagP += dt * mix(6, 13, clamp(this.wag, 0, 1)); var wag = Math.sin(this.wagP) * mix(0.12, 0.62, clamp(this.wag, 0, 1)) * (1 - 0.6 * gal);
    this.earV += ((-(bob * 5 + this.hop * 0.9 + this.turn * 0.02) - this.ear) * 90 - this.earV * 9) * Math.min(dt, 0.03); this.ear += this.earV * Math.min(dt, 0.03);
    var ear = clamp(this.ear, -0.5, 0.8) + P[10] + r * gal * 0.42;

    var G = [], T = [], self = this;
    function set(b, R) { var p = BONES[b][0]; if (p < 0) return; var d = sub(piv(b), piv(p)); G[b] = m3(G[p], R); T[b] = addv(T[p], m3v(G[p], d)); }
    G[0] = R3(P[2] + rock, wag * 0.07 * (1 - r), (r * (1 - gal) * 0.035 * Math.sin(ph * TAU))); T[0] = [0, 0.95 + P[0] + bob, -0.46 + P[1]];
    set(1, R3(P[3] + flex + br * 0.006, wag * -0.04, 0));
    set(2, R3(P[4] - flex * 0.7 - rock * 0.55 + br * 0.008, this.hy * 0.1, 0));
    set(3, R3(P[5] - flex * 0.4 - rock * 0.5 + r * (1 - gal) * 0.035 * Math.sin(ph * TAU * 2) + r * mix(0.1, 0.42, gal) + this.hp * 0.32 + br * 0.01, this.hy * 0.4, 0));
    // a bark is a jaw and a nod, gone in a fifth of a second
    this.say = Math.max(0, this.say - dt * 5); var say = Math.sin(this.say * PI);
    set(4, R3(P[6] - say * 0.2 - r * mix(0.06, 0.32, gal) + this.hp * 0.68, this.hy * 0.52, this.tilt));
    set(5, R3(P[7] * (0.62 + 0.38 * Math.sin(t * (P[7] > 0.3 && P[8] < 0.5 ? 14 : 2.2))) + r * 0.22 + 0.015 + say * 0.5, 0, 0));
    [[6, 7, 1], [8, 9, -1]].forEach(function (e) { var tw = Math.max(0, Math.sin(t * 0.9 + e[2] * 1.7 + self.seed) - 0.965) * 6; set(e[0], R3(-0.1 * r, 0, e[2] * (0.02 + ear * 0.55 + tw * 0.4))); set(e[1], R3(-0.12 * r, 0, e[2] * (ear * 0.75 + tw * 0.25))); });
    set(10, R3(P[9] * 0.9 + r * mix(0.1, -0.45, gal), wag * 0.55, 0)); set(11, R3(P[9] * 0.35 - 0.1 * gal, wag * 0.5, 0)); set(12, R3(P[9] * 0.2, wag * 0.6, 0));
    set(25, R3(Math.max(P[8], Math.sin(Math.min(this.blink, 1) * PI)) * 2.15 - 0.8, 0, 0));

    // legs: put each paw down, then bend the leg to reach it
    var LEG = [[13, 14, 15, 1, 0.42], [16, 17, 18, 1, 0.42], [19, 20, 21, -1, -0.52], [22, 23, 24, -1, -0.52]];
    for (i = 0; i < 4; i++) {
      var L = LEG[i], q = 11 + i * 4, s = i % 2 ? -1 : 1, u = ((ph + off[i]) % 1 + 1) % 1, fz, fy = 0, fp = 0;
      if (u < duty) { fz = mix(A, -A, u / duty); fp = smooth(0.7, 1, u / duty) * 0.35; } else { var w = (u - duty) / (1 - duty), e = w * w * (3 - 2 * w); fz = mix(-A, A, e); fy = Math.sin(w * PI) * mix(0.13, 0.24, gal); fp = Math.sin(Math.min(w * 1.25, 1) * PI) * (L[3] > 0 ? 1.0 : 0.62) + (1 - smooth(0, 0.3, w)) * 0.35; }
      fz *= r; fy *= r; fp *= r;
      var U = piv(L[0]), M = piv(L[1]), K = piv(L[2]), par = BONES[L[0]][0], hip = addv(T[par], m3v(G[par], sub(U, piv(par))));
      var pitch = P[q + 3] + fp, toe = [K[0], 0.0, L[4]], Rf = R3(pitch, 0, 0), ank = addv(m3v(Rf, sub(K, toe)), toe);
      if (P[q + 3] < -0.6) ank[1] = Math.max(ank[1], 0.06);
      ank = [ank[0] + s * P[q], ank[1] + P[q + 1] + fy, ank[2] + P[q + 2] + fz];
      var l1 = Math.hypot.apply(null, sub(M, U)), l2 = Math.hypot.apply(null, sub(K, M)), d3 = sub(ank, hip), D = Math.hypot(d3[0], d3[1], d3[2]), mx = (l1 + l2) * 0.997;
      if (D > mx) { d3 = d3.map(function (v) { return v * mx / D; }); ank = addv(hip, d3); D = mx; }
      D = Math.max(D, Math.abs(l1 - l2) + 0.02);
      var dir = norm(d3), pole = L[3] > 0 ? [s * 0.12, 0, -1] : [s * 0.22, 0.12, 1], pp = norm(addv(pole, dir, -dot(pole, dir))), ca = clamp((l1 * l1 + D * D - l2 * l2) / (2 * l1 * D), -1, 1), sa = Math.sqrt(1 - ca * ca);
      var kn = addv(addv(hip, dir, l1 * ca), pp, l1 * sa);
      G[L[0]] = turnTo(sub(M, U), sub(kn, hip), pp, L[3]); T[L[0]] = hip;
      G[L[1]] = turnTo(sub(K, M), sub(ank, kn), pp, L[3]); T[L[1]] = kn;
      G[L[2]] = Rf; T[L[2]] = ank;
    }
    for (i = 0; i < 26; i++) { var b = piv(i), R = G[i], o = i * 12, tt = sub(T[i], m3v(R, b)); for (var c = 0; c < 3; c++) { this.u[o + c * 4] = R[c * 3]; this.u[o + c * 4 + 1] = R[c * 3 + 1]; this.u[o + c * 4 + 2] = R[c * 3 + 2]; this.u[o + c * 4 + 3] = tt[c]; } }
    this.y = ground(this.x, this.z); this.m = trs([this.x, this.y + this.hop, this.z], this.yaw, this.size);
    this.headAt = addv([this.x, this.y + this.hop, this.z], m3v(R3(0, this.yaw, 0), addv(T[4], m3v(G[4], [0, 0.03, 0.4]))), 1);
  };
  // ======================================================================
  // his person: out for a run. Solid pieces on joints; the feet are placed
  // and the legs bent to reach them, the way his are.
  // ======================================================================
  function Person() {
    this.x = 0; this.z = 0; this.yaw = 0; this.phase = 0.15; this.out = []; var P = this.parts = {}, B;
    function part(n, f) { B = new Build(); f(B); P[n] = B; }
    part('hips', function (b) { b.egg(0, 0.02, 0, 0.255, [0.98, 0.86, 0.76], C.ink, 7); });
    part('chest', function (b) { var f = b.v.length; b.lathe(0, 0, 0, [[0, -0.04], [0.2, -0.03], [0.205, 0.08], [0.2, 0.2], [0.225, 0.4], [0.262, 0.58], [0.25, 0.7], [0.17, 0.79], [0.085, 0.83], [0, 0.835]], C.lav, 7, 32); b.stretch(f, [0, 0, 0], [1.06, 1, 0.7]); b.box(0, 0.42, -0.172, 0.2, 0.03, 0.012, C.cream, 7, 0.004); b.box(0, 0.36, -0.166, 0.12, 0.03, 0.012, C.cream, 7, 0.004); });
    part('head', function (b) {
      b.limb(0.2, [[0, 0.075], [0.1, 0.07], [0.2, 0.085]], C.skin, 8); b.egg(0, 0.2, 0.03, 0.185, [0.84, 1.1, 0.98], C.skin, 8); b.egg(0, 0.1, 0.075, 0.11, [0.86, 0.8, 0.9], C.skin, 8); b.ball(0, 0.185, 0.215, 0.028, C.skin, 8, 14);
      b.egg(0, 0.215, -0.03, 0.2, [0.86, 1.02, 0.94], C.hair, 7); for (var s = -1; s < 2; s += 2) b.egg(s * 0.158, 0.175, 0.02, 0.036, [0.5, 1.1, 0.8], C.skin, 8, 14);
      var f = b.v.length; b.lathe(0, 0.27, 0.0, [[0.196, 0], [0.198, 0.03], [0.185, 0.1], [0.13, 0.165], [0.05, 0.19], [0, 0.192]], C.cream, 7, 32); b.stretch(f, [0, 0.27, 0], [0.88, 1, 1.02]); b.egg(0, 0.285, 0.19, 0.15, [0.92, 0.12, 1.08], C.cream, 7);
      b.egg(0, 0.225, 0.19, 0.115, [1.1, 0.34, 0.34], C.dark, 2); // sunglasses
    });
    part('tail', function (b) { b.limb(0.4, [[0, 0.05], [0.1, 0.075], [0.26, 0.06], [0.4, 0.018]], C.hair, 7); });
    part('thigh', function (b) { b.limb(0.7, [[0, 0.15], [0.2, 0.145], [0.45, 0.118], [0.7, 0.092]], C.skin, 8); b.lathe(0, -0.34, 0, [[0.158, 0], [0.176, 0.0], [0.176, 0.2], [0.166, 0.36], [0.1, 0.46], [0, 0.47]], C.ink, 7, 26); });
    part('shin', function (b) { b.limb(0.66, [[0, 0.092], [0.18, 0.104], [0.42, 0.07], [0.66, 0.055]], C.skin, 8); b.lathe(0, -0.7, 0, [[0.06, 0], [0.068, 0.02], [0.074, 0.15], [0.066, 0.155]], C.cream, 7, 20); });
    part('foot', function (b) { shoe(b, 0, -0.13, 0.035, 0); });
    part('arm', function (b) { b.limb(0.46, [[0, 0.085], [0.2, 0.075], [0.46, 0.058]], C.skin, 8); b.lathe(0, -0.2, 0, [[0.082, 0], [0.098, 0.0], [0.096, 0.14], [0.092, 0.22], [0.06, 0.285], [0, 0.295]], C.lav, 7, 24); });
    part('fore', function (b) { b.limb(0.4, [[0, 0.058], [0.12, 0.06], [0.4, 0.038]], C.skin, 8); b.egg(0, -0.47, 0.01, 0.062, [0.72, 1.15, 0.95], C.skin, 8, 18); });
    part('watch', function (b) { b.limb(0.4, [[0, 0.058], [0.12, 0.06], [0.4, 0.038]], C.skin, 8); b.egg(0, -0.47, 0.01, 0.062, [0.72, 1.15, 0.95], C.skin, 8, 18); b.lathe(0, -0.385, 0, [[0.045, 0], [0.05, 0.004], [0.05, 0.036], [0.045, 0.04]], C.dark, 0, 18); b.box(0.052, -0.365, 0, 0.022, 0.08, 0.07, C.dark, 2, 0.012); b.box(0.065, -0.365, 0, 0.004, 0.058, 0.05, C.lav, 7, 0); });
  }
  Person.prototype.solve = function (t, dt, v) {
    var stride = 1.75, d = 0.36, A = stride * d / 2, self = this, out = this.out = []; this.phase += dt * v / stride; var ph = this.phase, sw = Math.sin(ph * TAU);
    var base = trs([this.x, ground(this.x, this.z), this.z], this.yaw);
    function put(n, R, p) { out.push([n, mul(base, new Float32Array([R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, p[0], p[1], p[2], 1]))]); }
    var hip = [0, 1.44 + 0.05 * Math.cos((ph + 0.07) * TAU * 2), 0], Hp = R3(0.08, sw * 0.12, 0), Ch = R3(0.17, -sw * 0.2, 0);
    put('hips', Hp, hip); var waist = addv(hip, m3v(Hp, [0, 0.1, 0])); put('chest', Ch, waist);
    var nk = addv(waist, m3v(Ch, [0, 0.86, 0.02])); put('head', R3(0.03, this.look || 0, 0), nk);
    put('tail', R3(-0.55 - 0.16 * Math.cos((ph + 0.2) * TAU * 2), sw * 0.3, sw * 0.22), addv(nk, m3v(R3(0.03, this.look || 0, 0), [0, 0.27, -0.19])));
    [1, -1].forEach(function (s) {
      var u = ((ph + (s > 0 ? 0 : 0.5)) % 1 + 1) % 1, z, y = 0, pt; // the foot, by where it is in the stride
      if (u < d) { var k = u / d; z = mix(A, -A, k); pt = mix(-0.12, 0, smooth(0, 0.3, k)) + smooth(0.55, 1, k) * 0.62; y = smooth(0.6, 1, k) * 0.07; }
      else { var w = (u - d) / (1 - d); z = mix(-A, A + 0.05, smooth(0.0, 0.95, w)) + Math.sin(w * PI) * 0.06; y = 0.07 * (1 - w) + Math.sin(Math.pow(w, 0.8) * PI) * 0.46; pt = mix(0.62, -0.12, smooth(0.3, 1, w)) + Math.sin(w * PI) * 0.62; }
      var h = addv(hip, m3v(Hp, [s * 0.125, -0.03, 0])), an = [s * 0.085, 0.13 + y, z], q = sub(an, h), L = Math.min(Math.hypot(q[0], q[1], q[2]), 1.355), a = Math.acos(clamp((0.49 + L * L - 0.4356) / (1.4 * L), -1, 1)), dir = Math.atan2(-q[2], -q[1]), th = dir - a;
      var side = Math.atan2(q[0], -q[1]) * 0.9, kn = addv(h, m3v(R3(th, 0, side), [0, -0.7, 0])), e = sub(an, kn), sh = Math.atan2(-e[2], -e[1]);
      put('thigh', R3(th, 0, side), h); put('shin', R3(sh, 0, side * 0.6), kn); put('foot', R3(pt, s * 0.08, 0), addv(kn, m3v(R3(sh, 0, side * 0.6), [0, -0.66, 0])));
      var ar = Math.sin((ph + (s > 0 ? 0.5 : 0) + 0.1) * TAU), jo = addv(waist, m3v(Ch, [s * 0.262, 0.67, 0])), Ar = m3(Ch, R3(-0.12 - ar * 0.66, 0, s * 0.16)), el = addv(jo, m3v(Ar, [0, -0.46, 0]));
      put('arm', Ar, jo); put(s > 0 ? 'watch' : 'fore', m3(Ar, R3(-1.5 - ar * 0.26, 0, -s * 0.42)), el);
    });
  };

  // the turn that takes a bone from how it was sculpted (from) to where it points now (to)
  function basis(d, f) { var y = norm(d), z = norm(addv(f, y, -dot(f, y))), x = cross(y, z); return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]]; }
  function turnTo(from, to, pole, s) { var A = basis(from, [0, 0, -s]), B = basis(to, pole), t = [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]; return m3(B, t); }

  window.HoundWorldParts = { clamp: clamp, mix: mix, smooth: smooth, mixA: mixA, sub: sub, addv: addv, dot: dot, cross: cross, norm: norm, damp: damp, rng: rng, hex: hex, mul: mul, lookAt: lookAt, persp: persp, ortho: ortho, trs: trs, STOPS: STOPS, LEGS: LEGS, DUSK: DUSK, NIGHT: NIGHT, m3v: m3v, R3: R3, trail: trail, frame: frame, FR: FR, at: at, faceYaw: faceYaw, distTrail: distTrail, trailDist: trailDist, TS: TS, ground: ground, lightAt: lightAt, MOON: MOON, SUNRISE: SUNRISE, SUNSET: SUNSET, HEAD: HEAD, SH: SH, Build: Build, C: C, home: home, house: house, Person: Person, bowl: bowl, fence: fence, rocks: rocks, POSE: POSE, Dog: Dog };
})();
