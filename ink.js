'use strict';
const sheet = document.getElementById('ink');
const context = sheet.getContext('2d');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let width, height, image, water, nextWater, pigment, settled, original, next, grain, fiber, horizontal, vertical, edgeWarp;
let active = 0, dirty = true, writing = null;
const variant = 41;
const writingDuration = 4100;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
function noise(x, y) {
  let n = Math.imul(x + 197, 374761393) ^ Math.imul(y + 59, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function paperNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const top = noise(ix, iy) * (1-fx) + noise(ix+1, iy) * fx;
  const bottom = noise(ix, iy+1) * (1-fx) + noise(ix+1, iy+1) * fx;
  return top * (1-fy) + bottom * fy;
}
function reset() {
  writing = null;
  const bounds = sheet.getBoundingClientRect();
  const resolution = Math.min(1,930/Math.max(bounds.width,bounds.height));
  width = sheet.width = Math.max(1,Math.round(bounds.width*resolution));
  height = sheet.height = Math.max(1,Math.round(bounds.height*resolution));
  const length = width * height;
  image = context.createImageData(width, height);
  water = new Float32Array(length);
  nextWater = new Float32Array(length);
  settled = Array.from({length:3}, () => new Float32Array(length));
  original = Array.from({length:3}, () => new Float32Array(length));
  pigment = Array.from({length:3}, () => new Float32Array(length));
  next = Array.from({length:3}, () => new Float32Array(length));
  grain = new Float32Array(length);
  fiber = new Float32Array(length);
  horizontal = new Float32Array(length);
  vertical = new Float32Array(length);
  edgeWarp = new Float32Array(length);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    grain[i] = noise(x,y);
    const across = paperNoise(x/13, (y+x*.34)/1.8);
    const down = paperNoise((x-y*.27)/1.8, y/13);
    const cloud = paperNoise(x/21, y/21);
    horizontal[i] = .19 + 1.15 * across * across;
    vertical[i] = .19 + 1.15 * down * down;
    fiber[i] = .54 + .47 * grain[i] + .35 * cloud;
    edgeWarp[i] = (cloud-.5)*8 + (Math.max(across,down)-.48)*7 + (grain[i]-.5)*1.5;
  }
  active = 0;
  dirty = true;
}
function inkStrength(color) {
  return [1,3,5].map(offset => -Math.log(Math.max(8, parseInt(color.slice(offset, offset+2),16)) / 255));
}
function dab(x, y, radius, color, amount, mobility = .80) {
  const xStart = Math.max(0, Math.floor(x-radius-9));
  const yStart = Math.max(0, Math.floor(y-radius-9));
  for (let py = yStart; py < Math.min(height,y+radius+9); py++) {
    for (let px = xStart; px < Math.min(width,x+radius+9); px++) {
      const i = py * width + px;
      const distance = Math.hypot(px+.5-x, py+.5-y) / radius;
      const warp = edgeWarp[i]/Math.max(14,radius);
      const load = amount*clamp((1-distance+warp)*(color ? 3.2 : 2.4),0,1);
      if (!color) {
        water[i] = Math.min(1,water[i]+load*.74);
        continue;
      }
      water[i] = Math.min(1,water[i]+load*1.6);
      const layer = water[i] > .035 ? pigment : settled;
      for (let c=0;c<3;c++) {
        const ink = load*color[c];
        original[c][i] = Math.min(8,original[c][i]+ink*(1-mobility));
        layer[c][i] = Math.min(8,layer[c][i]+ink*mobility);
      }
    }
  }
  dirty = true;
  active = 420;
}
function spread() {
  nextWater.set(water);
  for (let c = 0; c < 3; c++) next[c].set(pigment[c]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (x + 1 < width && (water[i] >= .012 || water[i + 1] >= .012)) exchange(i, i + 1, horizontal[i]);
      if (y + 1 < height && (water[i] >= .012 || water[i + width] >= .012)) exchange(i, i + width, vertical[i]);
    }
  }
  [pigment, next] = [next, pigment];
  for (let i = 0; i < water.length; i++) {
    const moisture = nextWater[i];
    water[i] = Math.max(0, moisture - .0027 * fiber[i]);
    // The thin film at a drying edge leaves more pigment in the paper.
    if (!pigment[0][i] && !pigment[1][i] && !pigment[2][i]) continue;
    const edge = clamp(1 - moisture / .36, 0, 1);
    deposit(i, water[i] < .012 ? 1 : .0015 + .21 * edge * edge * fiber[i]);
  }
  dirty = true;
}
function deposit(i, fraction) {
  for (let c = 0; c < 3; c++) {
    const amount = pigment[c][i] * fraction;
    settled[c][i] += amount;
    pigment[c][i] -= amount;
  }
}
function exchange(a, b, permeability) {
  const wetA = water[a];
  const wetB = water[b];
  const flow = (wetA - wetB) * .19 * permeability;
  nextWater[a] -= flow;
  nextWater[b] += flow;
  const mixing = .116 * Math.min(wetA, wetB) * permeability;
  const carrier = Math.max(wetA, wetB);
  const drift = flow * 1.25 / Math.max(.09, carrier);
  for (let c = 0; c < 3; c++) {
    const p = pigment[c];
    const transfer = (p[a] - p[b]) * mixing + drift * (flow > 0 ? p[a] : p[b]);
    next[c][a] -= transfer;
    next[c][b] += transfer;
  }
}
function renderTitle() {
  const pixels = image.data;
  for (let i=0;i<water.length;i++) {
    const offset = i*4;
    const texture = .53 + .67*grain[i] + .25*fiber[i];
    const red = 1-Math.exp(-Math.max(0,(original[0][i]+settled[0][i])*texture+pigment[0][i]));
    const green = 1-Math.exp(-Math.max(0,(original[1][i]+settled[1][i])*texture+pigment[1][i]));
    const blue = 1-Math.exp(-Math.max(0,(original[2][i]+settled[2][i])*texture+pigment[2][i]));
    const alpha = Math.max(red,green,blue);
    pixels[offset] = alpha ? 255*(1-red/alpha) : 0;
    pixels[offset+1] = alpha ? 255*(1-green/alpha) : 0;
    pixels[offset+2] = alpha ? 255*(1-blue/alpha) : 0;
    pixels[offset+3] = 255*alpha;
  }
  context.putImageData(image,0,0);
}
const handwriting = {
  A: [25, 'M1 33 Q6 11 15 0 Q14 15 25 34', 'M4 20 Q12 21 24 16'],
  J: [19, 'M0 5 Q9 2 17 2', 'M16 3 Q19 20 13 31 Q5 37 0 25'],
  K: [23, 'M4 1 Q1 17 1 32', 'M22 2 L4 19 Q13 20 22 33'],
  U: [24, 'M3 3 Q0 16 2 24 Q4 35 15 30 Q22 27 23 0'],
  L: [19, 'M5 0 Q2 14 2 31 Q9 29 18 31'],
  T: [23, 'M0 7 Q10 6 23 0', 'M12 5 Q9 17 10 34'],
  Ú: [24, 'M3 3 Q0 16 2 24 Q4 35 15 30 Q22 27 23 0', 'M12 -3 Q14 -7 20 -10'],
  R: [24, 'M4 0 Q2 10 1 32', 'M4 4 Q10 -1 16 3 Q28 13 5 18 Q13 20 23 33'],
  M: [30, 'M0 34 Q2 22 4 2 Q11 7 15 23 Q23 10 28 1 L29 34'],
  Ô: [24, 'M16 2 Q7 0 2 12 Q-3 27 8 31 Q16 35 22 24 Q28 11 16 2', 'M7 -3 L14 -9 L20 -4'],
  Ž: [23, 'M1 5 Q11 5 23 1 Q16 15 2 31 Q10 29 23 31', 'M7 -9 L13 -4 L20 -10'],
  E: [21, 'M20 2 Q12 5 5 4 Q0 16 1 31 Q11 33 20 28', 'M3 17 Q10 15 17 15'],
  B: [23, 'M4 0 Q1 15 1 33', 'M4 4 Q15 -1 19 6 Q23 14 4 17 Q19 14 22 22 Q26 33 3 31'],
  Y: [22, 'M1 1 Q5 11 11 17 L22 0', 'M11 17 Q9 25 10 34'],
  Ť: [23, 'M0 7 Q10 6 23 0', 'M12 5 Q9 17 10 34', 'M7 -9 L13 -4 L19 -10'],
  H: [25, 'M5 0 Q1 15 1 32', 'M24 -1 Q20 16 20 34', 'M3 18 Q11 14 23 15'],
  N: [24, 'M1 34 Q4 16 4 2 Q11 11 21 32 Q20 20 23 0'],
  I: [12, 'M0 4 Q5 1 12 1', 'M6 3 Q4 20 5 31', 'M0 32 Q5 29 11 31'],
  O: [24, 'M16 2 Q7 0 2 12 Q-3 27 8 31 Q16 35 22 24 Q28 11 16 2'],
  C: [23, 'M22 5 Q13 -4 5 7 Q-4 23 7 31 Q14 36 23 28'],
  D: [24, 'M4 1 Q2 15 1 32', 'M4 3 Q24 1 23 16 Q21 33 2 32'],
  F: [21, 'M2 32 Q2 16 5 3 Q13 2 21 0', 'M4 16 L17 14'],
  G: [25, 'M23 5 Q14 -5 5 7 Q-3 23 7 31 Q17 37 23 25 L23 19 L14 20'],
  P: [22, 'M4 1 L1 33', 'M4 3 Q14 -2 20 5 Q28 17 4 19'],
  Q: [25, 'M16 2 Q7 0 2 12 Q-3 27 8 31 Q16 35 22 24 Q28 11 16 2', 'M14 23 L25 35'],
  S: [22, 'M21 5 Q12 -3 5 4 Q-3 13 10 16 Q25 20 19 29 Q12 38 1 29'],
  V: [24, 'M1 1 Q4 22 11 33 Q15 19 23 1'],
  W: [33, 'M1 1 Q4 20 8 33 L16 14 L22 33 Q28 20 32 0'],
  X: [24, 'M1 1 Q13 15 23 33', 'M23 1 Q10 15 1 33'],
  Z: [23, 'M1 5 Q11 5 23 1 Q16 15 2 31 Q10 29 23 31'],
  '0': [23, 'M15 2 Q6 -2 2 12 Q-2 28 8 32 Q18 37 21 21 Q27 5 15 2'],
  '1': [15, 'M2 9 L11 2 L9 33'],
  '2': [22, 'M2 8 Q11 -4 19 4 Q28 12 2 32 Q14 29 21 32'],
  '3': [22, 'M2 4 Q23 -5 20 8 Q18 13 10 15 Q26 16 20 27 Q14 37 1 29'],
  '4': [22, 'M15 1 L1 22 L21 21', 'M16 9 L15 33'],
  '5': [22, 'M21 2 L5 3 L3 17 Q18 9 21 21 Q23 35 2 30'],
  '6': [23, 'M20 3 Q5 -3 2 20 Q0 34 12 32 Q24 30 21 20 Q18 12 4 20'],
  '7': [22, 'M1 5 L21 2 Q12 15 8 33'],
  '8': [23, 'M13 16 Q-4 7 7 2 Q18 -3 21 7 Q23 12 12 17 Q-4 23 3 30 Q11 37 21 28 Q27 22 13 16'],
  '9': [23, 'M19 17 Q4 26 2 13 Q0 0 12 1 Q26 2 21 20 Q18 33 5 33'],
  '.': [8, 'M3 31 l1 1'], ',': [8, 'M5 30 l-3 6'],
  ':': [8, 'M4 13 l1 1', 'M3 31 l1 1'],
  '!': [9, 'M5 1 L4 23', 'M3 31 l1 1'],
  '?': [22, 'M1 7 Q9 -4 18 2 Q28 10 13 17 Q8 21 10 24', 'M9 31 l1 1'],
  '-': [15, 'M2 17 L13 16'], '–': [21, 'M1 18 L20 16'],
  '/': [16, 'M14 1 L2 33'], ' ': [12]
};
function beginWriting() {
  reset();
  const lines = ['AJ KULTÚRA','MÔŽE BYŤ','HNILOBA'].map(line=>Array.from(line,letter=>handwriting[letter]));
  const lineWidths = lines.map(line => line.reduce((sum,glyph) => sum+glyph[0]+2,0));
  const scale = Math.min((width<height*.9 ? width*.88 : width*.52)/Math.max(...lineWidths), height*.55/150);
  const indigo = inkStrength('#14102e');
  const radius = Math.min(width, height);
  const strokes = [];
  let distance = 0;
  let letterIndex = 0;
  lines.forEach((line, index) => {
    let x = (width-lineWidths[index]*scale)/2;
    const y = height*.45 + (index-(lines.length-1)/2)*50*scale - 19*scale;
    dab(width*.50,y+22*scale,radius*.43,null,.97);
    for (const [advance,...paths] of line) {
      const seed = variant * 29 + letterIndex++;
      const baseline = (noise(seed, 12)-.5)*5;
      const stretch = .91 + noise(seed, 13)*.23;
      const slant = (noise(seed, 14)-.5)*.24;
      for (const data of paths) {
        let path = data;
        const fallback = typeof data !== 'string';
        if (!fallback) {
          path = document.createElementNS('http://www.w3.org/2000/svg','path');
          path.setAttribute('d',data);
        }
        const length = path.getTotalLength();
        strokes.push({
          path, length, fallback, x, y:y+baseline*scale, stretch, slant,
          seed:variant * 97 + strokes.length, start:distance, end:distance+length*scale
        });
        distance += length*scale + 4*scale;
      }
      distance += 1.8*scale;
      x += (advance+2)*scale;
    }
    distance += 12*scale;
  });
  writing = {strokes, scale, color:indigo, speed:distance/writingDuration, position:0, index:0, sample:0};
}
function drawWriting(elapsed) {
  const pen = writing;
  pen.position += pen.speed*elapsed;
  while (pen.index < pen.strokes.length) {
    const stroke = pen.strokes[pen.index];
    const visible = (pen.position-stroke.start)/pen.scale;
    if (visible < 0) break;
    while (pen.sample <= Math.min(visible,stroke.length)) {
      const point = stroke.path.getPointAtLength(pen.sample);
      const key = stroke.seed * 7;
      const pooling = paperNoise(pen.sample/3.3, key);
      const grain = paperNoise(pen.sample/1.1, key+1);
      const pressure = (.39 + 1.53 * pooling * pooling) * (.86 + noise(variant, 30)*.28);
      const broken = !stroke.fallback && pooling < .33 && grain < .41;
      if (!broken) {
        const jitter = (grain-.5)*1.6;
        dab(stroke.x+(point.x + point.y*stroke.slant + jitter)*pen.scale,
          stroke.y+(point.y*stroke.stretch + jitter*.42)*pen.scale,
          Math.max(.65, 2.5*pen.scale*pressure),pen.color,.22 + .24*pooling,.29);
      }
      pen.sample += .62;
    }
    if (pen.position < stroke.end) break;
    pen.index++;
    pen.sample = 0;
  }
  if (pen.index === pen.strokes.length) writing = null;
}

const blooms = [
  {at:250, x:.10,y:.025,size:.145},
  {at:1200,x:1.01,y:.64,size:.18},
  {at:2350,x:-.035,y:.82,size:.20},
  {at:5200,x:.99,y:.23,size:.053}
];
function bloom(spec,index) {
  const size = Math.min(width,height)*spec.size;
  const x = width*spec.x, y = height*spec.y;
  const ink = inkStrength('#251d59');
  for (let i=0;i<7;i++) {
    const angle = noise(i,index+118)*Math.PI*2;
    const distance = size*(.20+noise(i,index+123)*.66);
    const px=x+Math.cos(angle)*distance, py=y+Math.sin(angle)*distance;
    const radius=size*(.35+noise(i,index+130)*.37);
    dab(px,py,radius*1.22,null,.89);
    dab(px,py,radius,ink,.12+noise(i,index+140)*.15);
  }
}
let animation = 0, elapsed = 0, last = null, nextBloom = 0;
function tick(now) {
  animation = requestAnimationFrame(tick);
  if (last!==null && now-last<30) return;
  const delta = last===null ? 0 : Math.min(50,now-last);
  last = now;
  elapsed += delta;
  while (nextBloom<blooms.length && elapsed>=blooms[nextBloom].at) {
    bloom(blooms[nextBloom],nextBloom);
    nextBloom++;
  }
  if (writing) drawWriting(delta);
  if (active>0) {
    spread();
    active--;
  }
  if (dirty) {
    renderTitle();
    dirty = false;
  }
  if (!writing && active===0 && nextBloom===blooms.length) cancelAnimationFrame(animation);
}
function start() {
  cancelAnimationFrame(animation);
  elapsed=0;
  last=null;
  nextBloom=0;
  beginWriting();
  if (reducedMotion.matches) {
    blooms.forEach(bloom);
    drawWriting(writingDuration+1);
    for(let i=0;i<24;i++) spread();
    renderTitle();
  } else {
    animation=requestAnimationFrame(tick);
  }
  document.documentElement.classList.add('ink-ready');
}
if (context) {
  start();
  let resizeTimer;
  let previousWidth = sheet.clientWidth;
  window.addEventListener('resize',()=> {
    if (sheet.clientWidth===previousWidth) return;
    previousWidth=sheet.clientWidth;
    clearTimeout(resizeTimer);
    resizeTimer=setTimeout(start,130);
  });
  reducedMotion.addEventListener('change',start);
}
