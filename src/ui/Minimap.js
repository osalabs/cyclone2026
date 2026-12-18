import { CONFIG } from '../config.js';
import { clamp, TAU } from '../systems/utils.js';

function circle(ctx, x, y, r, fill, stroke) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function chartBackground(world) {
  const canvas = document.createElement('canvas');
  const { n, h } = world;
  canvas.width = canvas.height = 840;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0c3248';
  ctx.fillRect(0, 0, 840, 840);
  ctx.fillStyle = '#37607666';
  for (let i = 0; i < 840; i += 84) {
    ctx.fillRect(i, 0, 1, 840);
    ctx.fillRect(0, i, 840, 1);
  }
  const step = 840 / (n - 1);
  for (let i = 0; i < h.length; i++) {
    if (h[i] < -2.3) continue;
    ctx.fillStyle = h[i] <= 0 ? '#18536a' : h[i] < 0.77 ? '#ddc785' : h[i] < 3.4 ? '#509b72' : '#398468';
    const x = (i % n - 0.5) * step, y = (Math.floor(i / n) - 0.5) * step;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(x + step) - Math.round(x), Math.round(y + step) - Math.round(y));
  }
  return canvas;
}

const offsets = [0, -13, 13, -25, 25].flatMap(dx =>
  [29, -29, 35, -35, 21, -21, 0, 40, -40, 12, -12].map(dy => [dx, dy]));

// Keep the lettering upright in both views. Try the opposite coast if
// a marker passes over the name. Reuse the result until a marker moves.
function labelLayout(ctx, islands, size, xy, compact, markers) {
  const fontSize = compact ? 29 : 22;
  ctx.font = '700 ' + fontSize + 'px Condensed, sans-serif';
  const placed = [];
  const centers = islands.map(xy);
  // Islands beneath moving symbols have fewer free positions.
  const clearance = centers.map(([x, y]) =>
    Math.min(54, ...markers.map(([mx, my]) => Math.hypot(x - mx, y - my))));
  const order = [...islands].sort((a, b) => clearance[a.id] - clearance[b.id]);
  for (const { name, id } of order) {
    const [x, y] = centers[id];
    const width = Math.min(ctx.measureText(name).width, id ? 78 : 91);
    let best = Infinity, top, left;
    for (const [dx, dy] of offsets) {
      const px = clamp(x + dx, width / 2 + 5, size - width / 2 - 5);
      const py = y + dy;
      if (py < fontSize / 2 || py > size - fontSize / 2) continue;
      let cost = Math.abs(dx) * 0.55;
      for (const label of placed) {
        if (Math.abs(px - label.x) < (width + label.width) / 2 + 5)
          cost += Math.max(0, fontSize - Math.abs(py - label.y)) * 100;
      }
      for (const [mx, my, radius] of markers) {
        const gap = Math.max(0, Math.abs(px - mx) - width / 2 - 2);
        const dz = Math.max(0, Math.abs(py - my) - fontSize * 0.41);
        cost += Math.max(0, radius - Math.hypot(gap, dz)) * 15;
      }
      for (const [cx, cy] of centers) {
        if (Math.abs(px - cx) < width / 2 + 10) cost += Math.max(0, 22 - Math.abs(py - cy));
      }
      if (cost < best) { best = cost; left = px; top = py; }
      if (!best) break;
    }
    placed.push({ name, x: left, y: top, width, home: id === 0 });
  }
  return placed;
}

export class Minimap {
  constructor(world) {
    this.world = world;
    this.background = chartBackground(world);
  }

  draw(canvas, state, north) {
    const ctx = canvas.getContext('2d');
    // Keep type and aircraft symbols in chart units. Only positions and
    // the physical storm footprint scale with the world.
    const size = 420, unit = size / this.world.size;
    const { heli, storm } = state;
    const sign = north ? 1 : -1;
    const xy = obj => [size / 2 + obj.x * sign * unit, size / 2 + obj.z * sign * unit];
    const scale = canvas.width / size;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.save();
    if (!north) {
      ctx.translate(size, size);
      ctx.rotate(Math.PI);
    }
    ctx.drawImage(this.background, 0, 0, size, size);
    ctx.restore();
    ctx.lineWidth = 1.2;
    const [sx, sy] = xy(storm);
    const [hx, hy] = xy(heli);
    circle(ctx, sx, sy, CONFIG.cyclone.mid * unit, '#eb55683d', '#ff8589bb');
    circle(ctx, sx, sy, CONFIG.cyclone.near * unit, '#ec364e75');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const compact = canvas.clientWidth < 190;
    const markers = [[sx, sy, 17], [hx, hy, compact ? 20 : 17], ...state.planes.map(p => [...xy(p), 11])];
    const layoutKey = [north, compact, document.fonts.status, ...markers.flat().map(Math.round)].join('/');
    if (this.layoutKey !== layoutKey) {
      this.labels = labelLayout(ctx, this.world.islands, size, xy, compact, markers);
      this.layoutKey = layoutKey;
    }
    ctx.strokeStyle = '#072536';
    ctx.lineWidth = 5;
    for (const label of this.labels) {
      if (label.home && state.cratesCollected === CONFIG.crateCount) {
        const height = compact ? 27 : 22;
        ctx.fillStyle = '#ffd365';
        ctx.fillRect(label.x - label.width / 2 - 3, label.y - height / 2, label.width + 6, height);
        ctx.fillStyle = '#092b40';
      } else {
        ctx.strokeText(label.name, label.x, label.y, label.width);
        ctx.fillStyle = label.home ? '#ffc67d' : '#f7ffff';
      }
      ctx.fillText(label.name, label.x, label.y, label.width);
    }
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(0.76, 0.76);
    ctx.rotate(storm.t * storm.direction);
    circle(ctx, 0, 0, 15, '#d63049');
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#fff2f0';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(0, -2.8);
      ctx.bezierCurveTo(9, -3, 10, 6, 4, 12);
      ctx.stroke();
      ctx.rotate(TAU / 3);
    }
    ctx.restore();

    for (const p of state.planes) {
      ctx.save();
      ctx.translate(...xy(p));
      ctx.scale(Math.sign(p.vx) * sign, 1);
      ctx.fillStyle = '#ffafad';
      ctx.fill(new Path2D('M-9 -4 L-5 -2 L-2 -2 L-5 -10 H-2 L3 -2 L10 0 L3 2 L-2 10 H-5 L-2 2 L-5 2 L-9 4 Z'));
      ctx.restore();
    }
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(heli.heading + (north ? 0 : Math.PI));
    const r = compact ? 1.65 : 1.32;
    ctx.scale(r, r);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#082235';
    ctx.fillStyle = '#ffffff';
    const arrow = new Path2D('M0 -12 8 9 0 5 -8 9Z');
    ctx.stroke(arrow);
    ctx.fill(arrow);
    ctx.restore();
  }
}
