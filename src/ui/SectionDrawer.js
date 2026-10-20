/**
 * SectionDrawer v5.0 — Technical 2D cross-section diagrams
 *   · Background grid (10 mm) + frame + section axes (x horizontal / y vertical)
 *   · External & internal dimension lines (h, b, tw, tf, r, Ø)
 *   · CDG marker with crosshair
 *   · Theme-aware palette (dark / light)
 *   · Legend row with dominant ratios at the bottom
 */
export class SectionDrawer {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this._light = false;
  }

  setTheme(light) { this._light = !!light; }

  _palette() {
    return this._light
      ? { bg:'#ffffff', grid:'rgba(80,90,120,0.10)', frame:'rgba(80,90,120,0.25)',
          fill:'rgba(61,111,255,0.14)', stroke:'#3d6fff',
          dim:'rgba(170,130,0,0.85)', dimLine:'rgba(170,130,0,0.35)',
          axisY:'rgba(15,140,130,0.9)', axisZ:'rgba(180,60,170,0.9)',
          cdg:'#c0383b', label:'#1f2636', legend:'rgba(20,30,60,0.6)' }
      : { bg:'#12151e', grid:'rgba(255,255,255,0.05)', frame:'rgba(255,255,255,0.12)',
          fill:'rgba(79,127,255,0.16)', stroke:'#6b93ff',
          dim:'#facc15', dimLine:'rgba(250,204,21,0.35)',
          axisY:'rgba(45,212,191,0.9)', axisZ:'rgba(232,121,249,0.9)',
          cdg:'#ff7070', label:'#9aa0bc', legend:'rgba(190,200,220,0.8)' };
  }

  clear() {
    if (!this.canvas) return;

    // Reassigning the backing-store dimensions clears every pixel and resets
    // the complete 2D state (transform, clip, dash, alpha and compositing).
    // This prevents dimensions from a previous profile leaking into the next.
    const w = this.width = this.canvas.clientWidth || 112;
    const h = this.height = this.canvas.clientHeight || 112;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.ctx = this.canvas.getContext('2d');
    if (!this.ctx) return;

    const ctx = this.ctx;
    const p = this._palette();
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, w, h);
    this._drawGrid(p);
    ctx.strokeStyle = p.frame;
    ctx.lineWidth = 1;
    ctx.strokeRect(4, 4, w - 8, h - 8);
  }

  _drawGrid(p) {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    ctx.strokeStyle = p.grid;
    ctx.lineWidth = 1;
    const step = 12;
    ctx.beginPath();
    for (let x = step; x < w; x += step) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = step; y < h; y += step) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  }

  draw(bimElement) {
    this.clear();
    if (!bimElement || !this.ctx) return;

    const { type } = bimElement;
    if (type === 'profile') {
      this._drawProfile(bimElement);
      return;
    }
    // Preserve the established non-profile drawings on their original layout.
    const { width, height } = this;
    this.ctx.save(); this.ctx.scale(width / 312, height / 156);
    this.width = 312; this.height = 156;
    if (type === 'plate') this._drawPlate(bimElement);
    else if (type === 'fastener') this._drawFastener(bimElement);
    else if (type === 'weld') this._drawWeld(bimElement);
    this._drawLegend(bimElement);
    this.ctx.restore(); this.width = width; this.height = height;
  }

  _drawProfile(element) {
    const section = element.sectionGeometry;
    if (!section) return;
    const ctx = this.ctx, p = this._palette(), w = this.width, h = this.height;
    const compact = w < 220;
    const margin = compact ? 20 : 76;
    const scale = Math.min((w - margin * 2) / section.b, (h - margin * 2) / section.h);
    const cx = w / 2 - (compact ? 2 : 0), cy = h / 2 - (compact ? 2 : 0);
    const screen = (x, y) => [cx + x * scale, cy - y * scale];
    const line = (a, b, color, dash = []) => {
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
    };
    const text = (label, x, y, color = p.label, align = 'center') => {
      ctx.font = `600 ${compact ? 8 : 11}px Inter, Arial, sans-serif`;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      const width = ctx.measureText(label).width;
      ctx.fillStyle = p.bg;
      ctx.fillRect(x - (align === 'center' ? width / 2 : 0) - 2, y - 6, width + 4, 12);
      ctx.fillStyle = color; ctx.fillText(label, x, y);
    };
    ctx.beginPath();
    for (const contour of section.contours) {
      contour.forEach((point, i) => { const xy = screen(point.x, point.y); if (i === 0) ctx.moveTo(...xy); else ctx.lineTo(...xy); });
      ctx.closePath();
    }
    ctx.fillStyle = this._light ? '#e4ecf1' : '#26384a';
    ctx.strokeStyle = this._light ? '#394e60' : '#adc4d8'; ctx.lineWidth = compact ? 1.2 : 1.5;
    ctx.fill('evenodd'); ctx.stroke();
    const { bounds: b, centroid: c } = section;
    const C = screen(c.x, c.y);
    const [left, top] = screen(b.minX, b.maxY), [right, bottom] = screen(b.maxX, b.minY);
    const axisX = this._light ? '#22668b' : '#72b9e1', axisY = this._light ? '#a45020' : '#f2b184';
    line([left - 5, C[1]], [right + 5, C[1]], axisX, [5, 3]);
    line([C[0], top - 5], [C[0], bottom + 5], axisY, [5, 3]);
    text('x', right + 9, C[1], axisX); text('y', C[0], top - 10, axisY);
    ctx.fillStyle = this._light ? '#172d3d' : '#f1f6fa';
    ctx.beginPath(); ctx.arc(...C, compact ? 2 : 3, 0, Math.PI * 2); ctx.fill();
    if (!compact) text('C', C[0] + 10, C[1] - 10);
    const number = value => Number(value.toFixed(2)).toLocaleString('es-ES');
    const dimV = (x, y1, y2, symbol, value) => {
      const color = this._light ? '#667986' : '#90a6b8';
      line([x, y1], [x, y2], color);
      line([x - 3, y1 - 2], [x + 3, y1 + 2], color);
      line([x - 3, y2 - 2], [x + 3, y2 + 2], color);
      ctx.save(); ctx.translate(x + (compact ? 7 : 13), (y1 + y2) / 2); ctx.rotate(-Math.PI / 2);
      text(compact ? symbol : `${symbol} = ${number(value)} mm`, 0, 0, color); ctx.restore();
    };
    const dimH = (x1, x2, y, symbol, value) => {
      const color = this._light ? '#667986' : '#90a6b8';
      line([x1, y], [x2, y], color);
      line([x1 - 2, y - 3], [x1 + 2, y + 3], color);
      line([x2 - 2, y - 3], [x2 + 2, y + 3], color);
      text(compact ? symbol : `${symbol} = ${number(value)} mm`, (x1 + x2) / 2, y + (compact ? 7 : 13), color);
    };
    if (section.series === 'CHS') {
      dimH(left, right, bottom + (compact ? 7 : 25), 'D', section.h);
      if (!compact) dimH(screen(-section.h / 2 + section.tw, 0)[0], screen(section.h / 2 - section.tw, 0)[0], C[1] + 20, 'd', section.h - 2 * section.tw);
    } else {
      dimV(right + (compact ? 7 : 28), top, bottom, 'h', section.h);
      dimH(left, right, bottom + (compact ? 7 : 28), 'b', section.b);
      if (!compact && !['L', 'SHS'].includes(section.series)) {
        const d = section.clearDepth;
        dimV(left - 28, cy - d * scale / 2, cy + d * scale / 2, 'd', d);
        const webX = section.series === 'UPN' ? -section.b / 2 + section.tw / 2 : 0;
        dimH(screen(webX - section.tw / 2, 0)[0], screen(webX + section.tw / 2, 0)[0], cy + 30, 'tw', section.tw);
        const flangeX = section.series === 'IPN' ? section.b / 4 : section.series === 'UPN' ? 0 : section.b / 2;
        const flangeTop = screen(flangeX, section.h / 2);
        const flangeInner = screen(flangeX, section.h / 2 - section.tf);
        line(flangeTop, [right + 52, flangeTop[1]], this._light ? '#bcc8cf' : '#4b6172', [2, 3]);
        line(flangeInner, [right + 52, flangeInner[1]], this._light ? '#bcc8cf' : '#4b6172', [2, 3]);
        dimV(right + 52, flangeTop[1], flangeInner[1], 'tf', section.tf);
      }
    }
    if (!compact) {
      const label = ['L', 'SHS', 'CHS'].includes(section.series) ? 't' : 'r';
      const value = label === 't' ? section.tw : section.r;
      let target;
      if (label === 'r') {
        const path = element.sectionGeometry.shape;
        const arc = path.curves.find(curve => curve.isEllipseCurve && Math.abs(curve.xRadius - section.r) < 1e-8 && curve.aY > 0 && curve.aX > -section.b / 2);
        const point = arc?.getPoint(.5);
        target = point ? screen(point.x, point.y) : screen(section.tw / 2, section.h / 2 - section.tf - section.r);
      } else if (section.series === 'L') target = screen(-section.b / 2 + section.tw / 2, section.h / 4);
      else if (section.series === 'CHS') target = screen(section.h / 2 - section.tw / 2, 0);
      else target = screen(section.b / 2 - section.tw / 2, section.h / 4);
      line(target, [right + 16, top - 24], p.legend);
      text(`${label} = ${number(value)} mm`, right, top - 32, p.legend);
      if (Math.abs(section.moments.Ixy) > 1e-6) {
        const angle = section.moments.theta, radius = Math.min(section.b, section.h) * scale * .42;
        for (const [name, alpha] of [['u', angle], ['v', angle + Math.PI / 2]]) {
          const dx = Math.cos(alpha) * radius, dy = -Math.sin(alpha) * radius;
          line([C[0] - dx, C[1] - dy], [C[0] + dx, C[1] + dy], '#86719a', [3, 4]);
          text(name, C[0] + dx + 8, C[1] + dy, '#86719a');
        }
      }
      text('Sección local · cotas en mm', w / 2, 20, p.legend);
    }
  }

  _drawPlate(el) {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const p = this._palette();
    const wMM = (el.params.width || 0.3) * 1000;
    const hMM = (el.params.height || 0.3) * 1000;
    const tMM = (el.params.thickness || 0.01) * 1000;

    const margin = { l:50, r:48, t:32, b:52 };
    const scale = Math.min((w - margin.l - margin.r) / wMM, (h - margin.t - margin.b) / hMM);
    const cx = w / 2, cy = h / 2 - 2;
    const W = wMM * scale, H = hMM * scale;

    ctx.fillStyle = 'rgba(34,197,94,0.18)';
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 1.5;
    ctx.fillRect(cx - W/2, cy - H/2, W, H);
    ctx.strokeRect(cx - W/2, cy - H/2, W, H);

    this._drawAxes(cx, cy, H, W, p);
    this._drawCDG(cx, cy, p);
    this._dimV(cx + W/2 + 22, cy - H/2, cy + H/2, `H=${hMM}`, p);
    this._dimH(cx - W/2, cx + W/2, cy + H/2 + 22, `W=${wMM}`, p);
    ctx.fillStyle = p.dim;
    ctx.font = '500 8.5px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`t=${tMM.toFixed(0)}`, cx + W/2 + 6, cy - H/2 - 6);
    this._drawLabel(el.designation || 'Placa', p);
  }

  _drawFastener(el) {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const p = this._palette();
    const cx = w / 2, cy = h / 2 - 10;

    const metric = parseInt(String(el.params.metric || 'M16').replace(/\D/g,'')) || 16;
    const shaftW = Math.max(6, metric * 0.6);
    const headW  = shaftW * 1.7;
    const headH  = shaftW * 0.8;
    const shankL = 60;

    ctx.fillStyle = 'rgba(234,179,8,0.18)';
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.5;

    // Head (hex outline)
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 2;
      const x = cx + (headW/2) * Math.cos(a);
      const y = cy - shankL/2 - headH/2 + (headH/2) * Math.sin(a);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();

    // Shank
    ctx.fillRect(cx - shaftW/2, cy - shankL/2, shaftW, shankL);
    ctx.strokeRect(cx - shaftW/2, cy - shankL/2, shaftW, shankL);

    // Threaded end lines
    ctx.strokeStyle = 'rgba(234,179,8,0.45)';
    for (let y = cy + shankL/2 - 14; y < cy + shankL/2 - 2; y += 3) {
      ctx.beginPath(); ctx.moveTo(cx - shaftW/2, y); ctx.lineTo(cx + shaftW/2, y); ctx.stroke();
    }

    // Washer + nut
    ctx.strokeStyle = '#eab308';
    ctx.strokeRect(cx - headW/2 + 2, cy + shankL/2, headW - 4, 4);
    ctx.strokeRect(cx - headW/2 + 4, cy + shankL/2 + 5, headW - 8, headH - 2);

    // Dim
    this._dimV(cx + headW/2 + 16, cy - shankL/2, cy + shankL/2, `L≈${shankL}mm`, p);
    ctx.fillStyle = p.dim;
    ctx.font = '500 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`Ø=${metric}`, cx, cy - shankL/2 - headH - 8);

    this._drawLabel(el.designation || el.params.metric || 'Fastener', p);
  }

  _drawWeld(el) {
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const p = this._palette();
    const cx = w / 2, cy = h / 2;

    ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    const zigzag = [0, 10, -10, 10, -10, 10, 0];
    zigzag.forEach((dy, i) => {
      const x = cx - 30 + i * 10;
      const y = cy + dy;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.stroke();
    this._drawLabel('Cordón de soldadura', p);
  }

  // ─── HELPERS ───────────────────────────────────────────────────
  _drawAxes(cx, cy, H, B, p) {
    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = p.axisZ;
    ctx.setLineDash([8, 4, 2, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - B/2 - 16, cy);
    ctx.lineTo(cx + B/2 + 16, cy);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = p.axisZ;
    ctx.font = '700 9px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('z', cx + B/2 + 18, cy + 3);
    ctx.textAlign = 'right';
    ctx.fillText('z', cx - B/2 - 18, cy + 3);

    ctx.strokeStyle = p.axisY;
    ctx.setLineDash([8, 4, 2, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, cy - H/2 - 16);
    ctx.lineTo(cx, cy + H/2 + 16);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = p.axisY;
    ctx.textAlign = 'center';
    ctx.fillText('y', cx, cy - H/2 - 18);
    ctx.fillText('y', cx, cy + H/2 + 24);
    ctx.restore();
  }

  _drawCDG(cx, cy, p) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = p.cdg;
    ctx.lineWidth = 1.2;
    const s = 5;
    ctx.beginPath(); ctx.moveTo(cx - s, cy); ctx.lineTo(cx + s, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - s); ctx.lineTo(cx, cy + s); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = p.cdg;
    ctx.font = '500 8px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('CDG', cx + 6, cy - 5);
    ctx.restore();
  }

  _dimV(x, y1, y2, label, p, _invert = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = p.dimLine;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x, y2); ctx.stroke();
    // Extension ticks
    ctx.strokeStyle = p.dim;
    ctx.beginPath();
    ctx.moveTo(x - 3, y1); ctx.lineTo(x + 3, y1);
    ctx.moveTo(x - 3, y2); ctx.lineTo(x + 3, y2);
    ctx.stroke();
    // Arrows
    const a = 3;
    ctx.beginPath(); ctx.moveTo(x - a, y1 + a); ctx.lineTo(x, y1); ctx.lineTo(x + a, y1 + a); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - a, y2 - a); ctx.lineTo(x, y2); ctx.lineTo(x + a, y2 - a); ctx.stroke();
    // Rotated text
    ctx.translate(x + 10, (y1 + y2) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = p.dim;
    ctx.font = '600 8.5px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  _dimH(x1, x2, y, label, p, above = false) {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = p.dimLine;
    ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
    ctx.strokeStyle = p.dim;
    ctx.beginPath();
    ctx.moveTo(x1, y - 3); ctx.lineTo(x1, y + 3);
    ctx.moveTo(x2, y - 3); ctx.lineTo(x2, y + 3);
    ctx.stroke();
    const a = 3;
    ctx.beginPath(); ctx.moveTo(x1 + a, y - a); ctx.lineTo(x1, y); ctx.lineTo(x1 + a, y + a); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x2 - a, y - a); ctx.lineTo(x2, y); ctx.lineTo(x2 - a, y + a); ctx.stroke();
    ctx.fillStyle = p.dim;
    ctx.font = '600 8.5px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, (x1 + x2) / 2, y + (above ? -5 : 11));
    ctx.restore();
  }

  _drawLabel(text, p) {
    const ctx = this.ctx;
    const w = this.width;
    ctx.fillStyle = p.stroke;
    ctx.font = '700 10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, 18);
  }

  _drawLegend(el) {
    if (!el?.engineeringData) return;
    const ctx = this.ctx;
    const w = this.width, h = this.height;
    const p = this._palette();
    const eng = el.engineeringData;

    const pieces = [];
    if (eng.area) pieces.push(`A ${(eng.area * 100).toFixed(0)} mm²`);
    if (eng.Iy)   pieces.push(`Iy ${(eng.Iy * 10000).toFixed(0)} mm⁴`);
    if (eng.Iz)   pieces.push(`Iz ${(eng.Iz * 10000).toFixed(0)} mm⁴`);
    if (eng.sectionClass) pieces.push(`Clase ${eng.sectionClass}`);

    if (!pieces.length) return;
    ctx.fillStyle = p.legend;
    ctx.font = '500 8.5px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(pieces.join('  ·  '), w / 2, h - 8);
  }
}
