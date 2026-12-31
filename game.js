'use strict';

// Arctic Curling. The simulation uses sheet coordinates, with the button at (0, 0).
const PI = Math.PI, TAU = PI * 2;
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
const norm = (x, y) => Math.hypot(x, y);
function randomSource(seed) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
}

// Drawing primitives. Render the expensive static artwork once per layout.
const canvas = document.getElementById('game');
const controls = document.getElementById('controls');
const statusText = document.getElementById('status');
let g = canvas.getContext('2d', {alpha: false});
let W, H, scale, landscape, cover, ice, logo, specks, redHero, yellowHero;
const INK = '#051e3a', CYAN = '#5feeff', GOLD = '#ffda54', PALE = '#c4e6ff';
function layer(w, h, paint, density = 1) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * density);
  c.height = Math.ceil(h * density);
  const last = g;
  g = c.getContext('2d');
  g.scale(density, density);
  paint();
  g = last;
  return c;
}
function stops(gradient, colors) {
  colors.forEach((c, i) => Array.isArray(c) ? gradient.addColorStop(c[0], c[1])
    : gradient.addColorStop(i / (colors.length - 1), c));
  return gradient;
}
const linear = (x, y, u, v, ...colors) => stops(g.createLinearGradient(x, y, u, v), colors);
const vertical = (y, h, ...colors) => linear(0, y, 0, y + h, ...colors);
const radial = (x, y, r, ...colors) => stops(g.createRadialGradient(x, y, 0, x, y, r), colors);
function rect(x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
function paint(fill, stroke, lw) {
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function box(x, y, w, h, r, fill, stroke, lw = 1) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  paint(fill, stroke, lw);
}
function oval(x, y, rx, ry, fill, stroke, lw = 1) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, 0, 0, TAU);
  paint(fill, stroke, lw);
}
function dot(x, y, r, fill, stroke, lw) { oval(x, y, r, r, fill, stroke, lw); }
function poly(points, fill, stroke, lw = 1, close = true) {
  g.beginPath();
  g.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) g.lineTo(points[i], points[i + 1]);
  if (close) g.closePath();
  paint(fill, stroke, lw);
}
function line(x, y, u, v, color, lw = 1) {
  poly([x, y, u, v], null, color, lw, false);
}
function glow(x, y, rx, ry, color) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  rect(-1, -1, 2, 2, radial(0, 0, 1, color, color.slice(0, 7) + '00'));
  g.restore();
}
function sparkle(x, y, r, intensity = 1) {
  g.save();
  g.globalAlpha *= intensity;
  glow(x, y, r * 1.45, r * 1.45, '#70eaffb0');
  poly([x, y-r, x+r*.10, y-r*.13, x+r*.85, y, x+r*.1, y+r*.12,
    x, y+r, x-r*.1, y+r*.12, x-r*.85, y, x-r*.1, y-r*.13], '#ffffff');
  dot(x, y, r * .11, 'white');
  g.restore();
}
function label(text, x, y, size, color = 'white', weight = 700, align = 'center', spacing = 0, italic = false) {
  g.save();
  g.translate(x, y);
  if (italic) g.transform(1, 0, -.15, 1, 0, 0);
  g.font = (weight >= 600 ? 'bold ' : '') + size + 'px Arial, sans-serif';
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.strokeStyle = color;
  g.lineWidth = size * .037;
  g.lineJoin = 'round';
  function put(s, dx) {
    if (weight > 700) g.strokeText(s, dx, size * .04);
    g.fillText(s, dx, size * .04);
  }
  if (spacing) {
    const widths = [...text].map(c => g.measureText(c).width);
    const width = widths.reduce((a, b) => a+b, 0) + (widths.length - 1)*spacing;
    let dx = align === 'center' ? -width/2 : align === 'right' ? -width : 0;
    g.textAlign = 'left';
    [...text].forEach((c, i) => { put(c, dx); dx += widths[i]+spacing; });
  } else put(text, 0);
  g.restore();
}

// A cut, italic display alphabet for the two-line team-style wordmark.
const glyphs = {
  A: [79, [0,100,20,0,60,0,79,100,52,100,49,81,29,81,26,100], [32,60,46,60,39,20]],
  R: [74, [0,100,0,0,59,0,72,13,72,51,58,64,74,100,45,100,32,67,26,67,26,100],
    [26,21,26,46,42,46,46,42,46,25,42,21]],
  C: [72, [14,0,58,0,72,14,72,37,45,37,45,25,42,22,30,22,27,25,27,75,30,78,42,78,45,75,45,62,72,62,72,86,58,100,14,100,0,86,0,14]],
  T: [72, [0,0,72,0,72,23,50,23,50,100,22,100,22,23,0,23]],
  I: [28, [0,0,28,0,28,100,0,100]],
  U: [74, [0,0,27,0,27,75,30,78,44,78,47,75,47,0,74,0,74,86,60,100,14,100,0,86]],
  L: [62, [0,0,27,0,27,77,62,77,62,100,0,100]],
  N: [77, [0,0,25,0,52,51,52,0,77,0,77,100,52,100,25,49,25,100,0,100]],
  G: [74, [14,0,60,0,74,14,74,34,47,34,47,25,44,22,30,22,27,25,27,75,30,78,45,78,48,75,48,62,37,62,37,44,74,44,74,86,60,100,14,100,0,86,0,14]]
};
function word(text, center, y, w, h, bottom) {
  const gap = 6;
  const units = [...text].reduce((sum, c) => sum + glyphs[c][0] + gap, -gap);
  g.save();
  g.translate(center - w/2 + h*.11, y);
  g.transform(w/units, 0, -.22*h/100, h/100, 0, 0);
  g.lineJoin = 'round';
  const path = new Path2D();
  let x = 0;
  for (const c of text) {
    const [width, ...shapes] = glyphs[c];
    for (const pts of shapes) {
      path.moveTo(x+pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) path.lineTo(x+pts[i], pts[i+1]);
      path.closePath();
    }
    x += width + gap;
  }
  function stamp(dx, dy, fill, edge, width) {
    g.save(); g.translate(dx, dy);
    if (edge) { g.lineWidth = width; g.strokeStyle = edge; g.stroke(path); }
    g.fillStyle = fill;
    g.fill(path, 'evenodd');
    g.restore();
  }
  stamp(-2, 10, '#041535', '#041535', 15);
  stamp(0, 0, '#041535', '#041535', 14);
  for (let i = 8; i >= 1; i--) stamp(0, i, bottom ? '#1170bd' : '#70aed7');
  stamp(0, 0, bottom ? vertical(0, 100, '#cbffff', '#70f6ff', '#25d7ff', '#20a6fa')
    : vertical(0, 100, 'white', 'white', '#d8f2ff'), '#e5ffff', 1.6);
  g.restore();
}
function makeLogo() {
  return layer(660, 376, () => {
    // Summit, flanking peaks and tapered streaks.
    for (const side of [-1, 1]) {
      g.save();
      g.translate(350, 0); g.scale(side, 1);
      poly([73, 68, 211, 73, 84, 78], '#37d6ff');
      poly([72, 57, 166, 61, 79, 64], '#93f9ff');
      g.restore();
    }
    poly([260,78,305,31,320,42,352,4,386,41,401,28,442,78], '#09254c');
    poly([275,71,305,35,319,47,296,67,307,48], '#c1f9ff');
    poly([303,77,352,9,411,78,377,52,380,64,352,34,340,57,339,48], 'white');
    poly([353,35,374,71,354,57,328,78], '#43cfff');
    poly([388,45,400,33,431,72,403,49,407,62], '#7feeff');
    word('ARCTIC', 346, 89, 484, 117, false);
    word('CURLING', 322, 211, 596, 130, true);
    sparkle(158, 89, 18);
    sparkle(540, 211, 12);
    sparkle(102, 343, 10);
  }, 2);
}

function aurora(rand) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  glow(W*.7, 310, W*.58, 340, '#004989b0');
  glow(W*.45, 160, W*.19, 200, '#382b8575');
  for (let band = 0; band < 3; band++) {
    const mint = band !== 0;
    const phase = band * 2.4;
    const samples = 1900;
    for (let i = 0; i < samples; i++) {
      const t = i / samples;
      const x = W*(t*1.1 - .05);
      const wave = Math.sin(10*t+phase) * 31 + Math.sin(21*t+phase)*17;
      const y = band === 0 ? 180 + wave + 44*Math.cos(6*t) :
        band === 1 ? 167+wave+66*Math.sin(10*t-4) : 385 + wave + 72*Math.cos(5*t);
      const strength = .48+.23*Math.sin(15*t+phase)+.12*Math.sin(60*t)+.1*Math.cos(139*t);
      const h = 105+150*strength+rand()*25;
      const tilt = (.48-t)*.56;
      g.globalAlpha = (.31+rand()*.37)*strength*(band === 1 ? 1.62 : .79);
      const grad = vertical(y-h, h+36, '#3935ff00', [.49, mint?'#00ae8855':'#6445da88'],
        [.83, mint?'#1cff97c9':'#3182ee99'], [.91, mint?'#08c5a943':'#1d6bee44'], '#00cbff00');
      poly([x,y+36, x+2*W/samples,y+36, x+tilt*h+1.8*W/samples,y-h, x+tilt*h,y-h], grad);
    }
  }
  g.restore();
}

// Subdivide a mountain edge into a fractured skyline or a snow gully.
function ridge(x, y, u, v, rough, depth, rand) {
  if (!depth) return [x,y];
  const mx = (x+u)/2 + (rand()-.5)*rough*.66;
  const my = (y+v)/2 + (rand()-.5)*rough;
  return ridge(x,y,mx,my,rough*.57,depth-1,rand)
    .concat(ridge(mx,my,u,v,rough*.57,depth-1,rand));
}
function mountain(cx, top, w, base, rand, far) {
  const h = base-top;
  const left = ridge(cx-w,base,cx,top,w*.22,7,rand);
  const right = ridge(cx,top,cx+w,base,w*.18,7,rand);
  const full = [...left,...right,cx+w,base];
  g.save();
  poly(full, vertical(top,h,far?'#5a90cc':'#3769ac',far?'#548acc':'#133470'));
  g.clip();
  for (const sign of [-1,1]) {
    const lit = sign === -1;
    const edge = lit ? left : right;
    const spine = ridge(cx, top, cx-w*.14,base,w*.25,6,rand);
    if(lit) poly([...edge,...spine,cx-w*.14,base], vertical(top,h,'#d6fcff','#74c4ee','#3a75ba'));
    const face = lit ? ['#78c6eb','#b1edfa','#3f76b6','#5197d6','#ecffff']
      : ['#163d85','#2455a1','#3675c0','#4f9ad6','#bbf4ff'];
    for(let i = 0; i < 95; i++) {
      const n = Math.floor(rand()*edge.length/2)*2;
      const x = edge[n], y = edge[n+1];
      const c = face[Math.floor(rand()*face.length)];
      const len = (base-y)*(.1+.76*rand());
      const u = x+len*(rand()-.43)*sign*.85, v = y+len;
      const a = ridge(x,y,u,v,len*.29,4,rand);
      const b = ridge(u,v,x+sign*w*(.008+.12*rand()),y-11,len*.19,4,rand);
      g.globalAlpha = .28+rand()*.66;
      poly([...a,...b,x+sign*w*.08,y-19], c);
    }
    g.globalAlpha = 1;
    poly(edge, null, '#acfbff', 2, false);
  }
  rect(cx-w,top,2*w,h,vertical(top,h,'#4067ff00', '#4575cd44', '#80bef7bb'));
  g.restore();
}
function pine(x, y, h, col, rand, snowy) {
  rect(x-h*.011, y-h*.87, h*.022, h*.87, col);
  const w = h*(.11+rand()*.098);
  for(let i=0;i<10;i++) {
    const d=i/10, y0=y-h*(1-.8*d), span=w*(.18+d)*(.8+.3*rand());
    for(const s of [-1,1]) {
      const tip=x+s*span, end=y0+h*(.13+.1*d)*(.65+.4*rand());
      poly([x,y0, tip,end, x+s*span*.71,end-h*.015, x+s*span*.79,end+h*.015,
        x+s*span*.21,end-h*.013, x,end+h*.025], col);
      if(snowy && s<0) poly([x,y0, tip,end, x-span*.41,end-h*.021], '#84ceff71');
    }
  }
}
function drawLandscape() {
  const rand = randomSource(112);
  rect(0,0,W,H,vertical(0,430,'#030d2a','#0b275f','#2566ad','#8ce4f7'));
  aurora(rand);
  for(let i=0;i<800;i++) {
    const x=rand()*W, y=rand()*347;
    if (i%52===0) sparkle(x,y,3+rand()*5,.35+rand()*.6);
    else dot(x,y,.25+rand()*.96,'rgba(218,250,255,'+rand()+')');
  }
  glow(W*.69,305,400,130,'#9cfff895');
  for(let i=0;i<10;i++) mountain(W*i/9,265+rand()*60,184,398,rand,true);
  for(const [t,y,w] of [[0,238,.19],[.3,215,.17],[.55,280,.13],[.92,226,.17],[.79,247,.14],[.665,167,.19],[.46,253,.12]]) {
    mountain(t*W,y,w*W,402,rand,false);
  }
  for(let k=0;k<3;k++) {
    const y=x=>365+k*22+Math.sin(x*.012+k)*13+Math.cos(x*.024-k)*7
      - 85*(k+1)/3*Math.pow(Math.abs(x/W-.55)*1.9,5);
    const col=['#1c5493','#0d3c78','#062552'][k];
    const points=[0,430];
    for(let x=0;x<W+10;x+=5) points.push(x,y(x));
    poly([...points,W,430],col);
    for(let x=0;x<W+6;x+=1.8+rand()*5)
      pine(x,y(x)+7,(9+k*9+rand()*(k+1)*12)*(1+Math.pow(Math.abs(x/W-.56)*2,7)*3),col,rand,k===2);
  }
  // Distant pinpoints of light along the shore.
  for(let i=0;i<44;i++) {
    const x=rand()*W, y=395+rand()*14;
    glow(x,y,7,6,'#ffbf6375'); dot(x,y,1.2,'#ffeab1');
  }
  rect(0,415,W,H-415,vertical(415,H-415,'#76d5ff','#307ccf','#1658a5','#062051'));
  rect(0,414,W,4,'#cefdff');
  glow(W*.77,480,W*.38,152,'#79fbffb0');
  for(let i=0;i<2100;i++) {
    const x=rand()*W,y=419+Math.pow(rand(),2)*420;
    rect(x,y,rand()*90,.3+rand(),rand()>.35?'#beffff24':'#0b32963a');
  }
}

// The hero stone is a surface of revolution. Scan its profile from base to
// shoulder, shading each visible strip with a cool rim and a polished band.
function granite() {
  const N = 420;
  return layer(N*2, N*1.28, () => {
    const image = g.createImageData(N*2, Math.ceil(N*1.28)), data = image.data;
    const random = randomSource(407);
    const silhouette = new Int16Array(2*N).fill(Math.ceil(N*1.28));
    const noise = Float32Array.from({length: 65536}, () => random()-.5);
    const fleck = (i, j) => noise[((i*13+j*541) ^ (i*719)) & 65535];
    for(let k = 0; k <= N*4; k++) {
      const z = .68*k/(N*4);
      let r = 1, slope = 0;
      if (z < .27) {
        const u = (z-.27)/.27;
        r = .72+.28*Math.sqrt(1-u*u);
        slope = -.28/.27*u/Math.sqrt(1.00001-u*u);
      } else if (z > .405) {
        const u = (z-.405)/.275;
        r = .61+.39*Math.sqrt(Math.max(0,1-u*u));
        slope = -.39/.275*u/Math.sqrt(1.00001-u*u);
      }
      const inv = 1/Math.sqrt(1+slope*slope);
      const band = z>.27 && z<.405;
      for(let i = Math.ceil(-N*r); i < N*r; i++) {
        const u = i/(N*r);
        const d = Math.sqrt(1-u*u);
        const j = Math.round((.99-z+.294*r*d)*N);
        const idx = 4*(N+i+j*N*2);
        if (z > .405) {
          const back = Math.round((.99-z-.294*r*d)*N);
          silhouette[i+N] = Math.min(silhouette[i+N],back);
        }
        const lit = Math.max(0,inv*(-u*.65+d*.19-slope*.77));
        const edge = Math.pow(1-d,3);
        const low = Math.max(0,1-z/.31);
        const grain = random()-.5 + fleck(i>>1,j>>1) + .67*fleck(i>>2,j>>2) + .35*fleck(i>>3,j>>3);
        const flash = Math.pow(Math.max(0,-.64*u+.768*d),36);
        const glint = Math.pow(Math.max(0,.9*u+.435*d),15);
        let c = 36+lit*118 + (band?29:0) + grain*(band?47:91)*(.4+lit*.7);
        c += (flash*.7+glint)*(band?56:35) + (edge*120);
        c *= 1-low*.87;
        const shine = 95*Math.pow(Math.max(0,inv*(-u*.55+d*.58-slope*.60)),52);
        if(Math.abs(z-.407)<.004 || Math.abs(z-.272)<.004) c+=36;
        if(Math.abs(z-.414)<.003 || Math.abs(z-.264)<.003) c-=32;
        data[idx] = c*.91+shine;
        data[idx+1] = c+shine+5+edge*53;
        data[idx+2] = c*1.1+shine+17+edge*99;
        data[idx+3] = 255;
      }
    }
    // The far shoulder is visible between the plate and the side of the
    // stone. Work inward from the projected outline to the near surface.
    for(let i=0;i<2*N;i++) {
      const u=i/N-1;
      const midBand=(.585+.294*Math.sqrt(1-u*u))*N;
      for(let y=silhouette[i];y<midBand;y++) {
        const offset=(y*2*N+i)*4;
        if(data[offset+3]) continue;
        const rim=76*Math.exp(-(y-silhouette[i])*.13);
        const grain=random()-.5+fleck(i>>1,y>>1)+.67*fleck(i>>2,y>>2);
        const c=156-48*u+grain*86;
        data[offset]=c*.86+rim;
        data[offset+1]=c+rim;
        data[offset+2]=c*1.13+17+rim;
        data[offset+3]=255;
      }
    }
    g.putImageData(image,0,0);
    // Upper granite annulus under the colored cap.
    g.save();
    oval(N,.31*N,.61*N,.18*N,'#9cb3c8'); g.clip();
    for(let i=0;i<16000;i++) rect(random()*2*N,random()*.5*N,3,2,i%2?'#01172e66':'#e8faff77');
    g.restore();
  });
}
function heroHandle(yellow) {
  const deep = yellow?'#a94702':'#800324', mid=yellow?'#ffac00':'#ed062f',
    light = yellow?'#ffed37':'#ff3841', lit=yellow?'#ffffb4':'#ff9793';
  // Molded plate and lip.
  oval(0,-.637,.718,.221,'#071a35a8');
  oval(0,-.664,.701,.211,linear(-.75,0,.7,0,deep,mid,deep,'#420f1f',deep,mid));
  oval(0,-.698,.681,.201,vertical(-.85,.36,lit,light,mid,deep),mid,.014);
  oval(0,-.721,.639,.181,linear(-.4,-.86,.21,-.56,lit,light,mid,light),lit,.006);
  oval(0,-.728,.546,.138,vertical(-.83,.29,mid,light,mid),mid,.009);
  glow(.14,-.733,.44,.14,yellow?'#993600a0':'#780220c4');
  // The grip has a lower shadow, curved pedestal, bright bevel and rounded tip.
  g.save();
  g.transform(1,0,0,1.055,0,.037);
  const grip = new Path2D('M .028 -.661 C .12 -.627 .42 -.656 .491 -.729 Q .36 -.744 .335 -.907 L .30 -1.051 Q .274 -1.174 .133 -1.174 L -.508 -1.127 C -.633 -1.119 -.644 -.978 -.519 -.957 L .04 -.955 C .174 -.943 .144 -.735 .028 -.661 Z');
  g.save();
  g.fillStyle=linear(0,-1.15,.05,-.66,mid,deep,deep,mid,deep);
  g.strokeStyle=deep; g.lineWidth=.014; g.stroke(grip); g.fill(grip);
  g.clip(grip);
  const face = new Path2D('M -.591 -1.01 Q -.56 -1.001 -.438 -1.009 L .047 -1.033 Q .193 -1.04 .203 -.912 Q .227 -.726 .119 -.659 L .42 -.69 L .318 -1.22 L -.62 -1.2 Z');
  g.fillStyle=vertical(-1.18,.52,lit,light,mid,light,mid); g.fill(face);
  glow(.30,-.811,.057,.20,lit);
  glow(-.456,-1.116,.23,.035,'#fff5ecdf');
  glow(.147,-1.136,.15,.04,'#fff8ed9e');
  g.restore();
  const shine = new Path2D('M -.545 -1.106 Q -.537 -1.122 -.443 -1.126 L .113 -1.163 Q .24 -1.172 .264 -1.101 Q .224 -1.15 .118 -1.143 Z');
  g.fillStyle='#fff8e9ea'; g.fill(shine);
  g.restore();
  g.beginPath(); g.ellipse(0,-.72,.626,.182,0,1.85,2.86);
  paint(null,lit,.009);
}
function makeHero(stone, yellow) {
  return layer(900,620,()=>{
    g.translate(450,516); g.scale(425,425);
    g.drawImage(stone,-1,-.99,2,1.28);
    if(yellow) g.scale(-1,1);
    heroHandle(yellow);
  });
}
function placeHero(c, x, y, r, rand, front) {
  const w=r*900/425, h=r*620/425;
  g.save();
  g.translate(x,y);
  glow(0,.1*r,1.61*r,.39*r,'#092064e4');
  g.save();
  g.translate(0,.32*r); g.scale(1,-.45); g.globalAlpha=.36;
  g.drawImage(c,-w/2,-516*r/425,w,h);
  g.restore();
  for(let i=0; i<180;i++) {
    const t=rand()*.75;
    rect((rand()-.55)*r*2.6,r*(.24+t),rand()*r*.6,.4+rand()*1.5,'#a5edff55');
  }
  glow(-.04*r,.175*r,1.2*r,.199*r,'#030922');
  glow(0,.173*r,.93*r,.109*r,'#030515');
  g.drawImage(c,-w/2,-516*r/425,w,h);
  if (front) {
    sparkle(-.48*r,-1.149*r,15);
    sparkle(.90*r,-.586*r,9);
    glow(-.73*r,-.123*r,r*.31,3,'#c1fdff9c');
  } else sparkle(.47*r,-1.148*r,8);
  g.restore();
}
function scratchIce(rand, top, width, height, n) {
  for(let i=0;i<n;i++){
    const x = rand()*width, y = rand()*height+top;
    const a = rand()*PI, d=rand()*rand()*width*.21;
    line(x,y,x+Math.cos(a)*d,y+Math.sin(a)*d*.42, i%5?'#ffffff23':'#27559316',.2+rand()*.91);
  }
}
function spray(rand, x, y, r, count) {
  for(let i=0;i<count;i++) {
    const a=rand(), t = rand()**2;
    const u=x+r*t*(.5+a), v=y-r*t*(1-a)*rand()*.94+rand()*r*.1;
    const s = (.6+rand()**6*6)*r/240;
    g.globalAlpha = .24+rand()*.76;
    if(i%3) poly([u-s,v+s,u-s*rand(),v-s,u+s*2,v-s*1.6,u+s,v],i%2?'#ddfeff':'#ffffff');
    else dot(u,v,s*.7,'#ffffff');
  }
  g.globalAlpha=1;
}
function drawCover() {
  const rand=randomSource(331);
  const x=W*.671, y=609, r=Math.min(W*.16,272);
  // Perspective house and its center line under a glaze of scratched ice.
  for(const [radius,color] of [[1,'#1359c6'],[.753,'#bcf2fe'],[.514,'#f32751'],[.28,'#b6f2fd']]) {
    oval(W*.724,612,W*.44*radius,171*radius,color,'#a4deff80',3);
  }
  line(0,505,W,696,'#082a6680',3);
  line(W*.86,418,W*.53,H,'#0a327065',3);
  rect(0,417,W,H-417,vertical(417,460,'#86edff7f','#4399ff26','#2162cc43','#031b53ce'));
  for(let i=0;i<1200;i++) {
    const px = rand()*W, py=420+rand()*450;
    line(px,py,px+rand()*165,py-rand()*8,'#d9ffff22',rand()*1.9);
  }
  scratchIce(rand,420,W,420,1900);
  if(!redHero) {
    const stone=granite();
    redHero=makeHero(stone,false);
    yellowHero=makeHero(stone,true);
  }
  const yr=r*.574, yx=W*.884;
  placeHero(yellowHero,yx,523,yr,rand,false);
  glow(x+r*.79,y+.1*r,r*1.22,.32*r,'#9cfeffbd');
  for(let i=0;i<180;i++) {
    const u = x+rand()*r, v=y+r*(.21-rand()*.15);
    const length=r*(.4+rand()*1.74);
    line(u,v,u+length,v-length*rand()*.19,rand()>.45?'#d6ffff6b':'#78edff7d',.25+rand()*2);
  }
  spray(rand,x+.69*r,y,r,440);
  placeHero(redHero,x,y,r,rand,true);
  glow(x-r*.8,y+r*.18,175,22,'#9ffdffb3');
  glow(x-r*.68,y+r*.18,200,2,'#e8ffffcb');
  spray(rand,x+.68*r,y+r*.135,r*.66,294);
  for(let i=0;i<190;i++) {
    const u=x+(rand()-.5)*2.45*r, v=y+r*(.19+rand()*.15);
    dot(u,v,rand()**4*2+.45,'#e1feffbb');
  }
  sparkle(x-.81*r, y+r*.2,18);
  sparkle(x+1.22*r,y+r*.21,13);
  // Give the type and the controls a consistently dark field.
  rect(0,0,W,H,linear(0,0,W*.61,0,'#031333de','#051943a6',[.61,'#041840a6'],'#03163d00'));
  glow(W*.184,578,W*.39,349,'#031633d5');
  rect(0,0,W,H,vertical(0,H,'#03132d55',[.25,'#03132d00'],[.72,'#03132d00'],'#020f2fb3'));
}

// Canvas controls are backed by focusable native buttons with matching bounds.
let screen = 'title', modal = '', difficulty = 1, muted = false;
let hover = '', held = '', now = 0, ui = [], lastLayout = '';
const levels = ['Easy','Normal','Hard'];
function target(id, name, x, y, w, h, action, selected) {
  if (!modal || drawingDialog) ui.push({id, name, x, y, w, h, action, selected});
  return hover === id || held === id;
}
let drawingDialog = false;
function panel(x,y,w,h,r=24) {
  box(x,y+6,w,h,r,'#010b253a');
  box(x,y,w,h,r,vertical(y,h,'#0f3158f7','#071c3df7'),'#87ceff75',1.5);
  box(x+2,y+1.5,w-4,h-4,r-2,null,'#b2f3ff14');
}
function chevrons(x,y,s,col) {
  for(let i=-1;i<=0;i++) {
    const u=x+i*s;
    poly([u-s*.18,y-s*.83,u+s*.37,y-s*.83,u+s*1.08,y,u+s*.37,y+s*.83,
      u-s*.18,y+s*.83,u+s*.49,y],col);
  }
}
function primary(id, text, cx, top, w, h, action, arrows=true) {
  const x=cx-w/2, over=target(id,text,x,top,w,h,action);
  const pressed=held===id || (id==='throw'&&held==='space') || (id==='sweep'&&sweeping());
  const y=top+(pressed?4:over?-2:0);
  const r=h*.23;
  glow(cx,y+h/2,w*.76,h*1.28,over?'#ffba2373':'#ffbd3240');
  box(x,y+8,w,h,r,'#081a34ac');
  box(x,y+5,w,h,r,'#d97a0c');
  box(x,y,w,h,r,vertical(y,h,over?'#fff598':'#ffeb7c',over?'#ffdf46':'#ffcf32','#ffb21b'),'#ffdf5c',2);
  box(x+2,y+1,w-4,h-3,r-1,null,vertical(y,h,'#fff9c6','#ffbf2e00'),2.5);
  g.save(); g.clip();
  for (const i of [0, 1]) {
    const a=x+w-.58*h+i*.26*h;
    poly([a,y,a+.18*h,y,a-.32*h,y+h,a-.50*h,y+h],'#fffac233');
  }
  g.restore();
  label(text,cx-(arrows?h*.28:0),y+h*.51,Math.min(h*.39,w/(text.length*.78+2)),INK,900,'center',.7,true);
  if (arrows) chevrons(cx+Math.min(w*.34,h*.131*text.length+.31*h),y+h*.51,h*.163,INK);
}
function icon(kind, x, y, size, color) {
  g.save();
  g.translate(x,y); g.scale(size/48,size/48);
  g.lineWidth=3.2; g.strokeStyle=color; g.fillStyle=color;
  g.lineCap='round'; g.lineJoin='round';
  const path=(pts,width=3.2)=>poly(pts,null,color,width,false);
  const arc=(x,y,r,start,end)=>{g.beginPath();g.arc(x,y,r,start,end);g.stroke();};
  if(kind==='audio') {
    poly([-20,-7,-12,-7,-2,-16,-2,16,-12,7,-20,7],color,color,2);
    if(!muted) {
      g.lineWidth=3.8; arc(-2,0,12,-.89,.89); arc(-2,0,21,-.89,.89);
    } else { path([7,-7,20,7],4); path([7,7,20,-7],4); }
  } else if(kind==='help') {
    g.lineWidth=4.6;
    g.beginPath(); g.moveTo(-9,-8); g.bezierCurveTo(-9,-19,10,-20,9,-8);
    g.bezierCurveTo(8,-1,0,-3,0,5); g.stroke(); dot(0,14,2.9,color);
  } else if(kind==='close') {
    path([-12,-12,12,12],4);path([-12,12,12,-12],4);
  } else if(kind==='pause') {
    for(const i of [-1,1]) box(i*8-3.5,-15,7,30,2,color);
  } else if(kind==='target') {
    arc(-2,2,18,-.31,4.99); arc(-2,2,10,0,4.67);
    path([-2,2,15,-15]); poly([9,-9,9,-15,18,-23,18,-16,24,-16,16,-9],color);
    dot(-2,2,3,color);
  } else if(kind==='power') {
    arc(0,5,20,PI*.89,2.11*PI);
    for(let j=0;j<=4;j++) {
      const a=j*PI/4;
      path([Math.cos(a)*15,5-Math.sin(a)*15,Math.cos(a)*12,5-Math.sin(a)*12],2);
    }
    poly([-2,2,15,-7,2,8],color);
    dot(0,5,4,color); path([-17,17,17,17]);
  } else if(kind==='broom') {
    g.rotate(.57);
    box(-2.4,-26,4.8,32,2,null,color,3);
    box(-15,6,30,10,3,null,color,3);
    path([-13,20,13,20],3);
    g.rotate(-.57); path([-20,-4,-10,-4],2);path([-15,-11,-9,-11],2);
  } else if(kind==='hammer') {
    g.rotate(.63); box(-3,-4,6,27,2,color); box(-15,-16,30,13,2,color);
  } else if(kind==='in' || kind==='out') {
    if(kind==='out')g.scale(-1,1);
    arc(0,1,15,.46,5.97);path([16,-15,15,-3,4,-5],4);
  }
  g.restore();
}
function utilities() {
  const ids=screen==='title'?['audio','help']:['pause','audio','help'];
  ids.forEach((id,i)=>{
    const x=W-59-i*72, y=55;
    const name={audio:muted?'Enable sound':'Mute sound',help:'How to play',pause:'Pause match'}[id];
    const over=target(id,name,x-28,y-28,56,56,()=>{
      if(id==='audio') toggleSound(); else openDialog(id);
    });
    dot(x,y,27,over?'#1b5377':'#071f41d9',over?CYAN:'#abdfff89',1.7);
    icon(id,x,y,29,'#f1fcff');
  });
}
function segments(items, selected, x, y, w, h, update) {
  box(x,y,w,h,15,'#051833ee','#83c4ef99',1.6);
  const bw=(w-10)/items.length;
  items.forEach(([text,id,ic],i)=>{
    const u=x+5+bw*i;
    const over=target(id,text,u,y+4,bw,h-8,()=>update(i),selected===i);
    const on=i===selected;
    if(on) {
      box(u+1,y+5,bw-2,h-10,10,vertical(y,h,'#80faff','#27cef1'),'#98fcff',1.4);
    } else if(over) box(u+1,y+5,bw-2,h-10,10,'#20476c');
    const color=on?INK:'white';
    const sz=Math.min(h*.36,bw/(text.length*.63+2.5));
    label(text,u+bw/2+(ic?sz*.77:0),y+h/2,sz,color,on?900:700);
    if(ic) icon(ic,u+bw/2-sz*(text.length*.28+.32),y+h/2,sz*1.56,color);
  });
}
function snow() {
  for(const p of specks) {
    const x=(p.x+Math.sin(now*.73+p.y)*12+now*p.r*3)%W;
    const y=(p.y+now*10*p.r)%H;
    dot(x,y,p.r,'rgba(233,252,255,'+p.alpha+')');
  }
}
function titleScreen() {
  g.drawImage(cover,0,0,W,H);
  snow();
  const cx=W*.253, w=Math.min(442,W*.341), lw=Math.min(632,W*.46);
  const lh=lw*376/660;
  g.drawImage(logo,cx-lw/2,388-lh,lw,lh);
  label('Get your red stones closest to the center.',cx,402,Math.min(21,w/19),'white');
  const x=cx-w/2;
  label('DIFFICULTY',cx,452,17,'#e6faff',800,'center',3.1);
  for(const s of [-1,1]){
    const a=cx+s*93,b=cx+s*w*.5;
    line(a,452,b,452,linear(a,0,b,0,'#93e5ffb5','#86daff0a'),1.6);
  }
  segments(levels.map((v,i)=>[v,'level'+i]),difficulty,x,480,w,68,i=>{ difficulty=i; audio.cue(490+100*i); });
  primary('start','START MATCH',cx,575,w,82,newMatch);
  label('4 ENDS    •    8 STONES EACH',cx,701,16,'#deefff',700,'center',1.9);
  const cardW=Math.min(W*.88,1360), cardX=(W-cardW)/2, bw=cardW/3;
  box(cardX,761,cardW,108,24,vertical(761,108,'#0b2a51f5','#041734f5'),'#8ad6ff66',1.5);
  const steps=[['target','Click the ice to aim'],['power','Set power and click Throw'],['broom','Hold Space to sweep']];
  const f=Math.min(1,bw/410);
  steps.forEach(([ic,text],i)=>{
    const dx=cardX+i*bw;
    if(i) chevrons(dx,815,10*f,'#649ac3');
    g.save();
    g.font='bold '+23*f+'px Arial, sans-serif';
    const left=dx+(bw-g.measureText(text).width-68*f)/2;
    g.restore();
    icon(ic,left+22*f,815,48*f,CYAN);
    label(text,left+68*f,815,23*f,'white',700,'left');
  });
  utilities();
}

function layout() {
  const height=Math.max(1,Math.min(innerHeight,innerWidth*900/1120));
  const width=Math.max(1,Math.min(innerWidth,height*2.45));
  const ratio=Math.min(window.devicePixelRatio || 1,2,2700/width);
  W=900*width/height; H=900;
  canvas.parentElement.style.width=width+'px';
  canvas.parentElement.style.height=height+'px';
  canvas.width=Math.round(width*ratio);
  canvas.height=Math.round(height*ratio);
  scale=canvas.height/H;
  g.setTransform(canvas.width/W,0,0,scale,0,0);
  logo ||= makeLogo();
  const density=clamp(scale,1,1.45);
  landscape=layer(W,H,drawLandscape,density);
  cover=layer(W,H,()=>{
    g.drawImage(landscape,0,0,W,H);
    drawCover();
  },density);
  const rand=randomSource(68);
  specks=Array.from({length:130},()=>({x:rand()*W,y:rand()*H,r:.42+rand()**3*2.22,alpha:.19+rand()*.62}));
  lastLayout='';
}

// Sheet geometry and match rules. Distances are scaled for arcade play.
const RED=0, YELLOW=1, ENDS=4, R=.204, HOUSE=2.05, HALF=3.04;
const HOG=4.75, NEAR=12.7, START=15, BACK=-HOUSE;
const DT=1/120, DRAG=2.4, EPS=.00001;
const teamName = ['You','CPU'], colors=['#ff5266','#ffda42'];
const distance = s => norm(s.x,s.y);
const inHouse = s => distance(s)<=HOUSE+R+EPS;
// A delivery that hits a stone in play may legally guard on or short of the hog line.
const guard = s => !s.out && s.y>0 && (s.y+R<=HOG || s.touched) && !inHouse(s);
function score(stones) {
  const rocks=stones.filter(inHouse).sort((a,b)=>distance(a)-distance(b));
  if(!rocks.length) return {team:null, points:0, counting:[]};
  const team=rocks[0].team;
  const other=rocks.find(s=>s.team!==team);
  const limit=other?distance(other)-EPS:Infinity;
  const counting=rocks.filter(s=>distance(s)<limit);
  return {team:counting.length?team:null, points:counting.length, counting};
}
function nextHammer(hammer, winner) {
  return winner===null ? hammer : 1-winner;
}
const copyStones = stones => stones.map(s=>({...s}));
function launch(team, shot) {
  const speed=Math.sqrt(2*DRAG*range(shot.power));
  const a=shot.angle;
  return {team,x:0,y:START,vx:Math.sin(a)*speed,vy:-Math.cos(a)*speed,
    spin:shot.turn,rotation:-.35,touched:false,clearedHog:false,out:''};
}
function range(power) { return START+(power-60)*.18; }
function slide(s, sweep) {
  const speed=norm(s.vx,s.vy);
  if (!speed) return;
  const next=Math.max(0,speed-DRAG*(sweep ? .80 : 1)*DT);
  // Rotate velocity (not position) so curl cannot supply energy. As the
  // stone loses speed, the running band progressively grips the pebbles.
  const da=s.spin*(.021+.53/(1+.34*speed*speed))*(sweep ? .32 : 1)*DT;
  const cs=Math.cos(da), sn=Math.sin(da);
  const vx=(s.vx*cs-s.vy*sn)/speed, vy=(s.vy*cs+s.vx*sn)/speed;
  s.x+=vx*(speed+next)*DT*.5;
  s.y+=vy*(speed+next)*DT*.5;
  s.vx=vx*next; s.vy=vy*next;
  s.rotation+=s.spin*Math.min(speed,2.8)*DT;
  s.spin=next ? s.spin*(1-.11*DT) : 0;
}
function collide(a,b) {
  const dx=b.x-a.x, dy=b.y-a.y, d2=dx*dx+dy*dy;
  if(d2>=4*R*R) return 0;
  const d=Math.sqrt(d2), nx=d?dx/d:1, ny=d?dy/d:0;
  const fix=(2*R-d)/2+.000001;
  a.x-=nx*fix; a.y-=ny*fix; b.x+=nx*fix; b.y+=ny*fix;
  const dvx=a.vx-b.vx,dvy=a.vy-b.vy;
  const closing=dvx*nx+dvy*ny;
  if(closing<=0) return 0;
  const normal=.967*closing;
  // Limited tangential impulse couples the two stones' translation and spin.
  const slip=-dvx*ny+dvy*nx+R*2.8*(a.spin+b.spin);
  const tangent=clamp(slip/6,-.085*normal,.085*normal);
  const jx=normal*nx-tangent*ny, jy=normal*ny+tangent*nx;
  a.vx-=jx; a.vy-=jy; b.vx+=jx; b.vy+=jy;
  for(const s of [a,b]) {
    s.spin=clamp(s.spin-2*tangent/(R*2.8),-1.55,1.55);
    s.touched=true;
  }
  return closing;
}
function boundary(s, shooter) {
  if(Math.abs(s.x)+R>=HALF) return 'Side line';
  if(s.y+R<BACK) return 'Back line';
  if(s.y-R>HOG && (s.clearedHog || (s!==shooter && !s.touched))) return 'Hog line';
  if(s===shooter && !s.vx && !s.vy && s.y+R>HOG && !s.touched) return 'Short of hog line';
  return '';
}
function step(stones, shooter, sweep=false, impact=null) {
  let moving=false;
  for(const s of stones) {
    if(s.out) continue;
    slide(s,s===shooter && sweep);
    if(s.y+R<=HOG) s.clearedHog=true;
    s.out=boundary(s,shooter);
  }
  for(let i=0;i<stones.length;i++){
    const a=stones[i];
    if(a.out) continue;
    for(let j=i+1;j<stones.length;j++){
      const b=stones[j];
      if(b.out || !(a.vx||a.vy||b.vx||b.vy)) continue;
      const energy=collide(a,b);
      if(energy>.15 && impact) impact(a,b,energy);
    }
  }
  for(const s of stones) {
    if(s.out) continue;
    s.out=boundary(s,shooter);
    if(!s.out && (s.vx || s.vy)) moving=true;
  }
  return moving;
}
// Original order is retained until adjudication for the five-rock guard rule.
function resolveShot(before, stones, team, number) {
  if(number<=5 && before.some((s,i)=>s.team!==team && guard(s) && stones[i].out))
    return {stones:before, reason:'Protected guard restored',foul:true};
  return {stones:stones.filter(s=>!s.out),reason:stones[stones.length-1].out,foul:false};
}
function preview(shot, stones) {
  const s=launch(RED,shot), path=[{x:0,y:START}];
  let hit=false;
  for(let t=0;t<700;t++) {
    slide(s,false);
    hit=stones.some(b=>norm(s.x-b.x,s.y-b.y)<=2*R);
    const stop=hit||boundary(s,s)||!(s.vx||s.vy);
    if(t%3===0||stop) path.push({x:s.x,y:s.y});
    if(stop) break;
  }
  return {path, hit, end:s, out:boundary(s,s)};
}
// Unswept paths at a given weight differ only by a rotation. Solve for the
// bearing at the desired radius, including for hits beyond drawing weight.
function planShot(x,y,turn,power) {
  const d=norm(x,START-y);
  // Allow for the arc being slightly longer than its chord.
  const p=clamp(power??(60+(d*1.0024-START)/.18),0,100);
  const s=launch(RED,{power:p,angle:0,turn});
  do slide(s,false); while ((s.vx||s.vy) && norm(s.x,START-s.y)<d);
  const angle=Math.atan2(x,START-y)-Math.atan2(s.x,START-s.y);
  return {angle:clamp(angle,-.32,.32),power:p,turn};
}

function trial(stones, shot, team, number) {
  const test=copyStones(stones), s=launch(team,shot);
  test.push(s);
  for(let i=0;i<1100 && step(test,s);i++) { /* play out a candidate */ }
  return resolveShot(stones,test,team,number);
}
function protectedBy(stone, stones) {
  return stones.some(s=>s!==stone && s.y>stone.y+2*R &&
    Math.abs(s.x-stone.x*(START-s.y)/(START-stone.y))<R*1.66);
}
function evaluate(stones,last) {
  const result=score(stones);
  let value=(result.team===YELLOW?1:-1)*result.points*(last?30:3.7);
  for(const s of stones) {
    const ours=s.team===YELLOW;
    if(inHouse(s)) {
      const cover=protectedBy(s,stones);
      const quality=1.1+2.1/(.83+distance(s))+(cover&&!last?1.08:0);
      value+=(ours?1:-1)*quality;
    } else if(guard(s)) value+=(ours ? .32 : -.24)/(1+Math.abs(s.x));
  }
  return value;
}
function computerShot(stones,number,level) {
  const result=score(stones), candidates=[], last=number===16;
  const leading=result.team===YELLOW, rock=result.counting[0];
  const add=(type,x,y,power,bonus=0)=>{
    const turn=Math.random()>.5?1:-1;
    for(const side of level===0?[turn]:[turn,-turn]) {
      const shot=planShot(x,y,side,power);
      const test=trial(stones,shot,YELLOW,number);
      if(test.foul) continue;
      const rating=evaluate(test.stones,last)+bonus+Math.random()*[3.3,.92,.21][level];
      candidates.push({...shot,type,rating});
    }
  };
  const draws=[[0,0],[.44,.24],[-.44,.24],[0,-.52],[.81,-.1],[-.81,-.1],[.34,-.55],[-.34,-.55]];
  for(const [x,y] of draws.slice(0,[2,5,8][level])) add('Draw',x,y);
  if(!last && leading) {
    // Protect shot rock before the opponent can run it back.
    const bonus=number>11 ? 3.2 : 5.65;
    add('Guard',rock.x*.8,2.66,undefined,bonus);
    add('Guard',rock.x*.73,3.48,undefined,bonus);
  } else if(!last && !rock && number<5) {
    add('Guard',number<2?0:.66,3.05,undefined,Math.random()<.55?9:2);
  }
  if(level>0) for(const s of stones.filter(guard).slice(0,3))
    add('Draw',s.x*1.12,-.1,undefined,.62);
  const reds=stones.filter(s=>s.team===RED&&inHouse(s)).sort((a,b)=>distance(a)-distance(b));
  if(!leading || level===2) for(const s of reds.slice(0,level+1)) {
    const bonus=leading?0:1.4;
    add('Takeout',s.x,s.y,95,bonus);
    if(level>0) add('Takeout',s.x-Math.sign(s.x)*.08,s.y,85,bonus);
    if(level===2) add('Tap back',s.x,s.y,72,bonus);
  }
  const best=candidates.sort((a,b)=>b.rating-a.rating)[0] || {...planShot(1.3,1.3,1),type:'Draw'};
  const error=()=>Math.random()+Math.random()+Math.random()-1.5;
  best.angle+=error()*[.057,.023,.009][level];
  best.power=clamp(best.power+error()*[7.2,3.2,1.25][level],0,100);
  return best;
}

// Sound is synthesized after a user gesture. Two filtered loops follow
// velocity and brush motion. Contacts use short resonant transients.
const audio = {
  init() {
    const Ctx=window.AudioContext || window.webkitAudioContext;
    if(muted || !Ctx) return;
    if(!this.ctx) {
      try {
        const c=this.ctx=new Ctx();
        this.master=c.createGain();
        this.master.gain.value=.48;
        this.master.connect(c.destination);
        const noise=c.createBuffer(1,c.sampleRate*2,c.sampleRate);
        const data=noise.getChannelData(0);
        for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
        const loop=(frequency,q)=>{
          const src=c.createBufferSource(), band=c.createBiquadFilter(), amp=c.createGain();
          src.buffer=noise; src.loop=true;
          band.type='bandpass'; band.frequency.value=frequency; band.Q.value=q;
          amp.gain.value=0;
          src.connect(band).connect(amp).connect(this.master); src.start();
          return {src,band,amp};
        };
        this.ice=loop(320,.68); this.brush=loop(2600,.82);
      } catch { this.ctx=null; return; }
    }
    if(this.ctx.state==='suspended') this.ctx.resume().catch(()=>{});
  },
  tone(frequency, volume, duration, drop=1) {
    const c=this.ctx;
    if(!c||muted) return;
    const t=c.currentTime, osc=c.createOscillator(), a=c.createGain();
    osc.frequency.setValueAtTime(frequency,t);
    osc.frequency.exponentialRampToValueAtTime(frequency*drop,t+duration);
    a.gain.setValueAtTime(.0001,t);
    a.gain.exponentialRampToValueAtTime(volume,t+.003);
    a.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(a).connect(this.master);
    osc.start(t); osc.stop(t+duration+.01);
  },
  cue(f=660) { this.tone(f,.12,.12,.68); },
  clack(speed) {
    const v=clamp(speed*.13,.1,.68);
    this.tone(530,v,.132,.75); this.tone(1110,v*.66,.073,.8);
    this.tone(3200,v*.46,.042,.54); this.tone(185,v*.7,.163,.59);
  },
  motion(speed=0,sweep=false) {
    const c=this.ctx;
    if(!c) return;
    const t=c.currentTime;
    this.ice.amp.gain.setTargetAtTime(.54*Math.min(1,speed/7),t,.042);
    this.ice.band.frequency.setTargetAtTime(157+speed*52,t,.051);
    this.brush.amp.gain.setTargetAtTime(sweep ? .36+.20*Math.cos(now*33) : 0,t,.023);
    this.brush.band.frequency.setTargetAtTime(2100+800*Math.cos(now*17),t,.02);
  }
};
function toggleSound() {
  muted=!muted;
  if(!muted) audio.init();
  if(audio.ctx) audio.master.gain.setTargetAtTime(muted?0:.48,audio.ctx.currentTime,.01);
  audio.cue();
}

// Match lifecycle. The final score of an end is committed exactly once.
let m=null, aiming=null, trace=null, sweepKey=false, sweepPointer=false;
let drag=null, particles=[], trail=[], camera={zoom:0,x:0,y:START};
let result=null, returnDialog='';
const live = () => screen==='play' && !modal;
const canAim = () => live() && m.phase==='aim';
const canSweep = () => live() && m.phase==='slide' && m.team===RED &&
  !m.stone.out && !!(m.stone.vx || m.stone.vy);
const sweeping = () => canSweep() && (sweepKey||sweepPointer);
function announce(t) { statusText.textContent=t; }
function releaseInputs() {
  drag=null; held=''; sweepPointer=false; sweepKey=false;
}
function openDialog(name) {
  releaseInputs(); hover='';
  returnDialog=modal;
  modal=name;
  audio.motion();
  lastLayout='';
}
function closeDialog() {
  modal=modal==='help'?returnDialog:'';
  releaseInputs(); hover=''; lastLayout='';
}
function mainMenu() {
  screen='title'; m=null; modal=''; hover=''; lastLayout='';
  releaseInputs(); audio.motion(); announce('Arctic Curling');
}
function newMatch() {
  audio.init(); audio.cue(825);
  m={end:1,hammer:YELLOW, totals:[0,0], history:[]};
  screen='play'; modal=''; lastLayout='';
  startEnd();
}
function startEnd() {
  modal='';
  Object.assign(m,{stones:[],used:[0,0],team:1-m.hammer,number:1,fast:false});
  prepare();
}
function setAim(shot) {
  aiming=shot;
  trace=preview(shot,m.stones);
}
function setTurn(turn) {
  if(canAim()) {
    setAim({...aiming,turn});
    audio.cue(410);
  }
}
function prepare() {
  releaseInputs(); hover=''; lastLayout='';
  m.phase=m.team===RED?'aim':'thinking';
  m.timer=.82; m.fast=false; m.stone=null; m.clock=0;
  particles=[]; trail=[]; camera.zoom=0;
  if(m.team===RED) {
    setAim({angle:-.045,turn:1,power:60});
    announce('End '+m.end+'. Your turn. Stone '+(m.used[RED]+1)+' of 8.');
  } else {
    m.cpu=computerShot(m.stones,m.number,difficulty);
    announce('CPU is lining up a '+m.cpu.type.toLowerCase()+'.');
  }
}
function deliver() {
  if(!live()||!['aim','thinking'].includes(m.phase)) return;
  releaseInputs(); hover=''; lastLayout='';
  const shot=m.team===RED?aiming:m.cpu;
  m.before=copyStones(m.stones);
  m.stone=launch(m.team,shot);
  m.stones.push(m.stone);
  m.used[m.team]++;
  m.phase='slide'; m.elapsed=0; m.clock=0; m.swept=0;
  camera={zoom:0,x:0,y:START};
  audio.cue(246);
}
function shotFeedback(ruling, stone, played) {
  // Judge the final positions, including any guard restoration, before
  // describing hits. A shooter can also roll out after a successful takeout.
  if(ruling.foul) return {title:'Guard restored',detail:'Delivered stone removed',warning:true};
  const removed=played.filter(s=>s.team!==stone.team && s.out).length;
  if(removed) {
    const title=removed===1?'Takeout!':removed===2?'Double takeout!':removed+' stones out!';
    const detail=ruling.reason ? 'Shooter out • '+ruling.reason :
      removed===1?'Opponent’s stone removed':removed+' opposing stones removed';
    return {title,detail};
  }
  if(ruling.reason) return {title:ruling.reason,detail:'Stone removed',warning:true};
  if(guard(stone)) return {title:'Guard in place',detail:'In front of the house'};
  if(!inHouse(stone)) return {title:'Outside the house',detail:'In play, out of scoring range'};
  const sc=score(ruling.stones);
  const closest=sc.counting[0];
  if(closest===stone) return {title:'Shot rock!',detail:'Closest to the center'};
  if(sc.counting.includes(stone))
    return {title:'Another counter!',detail:(stone.team===RED?'Red':'Yellow')+' now counts '+sc.points};
  if(!closest && ruling.stones.every(s=>distance(s)>=distance(stone)-EPS))
    return {title:'Tied for closest',detail:'Neither team scores'};
  return {title:'In the house',detail:'Outside the count'};
}
function afterShot() {
  audio.motion();
  const ruling=resolveShot(m.before,m.stones,m.team,m.number);
  m.feedback=shotFeedback(ruling,m.stone,m.stones);
  m.stones=ruling.stones;
  m.phase='settle';
  m.timer=m.fast?1.15:1.5;
  announce(m.feedback.title+' — '+m.feedback.detail);
  releaseInputs();
}
function finishEnd() {
  result=score(m.stones);
  const points=[0,0];
  if(result.team!==null) {
    points[result.team]=result.points;
    m.totals[result.team]+=result.points;
  }
  m.history.push(points);
  const done=m.end>=ENDS && m.totals[0]!==m.totals[1];
  m.phase='result';
  m.feedback={title:result.team===null ? 'Blank end' :
    (result.team===RED ? 'Red' : 'Yellow')+' scores '+result.points};
  openDialog(done?'final':'end');
  announce((done?'Match complete. ':'End complete. ')+'Red '+m.totals[0]+', yellow '+m.totals[1]+'.');
  audio.cue(done?986:698);
}
function nextEnd() {
  m.hammer=nextHammer(m.hammer,result.team);
  m.end++;
  startEnd();
}
function impact(a,b,energy) {
  audio.clack(energy);
  for(let i=0;i<Math.min(20,energy*4);i++) {
    const angle=Math.random()*TAU;
    particles.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2,
      vx:Math.sin(angle)*1.4,vy:Math.cos(angle)*1.4,life:.26});
  }
}
function update(dt) {
  if(!live()) return;
  if(m.phase==='aim') return;
  const elapsed=dt*(m.fast?5:m.team===YELLOW?1.45:1);
  if(m.phase==='thinking') {
    m.timer-=elapsed;
    if(m.timer<=0) deliver();
    return;
  }
  if(m.phase==='settle') {
    // Keep feedback readable at both CPU playback speeds.
    m.timer-=dt;
    camera.zoom=ease(clamp(m.timer/.77,0,1));
    if(m.timer<=0) {
      if(m.number===16) finishEnd();
      else { m.number++; m.team=1-m.team; prepare(); }
    }
  } else if(m.phase==='slide') {
    const sweep=sweeping();
    m.clock+=elapsed;
    const s=m.stone;
    while(m.clock>=DT) {
      m.elapsed+=DT; m.clock-=DT;
      if(sweep) m.swept+=DT;
      const moving=step(m.stones,s,sweep,impact);
      if(!moving) { afterShot(); break; }
    }
    if(m.phase==='slide') {
      let subject=s, speed=0;
      for(const other of m.stones) if(!other.out && norm(other.vx,other.vy)>speed) {
        subject=other; speed=norm(other.vx,other.vy);
      }
      audio.motion(speed,sweep);
      camera.zoom=ease(clamp(m.elapsed/.54,0,1));
      camera.y=mix(camera.y,subject.y,Math.min(1,elapsed*11));
      camera.x=mix(camera.x,subject.x,Math.min(1,elapsed*7));
      if(!s.out) {
        trail.push({x:s.x,y:s.y,life:.5});
        if(sweep) for(let i=0;i<4;i++) {
          particles.push({x:s.x+(Math.random()-.5)*.69,y:s.y-.32,
            vx:Math.random()-.5,vy:Math.random()*.64,life:.16+Math.random()*.12});
        }
      }
    }
  }
  for(const p of particles) { p.life-=elapsed; p.x+=p.vx*elapsed; p.y+=p.vy*elapsed; }
  for(const p of trail) p.life-=elapsed;
  particles=particles.filter(p=>p.life>0);
  trail=trail.filter(p=>p.life>0);
}

// A full view compresses only the delivery lane between the two hog lines
// and the approach to the hack. The scoring end always keeps a 1:1 aspect.
const UNIT=88, MID=224, SHOOT_Y=811, NEAR_Y=721, FAR_Y=MID+UNIT*HOG;
const SHEET_W=UNIT*HALF*2;
const sheetLeft=()=>W/2-SHEET_W/2;
const hudWidth=()=>Math.min(378,sheetLeft()-61);
const rightCenter=()=>W-(sheetLeft()-22)/2;
const sx=x=>W/2+UNIT*x;
function fullY(y) {
  if(y<HOG) return MID+UNIT*y;
  if(y<NEAR) return mix(FAR_Y,NEAR_Y,(y-HOG)/(NEAR-HOG));
  return mix(NEAR_Y,SHOOT_Y,(y-NEAR)/(START-NEAR));
}
function toIce(px,py) {
  return {x:clamp((px-W/2)/UNIT,-HALF+R,HALF-R),
    y:clamp((py-MID)/UNIT,BACK-R,HOG+.72)};
}
function view() {
  const zoom=camera.zoom;
  const px=UNIT*(1+.39*zoom);
  const shift=clamp(camera.x*px,-(px-UNIT)*HALF,(px-UNIT)*HALF);
  const cy=clamp(589-camera.y*px,SHOOT_Y+48-START*px,MID*px/UNIT);
  return {
    x:x=>W/2+x*px-shift*zoom,
    y:y=>mix(fullY(y),cy+y*px,zoom),
    px
  };
}
function makeIce() {
  const sw=SHEET_W, h=2210, rand=randomSource(7328);
  return layer(sw,h,()=>{
    const cx=sw/2;
    rect(0,0,sw,h,linear(0,0,sw,0,'#9ccbe4','#e2f5ff','#f5fcff','#ddf4ff','#a1d2e9'));
    for(let i=0;i<460;i++) {
      const x=rand()*sw, y=rand()*h;
      glow(x,y,26+rand()*170,20+rand()*100,i%2?'#8fcaed30':'#ffffff68');
    }
    for(const [r,col] of [[1,'#1675ce'],[.6667,'#f1faff'],[.3333,'#ec2c4c'],[.092,'#f6fcff']]) {
      dot(cx,MID,HOUSE*UNIT*r,col,'#37609466',1.5);
    }
    for(const y of [MID+BACK*UNIT,MID]) line(0,y,sw,y,'#153855bc',1.8);
    line(cx,0,cx,h,'#154573a6',1.8);
    for(const side of [-1,1]) {
      const x=cx+side*(sw/2-19);
      for(let i=0;i<100;i++) {
        const y=MID+(i-10)*UNIT/4;
        line(x+side*12,y,x+side*(i%4?6:-2),y,'#25598177',1.25);
      }
    }
    // Faint rink insignia beneath the ice.
    g.save(); g.globalAlpha=.12;
    g.translate(cx,UNIT*3.19+MID);
    for(let i=0;i<6;i++) {
      g.rotate(TAU/6);
      line(0,0,0,-39,'#0a60ba',4);
      for(const side of [-1,1]) line(0,-17,side*12,-29,'#0a60ba',4);
    }
    label('ARCTIC CURLING',0,62,20,'#0a60ba',900,'center',3,true);
    g.restore();
    for(let j=-1;j<=4;j++) {
      poly([-20,j*530,sw,j*530+220,sw,j*530+365,-20,j*530+145],'#ffffff19');
    }
    scratchIce(rand,0,sw,h,6300);
    for(let j=0;j<62000;j++) {
      const x=rand()*sw,y=rand()*h;
      rect(x,y,rand()*2+.3,rand()*2+.3,j%3?'#ffffff54':'#4981a32b');
    }
  },1.45);
}
const rockArt=[];
function makeRock(team) {
  const rand=randomSource(151), red=team===RED;
  return layer(140,140,()=>{
    dot(70,70,68,radial(44,27,111,'#e7fbff','#6c8397','#243046','#142337'),'#16263e',3);
    for(let i=0;i<2500;i++) {
      const x=rand()*140-70,y=rand()*140-70;
      if(norm(x,y)<67) rect(x+70,y+70,rand()*3+.5,rand()*3+.5,i%2?'#f0f4ff88':'#0618378c');
    }
    dot(70,68,51,'#111728ae');
    dot(70,65,48,radial(54,40,80,...(red?['#ffadb2','#ff1938','#af0930']:['#ffff9a','#ffd720','#e97700'])),
      red?'#85021a':'#d27306',3);
    dot(70,64,39,null,red?'#ff6977':'#fff473',2.4);
    box(33,58,82,24,12,'#390b2b79');
    box(30,51,80,23,11,vertical(51,23,...(red?['#ff8e91','#fb1432','#ac0026']:['#ffffbf','#ffdf34','#e78a06'])),
      red?'#b60726':'#c67408',2);
    box(35,53,63,3,1,'#ffffffb9');
  },1);
}
function rock(x,y,r,team,angle=-.35,shadow=true) {
  if(shadow) {
    glow(x+.23*r,y+.43*r,r*1.48,r*1.17,'#071932b0');
    dot(x,y+r*.09,r,'#11243ac2');
  }
  g.save(); g.translate(x,y); g.rotate(angle);
  g.drawImage(rockArt[team],-r,-r,2*r,2*r);
  g.restore();
}
function rails() {
  for(const side of [-1,1]){
    g.save(); g.translate(sx(side*HALF),0); g.scale(side,1);
    rect(0,0,23,H,linear(0,0,23,0,'#305678','#0c2e50','#6288a8','#233f63','#031a38'));
    rect(0,0,2,H,'#e9faff'); rect(19,0,1,H,'#6096b1');
    for(let i=0;i<=8;i++) {
      const y=i*129-2;
      line(0,y,20,y,'#031932',2);
      for(const z of [y+9,y+120]) dot(10,z,2.5,'#123455','#a5c7dc',.8);
    }
    g.restore();
  }
}
function drawSheet(v) {
  const x=sheetLeft(), sw=SHEET_W;
  ice ||= makeIce();
  g.save();
  g.beginPath(); g.rect(x,0,sw,H); g.clip();
  rect(x,0,sw,H,'#b6dff4');
  const top=v.y(0)-MID*v.px/UNIT;
  g.drawImage(ice,v.x(-HALF),top,sw*v.px/UNIT,2210*v.px/UNIT);
  for(const [yy,text] of [[HOG,'HOG LINE'],[NEAR,'']]) {
    const y=v.y(yy);
    rect(x,y-4,sw,8,'#d83750e8');
    rect(x,y-2,sw,1,'#ff899c95');
    if(text) label(text,x+18,y-19,12,'#944054',700,'left',1.5);
  }
  const hack=v.y(START+.56);
  line(v.x(-.76),hack,v.x(.76),hack,'#24466a',2);
  for(const side of [-1,1]){
    const cx=v.x(side*.27);
    box(cx-16,hack-11,32,21,5,'#16233b','#8eacbf',2);
    box(cx-14,hack-9,28,12,3,vertical(hack-9,12,'#7d90a0','#273d51'));
    for(let i=-1;i<=1;i++) line(cx+i*5,hack-8,cx+i*5,hack+2,'#1d334a');
  }
  if(camera.zoom<.99){
    g.save(); g.globalAlpha=1-camera.zoom;
    label('BACK LINE',x+18,v.y(BACK)-16,12,'#406785',700,'left',1.5);
    label('TEE',x+18,v.y(0)-15,12,'#406785',700,'left',1.5);
    for(const side of [-1,1]) {
      const u=sx(side*2.3);
      for(let i=0;i<3;i++) {
        const y=(v.y(HOG)+v.y(NEAR))/2+9-i*10;
        poly([u-12,y+5,u,y-1,u+12,y+5],null,'#247eb887',3,false);
      }
    }
    g.restore();
  }
  for(const p of trail) {
    dot(v.x(p.x),v.y(p.y),v.px*R*.83,'rgba(255,255,255,'+p.life*.17+')');
  }
  const sc=score(m.stones.filter(s=>!s.out));
  for(const s of m.stones) {
    if(s.out) continue;
    const px=v.x(s.x),py=v.y(s.y), r=v.px*R;
    if(m.phase!=='slide' && sc.counting.includes(s)) {
      dot(px,py,r+4,null,'#ffffff',4.5);
      dot(px,py,r+4,null,s.team===RED?'#f50b39':'#ffc200',2.3);
    }
    rock(px,py,r,s.team,s.rotation);
  }
  if(m.phase==='aim'||m.phase==='thinking') {
    if(m.phase==='aim') drawGuide(v);
    const y=v.y(START);
    if(m.phase==='aim') {
      dot(sx(0),y,27+Math.sin(now*3)*2,'#ffffff73','#1680cdab',2);
      for(const s of [-1,1]) {
        const u=sx(0)+s*50;
        line(u,y,u+s*36,y,'#347ebe99',2);
        dot(u,y,2.6,'#2683b3');
      }
    }
    rock(sx(0),y,UNIT*R*1.29,m.team);
  }
  for(const p of particles) {
    dot(v.x(p.x),v.y(p.y),2.45,'rgba(255,255,255,'+p.life*3+')');
  }
  if(sweeping()) brooms(v);
  g.restore();
  rails();
}
function drawGuide(v) {
  const {path,hit,out}=trace;
  const c=hit?'#ffa823':out?'#de2444':'#072f61';
  let remainder=(now*28)%16;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    const x=v.x(a.x), y=v.y(a.y), u=v.x(b.x), z=v.y(b.y);
    const len=norm(u-x,z-y);
    while(remainder<len) {
      const t=remainder/len;
      dot(mix(x,u,t),mix(y,z,t),3.9,c,'#ffffffde',1.5);
      remainder+=16;
    }
    remainder-=len;
  }
  const end=path[path.length-1];
  const x=v.x(end.x),y=v.y(end.y);
  dot(x,y,UNIT*R,'#ffffff4a','white',5);
  dot(x,y,UNIT*R,null,c,2.7);
  dot(x,y,4,c,'white',1.5);
  for(let i=0;i<4;i++) {
    const dx=Math.cos(i*PI/2),dy=Math.sin(i*PI/2);
    line(x+13*dx,y+13*dy,x+24*dx,y+24*dy,c,2.5);
  }
}
function brooms(v) {
  const s=m.stone;
  g.save();
  g.translate(v.x(s.x),v.y(s.y)); g.rotate(Math.atan2(s.vx,-s.vy));
  const scale=v.px/UNIT;
  g.scale(scale,scale);
  for(const side of [-1,1]) {
    const dx=side*(17+Math.sin(now*17)*16), dy=side>0?-37:-57;
    glow(dx,dy,58,16,'#fffffffb');
    line(dx,dy,dx+side*90,dy+42,'#264360',7);
    line(dx,dy,dx+side*90,dy+42,'#76d8ff',3);
    box(dx-20,dy-6,40,14,4,'#172846','#fff',1.6);
    box(dx-18,dy+2,36,4,1,CYAN);
    for(let i=0;i<4;i++) line(dx-13+9*i,dy-4,dx-13+9*i,dy+1,'#489ecb',3);
  }
  g.restore();
}

// Scoreboard, current delivery controls and match dialogs.
function scoreTable(cx,y,w,history,active) {
  const last=Math.max(ENDS,active);
  const first=Math.max(1,last-3);
  const dx=w*.14, x=cx-w/2;
  for(let i=0;i<4;i++) {
    const u=x+w*.355+dx*i, end=first+i;
    if(end===active) box(u-dx*.46,y-15,dx*.92,92,8,'#76e3ff1a');
    label(String(end),u,y,15,end===active?CYAN:PALE);
    for(let t=0;t<2;t++) {
      const score=history[end-1]?.[t];
      label(score??'–',u,y+31+t*30,17,score===undefined?'#6792b3':'white');
    }
  }
  label('END',x,y,14,PALE,700,'left',1);
  label('TOT',x+w*.946,y,14,PALE);
  for(let t=0;t<2;t++) {
    const v=y+31+t*30;
    label(teamName[t].toUpperCase(),x,v,15,colors[t],800,'left',.7);
    label(m.totals[t],x+w*.946,v,18,'white',900);
  }
}
function scoreboard() {
  const cx=W-rightCenter(), w=hudWidth(), x=cx-w/2, f=Math.min(w/326,1);
  const lw=Math.min(w*.94,313);
  g.drawImage(logo,cx-lw/2,121-lw*.2848,lw,lw*.5696);
  panel(x,235,w,478);
  label(m.end>ENDS?'EXTRA END '+(m.end-ENDS):'END '+m.end+' / '+ENDS,x+23,275,23*f,'white',900,'left',.55,true);
  label(levels[difficulty].toUpperCase(),x+w-23,276,14*f,CYAN,700,'right',1.4);
  line(x+20,308,x+w-20,308,'#6088aa75');
  for(const team of [RED,YELLOW]){
    const y=366+team*103;
    if(m.team===team) box(x+11,y-48,w-22,96,13,team===RED?'#fb4a6117':'#ffc62717');
    rock(x+46*f,y-13,23*f,team);
    label(teamName[team],x+82*f,y-13,24*f,'white',800,'left');
    if(m.hammer===team) icon('hammer',x+155*f,y-13,24*f,GOLD);
    label(m.totals[team],x+w-32*f,y-6,46*f,'white',900,'right');
    for(let i=0;i<8;i++){
      const xx=x+(33+i*26)*f;
      if(i<8-m.used[team]) rock(xx,y+25,10.5*f,team,-.4,false);
      else dot(xx,y+25,8*f,'#04203e','#678fb1a0',1.4);
    }
  }
  line(x+20,530,x+w-20,530,'#6088aa75');
  scoreTable(cx,566,w-45,m.history,m.end);
  icon('hammer',cx-78*f,677,20*f,GOLD);
  label((m.hammer===RED?'You throw':'CPU throws')+' last',cx+16*f,677,16*f,PALE);
  const settled=m.phase==='slide'?m.before:m.stones;
  const sc=score(settled);
  const msg=sc.team===null?'House empty':(sc.team===RED?'Red':'Yellow')+' lies '+sc.points;
  label('IN THE HOUSE',cx,768,15,PALE,700,'center',2.2);
  label(sc.team===null && settled.some(inHouse)?'Tied':msg,cx,807,26*f,
    sc.team===null?'white':colors[sc.team],900,'center',.2,true);
}
function powerBounds() {
  const w=hudWidth()-57;
  return {x:rightCenter()-w/2,y:542,w};
}
function powerSlider() {
  const {x,y,w}=powerBounds(), cx=rightCenter();
  const p=aiming.power;
  const active=target('power','Throw power',x-12,y-23,w+24,46,()=>{});
  label('POWER',x,y-45,16,PALE,700,'left',1.7);
  label(Math.round(p)+'%',x+w,y-45,23,'white',900,'right');
  box(x-2,y-9,w+4,18,9,'#03132f','#4f7499',1.5);
  box(x,y-7,w,14,7,linear(x,0,x+w,0,'#379efb',[.56,'#5cf4da'],[.74,'#ffe55b'],'#ff713b'));
  box(x+p*w/100,y-7,w*(1-p/100),14,7,'#03153191');
  for(const n of [40,60,90]) {
    const u=x+w*n/100;
    line(u,y-11,u,y+11,'#ffffffbd',2.2);
  }
  const tx=x+w*p/100;
  dot(tx,y,active?14:12,CYAN,'#062140',2);
  dot(tx,y,8,'white');
  const sz=w<239?12:14;
  label('Guard',x+w*.365,y+31,sz,PALE,400);
  label('Draw',cx+w*.10,y+31,sz,PALE,400);
  label('Hit',x+w*.90,y+31,sz,PALE,400);
}
function textButton(id,text,cx,y,w,h,action) {
  const over=target(id,text,cx-w/2,y,w,h,action);
  box(cx-w/2,y,w,h,14,over?'#21517a':'#102e54',over?CYAN:'#547da2',1.6);
  label(text,cx,y+h/2,18,'white',800,'center',.6);
}
function deliveryPanel() {
  const cx=rightCenter(), w=hudWidth(), x=cx-w/2, f=Math.min(w/330,1);
  const player=m.team===RED, aimingNow=m.phase==='aim', rolling=m.phase==='slide';
  const settled=m.phase==='settle'||m.phase==='result';
  const turn=aimingNow?'YOUR TURN':settled?'SHOT RESULT':player?'ON THE ICE':'CPU TURN';
  const info=aimingNow||m.phase==='thinking'?1:0;
  panel(x,184,w,536);
  rock(cx-106*f,247,30*f,m.team);
  label(turn,cx-60*f,231,26*f,'white',900,'left',.6,true);
  label('Stone '+(m.used[m.team]+info)+' of 8',cx-60*f,265,19*f,PALE,400,'left');
  line(x+20,304,x+w-20,304,'#6088aa75');
  if(aimingNow) {
    label('CURL',x+26,347,16,PALE,700,'left',1.7);
    label(aiming.turn>0?'Right':'Left',x+w-26,347,16,CYAN,700,'right');
    segments([['Out-turn','out','out'],['In-turn','in','in']],aiming.turn>0?1:0,
      x+23,375,w-46,63,i=>setTurn(i?1:-1));
    powerSlider();
    primary('throw','THROW',cx,617,w-48,66,deliver);
  } else if(settled) {
    const {title,detail,warning}=m.feedback;
    const accent=warning?GOLD:CYAN;
    icon(warning?'close':'target',cx,403,72,accent);
    label(title,cx,493,(title.length>15?25:31)*f,accent,900,'center',0,true);
    if(detail) label(detail,cx,542,20*f,'white',700);
    label(m.phase==='result'||m.number===16?'End complete':player?'CPU is next':'Your turn next',cx,625,19*f,PALE,400);
  } else if(!player) {
    icon('target',cx,408,66,GOLD);
    label(m.cpu.type,cx,492,32*f,'white',900,'center',.4,true);
    label(rolling?'Stone in motion':'Lining up a shot…',cx,541,19*f,PALE,400);
    textButton('fast',m.fast?'Normal speed':'Fast forward',cx,622,w-54,56,()=>{m.fast=!m.fast;});
  } else {
    icon('broom',cx,410,76,sweeping()?GOLD:CYAN);
    label(sweeping()?'SWEEPING':canSweep()?'HOLD TO SWEEP':'ROLLING OUT',cx,490,24*f,'white',900,'center',.4,true);
    label('Sweep to go farther',cx,539,19*f,PALE,400);
    label('with less curl.',cx,566,19*f,PALE,400);
    if(canSweep()) primary('sweep','SWEEP',cx,617,w-48,66,()=>{},false);
  }
  if(aimingNow) {
    const advice=trace.out || (trace.hit?'Contact ahead':'Click the ice to aim');
    label(advice,cx,770,21*f,trace.out||trace.hit?GOLD:CYAN,800);
    label('Click Throw or tap Space to shoot',cx,807,17*f,'white',400);
    label('Hold click or Space to sweep',cx,836,17*f,PALE,400);
  } else if(!player&&rolling) {
    label('Watch the yellow stone',cx,787,18*f,PALE);
  } else if(player&&rolling) {
    label('Hold click or Space',cx,787,20*f,CYAN,800);
  }
}
function playScreen() {
  g.drawImage(landscape,0,0,W,H);
  snow();
  rect(0,0,W,H,vertical(0,H,'#01112e4f','#0414347f','#041633ee'));
  drawSheet(view());
  scoreboard();
  deliveryPanel();
  utilities();
}
function dialogTitle(title,y,sz=40) {
  label(title,W/2,y+3,sz,'#031532',900,'center',.9,true);
  label(title,W/2,y,sz,'white',900,'center',.9,true);
}
function dialog() {
  ui=[]; drawingDialog=true;
  const cx=W/2;
  rect(0,0,W,H,'#010d24bb');
  if(modal==='help') {
    panel(cx-351,57,702,786);
    dialogTitle('HOW TO PLAY',121);
    const tips=[
      ['target','Get closest to the center','Play red against yellow. Only stones touching the rings','or inside them count. Closest to the button wins the end.'],
      ['in','Pick a curl, then aim','Click or drag on the ice to set a target. The dots show','your unswept path up to a collision or stop.'],
      ['power','Adjust power and throw','Use more power for hits. Click Throw or tap Space to shoot.','You can also drag from the red stone and release on the ice.'],
      ['broom','Sweep while moving','Hold the mouse button or Space to travel farther and','straighten the curl. Use short bursts to avoid overshooting.'],
      ['hammer','Score and keep the hammer in mind','Each stone closer than the best opposing stone earns a point.','The other team throws last next end. A blank keeps the hammer.']
    ];
    tips.forEach(([ic,name,a,b],i)=>{
      const y=202+i*100;
      icon(ic,cx-286,y+22,44,CYAN);
      label(name,cx-238,y,21,'white',800,'left');
      label(a,cx-238,y+29,17.5,PALE,400,'left');
      label(b,cx-238,y+53,17.5,PALE,400,'left');
    });
    label('Clear the far hog line. Avoid the sides and back line.',cx,701,17,CYAN);
    label('Opposing guards are protected from removal for the first five throws.',cx,727,17,CYAN);
    primary('back','GOT IT',cx,757,262,56,closeDialog,false);
  } else if(modal==='pause') {
    panel(cx-238,178,476,544);
    dialogTitle('MATCH PAUSED',250);
    label('End '+m.end+'   •   '+levels[difficulty],cx,305,19,PALE);
    primary('resume','RESUME',cx,354,340,66,closeDialog);
    textButton('guide','How to play',cx,456,340,55,()=>openDialog('help'));
    textButton('restart','Restart match',cx,535,340,55,newMatch);
    textButton('menu','Main menu',cx,614,340,55,mainMenu);
  } else {
    const final=modal==='final', win=m.totals[0]>m.totals[1];
    const champion=final?(win?RED:YELLOW):result.team;
    panel(cx-280,105,560,690);
    label(final?'MATCH RESULT':'END '+m.end+' COMPLETE',cx,156,17,CYAN,800,'center',2.3);
    if(champion!==null) rock(cx,236,46,champion);
    else icon('target',cx,236,66,CYAN);
    dialogTitle(final?(win?'YOU WIN!':'CPU WINS'):champion===null?'BLANK END':
      (champion===RED?'RED':'YELLOW')+' SCORES '+result.points,333,42);
    label('YOU',cx-142,409,23,colors[0],900);
    label(m.totals[0]+'  –  '+m.totals[1],cx,409,33,'white',900);
    label('CPU',cx+142,409,23,colors[1],900);
    line(cx-211,448,cx+211,448,'#5689ac88');
    scoreTable(cx,484,414,m.history,m.end);
    const hammer=nextHammer(m.hammer,result.team);
    const extra=m.end>=ENDS&&!final;
    label(final?(win?'Victory on the ice':'Ready for a rematch?'):
      (extra?'Extra end  •  ':'')+(hammer===RED?'You throw':'CPU throws')+' last next end',cx,610,19,PALE);
    primary('continue',final?'PLAY AGAIN':extra?'EXTRA END':'NEXT END',cx,653,354,65,final?newMatch:nextEnd);
    textButton('menu','Main menu',cx,739,192,39,mainMenu);
  }
  drawingDialog=false;
}

// Pointer and keyboard input. A click sets up a shot without committing it.
// Starting a drag on the hack offers a single-gesture delivery.
function syncControls() {
  const key=ui.map(t=>t.id).join('|');
  if(key!==lastLayout) {
    lastLayout=key;
    controls.replaceChildren();
    for(const t of ui) {
      const button=document.createElement('button');
      button.type='button';
      button.id='control-'+t.id;
      button.dataset.control=t.id;
      button.style.left=t.x/W*100+'%';
      button.style.top=t.y/H*100+'%';
      button.style.width=t.w/W*100+'%';
      button.style.height=t.h/H*100+'%';
      if(t.id==='power') {
        button.setAttribute('role','slider');
        button.setAttribute('aria-valuemin','0');
        button.setAttribute('aria-valuemax','100');
      }
      button.addEventListener('pointerenter',()=>{hover=t.id;});
      button.addEventListener('pointerleave',()=>{if(hover===t.id)hover='';});
      button.addEventListener('click',()=>{
        const current=ui.find(u=>u.id===t.id);
        if(current && !drag) current.action();
      });
      controls.append(button);
    }
  }
  ui.forEach((t,i)=>{
    const button=controls.children[i];
    if(button.textContent!==t.name) {
      button.textContent=t.name;
      button.setAttribute('aria-label',t.name);
    }
    if(t.selected!==undefined) button.setAttribute('aria-pressed',String(t.selected));
    if(t.id==='power') button.setAttribute('aria-valuenow',Math.round(aiming.power));
  });
  canvas.style.cursor=canAim()?'crosshair':canSweep()?'pointer':'default';
}
function local(e) {
  const bounds=canvas.getBoundingClientRect();
  return {x:(e.clientX-bounds.left)*W/bounds.width,y:(e.clientY-bounds.top)*H/bounds.height};
}
function adjustPower(p) {
  setAim({...aiming,power:clamp(p,0,100)});
}
function movePointer(e) {
  if(!drag || drag.pointer!==e.pointerId || !canAim()) return;
  const {x,y}=local(e);
  if(drag.kind==='power') {
    const b=powerBounds();
    adjustPower(Math.round((x-b.x)/b.w*200)*.5);
  } else {
    if(drag.kind==='stone' && y>SHOOT_Y-45) return;
    const pos=toIce(x,y);
    setAim(planShot(pos.x,pos.y,aiming.turn));
  }
}
window.addEventListener('pointerdown',e=>{
  if(e.button!==0 || !e.isPrimary) return;
  audio.init();
  const id=e.target.dataset?.control;
  if(id) held=id;
  if(canSweep() && (!id||id==='sweep')) {
    sweepPointer=true;
    return;
  }
  if(!canAim()) return;
  const {x,y}=local(e);
  if(id==='power') drag={kind:'power',pointer:e.pointerId};
  else if(!id && Math.abs(x-W/2)<SHEET_W/2) {
    if(norm(x-W/2,y-SHOOT_Y)<40) drag={kind:'stone',pointer:e.pointerId};
    else if(y<FAR_Y+56) drag={kind:'ice',pointer:e.pointerId};
  }
  if(drag) {
    e.target.setPointerCapture(e.pointerId);
    movePointer(e);
  }
});
window.addEventListener('pointermove',movePointer);
window.addEventListener('pointerup',e=>{
  if(!e.isPrimary || e.button!==0) return;
  held=''; sweepPointer=false;
  if(!drag || e.pointerId!==drag.pointer) return;
  movePointer(e);
  const pos=local(e);
  const fire=drag.kind==='stone'&&pos.y<SHOOT_Y-55&&Math.abs(pos.x-W/2)<SHEET_W/2;
  drag=null;
  if(fire) deliver();
});
window.addEventListener('pointercancel',releaseInputs);
window.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey) return;
  const key=e.code;
  if(key==='KeyM'&&!e.repeat) { toggleSound(); return; }
  if(key==='Escape'&&!e.repeat) {
    if(drag) releaseInputs();
    else if(modal==='help'||modal==='pause') closeDialog();
    else if(live()) openDialog('pause');
    return;
  }
  if(!live()) {
    if((key==='Enter'||key==='Space') && !e.repeat && e.target.tagName!=='BUTTON') {
      e.preventDefault();
      if(modal==='help'||modal==='pause') closeDialog();
      else if(modal==='end') nextEnd();
      else newMatch();
    }
    return;
  }
  if(key==='Space') {
    e.preventDefault();
    if(e.repeat) return;
    audio.init();
    if(canAim()) held='space';
    else if(canSweep()) sweepKey=true;
  } else if(canAim()) {
    const delta=e.shiftKey ? .25 : 1;
    if(key==='ArrowUp'||key==='ArrowDown') {
      e.preventDefault();
      adjustPower(aiming.power+(key==='ArrowUp'?1:-1)*delta);
    } else if(key==='ArrowLeft'||key==='ArrowRight') {
      e.preventDefault();
      const dir=key==='ArrowRight'?1:-1;
      if(e.target.dataset?.control==='power') adjustPower(aiming.power+dir*delta);
      else setAim({...aiming,angle:clamp(aiming.angle+dir*.004*delta,-.32,.32)});
    } else if(key==='KeyQ'||key==='KeyE') setTurn(key==='KeyQ'?-1:1);
    else if(key==='Enter' && e.target.tagName!=='BUTTON' && !e.repeat) deliver();
  }
});
window.addEventListener('keyup',e=>{
  if(e.code!=='Space') return;
  sweepKey=false;
  if(held==='space' && canAim()) deliver();
  if(held==='space') held='';
});
function blurGame() {
  releaseInputs();
  if(live()) openDialog('pause');
}
window.addEventListener('blur',blurGame);
document.addEventListener('visibilitychange',()=>{ if(document.hidden) blurGame(); });

function render() {
  ui=[];
  if(screen==='title') titleScreen();
  else playScreen();
  if(modal) dialog();
  syncControls();
}
let previous=0, resizePending=false;
function frame(ms) {
  const dt=clamp((ms-previous)*.001,0,.08);
  previous=ms;
  if(resizePending) { layout(); resizePending=false; }
  if(!document.hidden) {
    if(!modal) now+=dt;
    update(dt);
    render();
  }
  requestAnimationFrame(frame);
}
function boot() {
  layout();
  rockArt.push(makeRock(RED),makeRock(YELLOW));
  render();
  window.addEventListener('resize',()=>{resizePending=true;});
  requestAnimationFrame(frame);
}
boot();
