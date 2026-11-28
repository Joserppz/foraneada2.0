// Genera los accesorios de Papá Noel (gorro, bigote) como PNG transparentes.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const html = `<!doctype html><html><body style="margin:0;background:transparent">
<canvas id="hat" width="900" height="760"></canvas>
<canvas id="mus" width="600" height="260"></canvas>
<canvas id="fur" width="720" height="720"></canvas>
<script>
// RNG determinista
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;

function fluffBlob(ctx, x, y, r, base = 255) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, 'rgb(' + base + ',' + base + ',' + base + ')');
  g.addColorStop(0.65, 'rgb(' + (base - 14) + ',' + (base - 12) + ',' + (base - 8) + ')');
  g.addColorStop(1, 'rgba(' + (base - 60) + ',' + (base - 55) + ',' + (base - 45) + ',0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

function hairs(ctx, x, y, n, len, alpha) {
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, l = len * (0.4 + rnd());
    const sx = x + (rnd() - 0.5) * len, sy = y + (rnd() - 0.5) * len;
    const v = 200 + Math.floor(rnd() * 55);
    ctx.strokeStyle = 'rgba(' + v + ',' + v + ',' + (v + 3 > 255 ? 255 : v + 3) + ',' + alpha + ')';
    ctx.lineWidth = 0.8 + rnd() * 1.4;
    ctx.beginPath(); ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(sx + Math.cos(a) * l * 0.6 + (rnd() - 0.5) * l, sy + Math.sin(a) * l * 0.6, sx + Math.cos(a) * l, sy + Math.sin(a) * l);
    ctx.stroke();
  }
}
// rellena una región (path) con pelaje: base suave + miles de pelos cortos
function furFill(ctx, path, bbox, density) {
  ctx.save();
  ctx.filter = 'blur(3px)';
  const g = ctx.createLinearGradient(0, bbox[1], 0, bbox[3]);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#eceef2'); g.addColorStop(1, '#c9ccd4');
  ctx.fillStyle = g; ctx.fill(path);
  ctx.filter = 'none';
  ctx.restore();
  const [x0, y0, x1, y1] = bbox;
  const n = Math.floor((x1 - x0) * (y1 - y0) * density);
  for (let i = 0; i < n; i++) {
    const x = x0 + rnd() * (x1 - x0), y = y0 + rnd() * (y1 - y0);
    if (!ctx.isPointInPath(path, x, y)) continue;
    const shade = (y - y0) / (y1 - y0);
    // sombritas de mechones
    if (rnd() < 0.25) {
      ctx.fillStyle = 'rgba(150,155,170,' + (0.08 + shade * 0.12) + ')';
      ctx.beginPath(); ctx.arc(x, y, 3 + rnd() * 6, 0, Math.PI * 2); ctx.fill();
    }
    hairs(ctx, x, y, 2, 10 + rnd() * 8, 0.55 + (1 - shade) * 0.4);
  }
}
function blobPath(cx, cy, rx, ry, wob, k) {
  const p = new Path2D();
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * Math.PI * 2;
    const r = 1 + Math.sin(a * k + 1.3) * wob + Math.sin(a * (k + 3) + 0.4) * wob * 0.6;
    const x = cx + Math.cos(a) * rx * r, y = cy + Math.sin(a) * ry * r;
    i ? p.lineTo(x, y) : p.moveTo(x, y);
  }
  p.closePath(); return p;
}
function furBand(ctx, x0, x1, yc, h) {
  const p = new Path2D();
  const steps = 40;
  for (let i = 0; i <= steps; i++) { const t = i / steps; const x = x0 + (x1 - x0) * t; const y = yc - h / 2 + Math.pow((t - .5) * 2, 2) * 14 + Math.sin(t * 37) * 7; i ? p.lineTo(x, y) : p.moveTo(x, y); }
  for (let i = steps; i >= 0; i--) { const t = i / steps; const x = x0 + (x1 - x0) * t; const y = yc + h / 2 + Math.pow((t - .5) * 2, 2) * 22 + Math.sin(t * 29 + 2) * 8; p.lineTo(x, y); }
  p.closePath();
  furFill(ctx, p, [x0 - 10, yc - h, x1 + 10, yc + h], 0.05);
}

// ---------- GORRO ----------
{
  const c = document.getElementById('hat'), ctx = c.getContext('2d');
  // Cono rojo: base entre x=110..790 en y=560, punta cae a la derecha
  ctx.save();
  const body = new Path2D();
  body.moveTo(95, 585);
  body.bezierCurveTo(110, 330, 260, 120, 500, 95);
  body.bezierCurveTo(650, 80, 760, 150, 805, 300);
  body.bezierCurveTo(818, 345, 815, 385, 800, 410);
  body.bezierCurveTo(770, 330, 720, 270, 650, 250);
  body.bezierCurveTo(735, 330, 790, 450, 805, 585);
  body.closePath();
  const g = ctx.createLinearGradient(100, 120, 760, 600);
  g.addColorStop(0, '#e8323a');
  g.addColorStop(0.45, '#c4141e');
  g.addColorStop(1, '#7d0a12');
  ctx.fillStyle = g; ctx.fill(body);
  ctx.clip(body);
  // brillo terciopelo
  const sh = ctx.createRadialGradient(330, 260, 20, 330, 260, 320);
  sh.addColorStop(0, 'rgba(255,140,140,0.35)'); sh.addColorStop(1, 'rgba(255,140,140,0)');
  ctx.fillStyle = sh; ctx.fillRect(0, 0, 900, 760);
  // pliegues
  ctx.strokeStyle = 'rgba(70,0,8,0.35)'; ctx.lineWidth = 10; ctx.filter = 'blur(6px)';
  ctx.beginPath(); ctx.moveTo(300, 560); ctx.bezierCurveTo(330, 420, 420, 260, 560, 190); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(600, 570); ctx.bezierCurveTo(610, 450, 640, 330, 700, 280); ctx.stroke();
  ctx.filter = 'none';
  // textura de terciopelo
  for (let i = 0; i < 9000; i++) {
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(rnd() * 900, rnd() * 760, 1.5, 1.5);
  }
  ctx.restore();
  // sombra que el pompón proyecta
  ctx.fillStyle = 'rgba(60,0,0,0.25)'; ctx.filter = 'blur(10px)';
  ctx.beginPath(); ctx.ellipse(780, 450, 50, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.filter = 'none';
  // Pompón
  { const pp = blobPath(800, 425, 66, 62, 0.06, 7); furFill(ctx, pp, [720, 350, 880, 500], 0.09); }
  // Borde de piel (ligera curva hacia abajo en los extremos)
  furBand(ctx, 70, 830, 598, 120);
}

// ---------- BIGOTE ----------
{
  const c = document.getElementById('mus'), ctx = c.getContext('2d');
  const p = new Path2D();
  // contorno: centro (300,70), alas hacia afuera que suben en las puntas
  p.moveTo(300, 62);
  p.bezierCurveTo(360, 30, 430, 60, 480, 80);
  p.bezierCurveTo(530, 100, 560, 70, 580, 30);
  p.bezierCurveTo(590, 110, 530, 180, 440, 175);
  p.bezierCurveTo(380, 172, 330, 150, 300, 135);
  p.bezierCurveTo(270, 150, 220, 172, 160, 175);
  p.bezierCurveTo(70, 180, 10, 110, 20, 30);
  p.bezierCurveTo(40, 70, 70, 100, 120, 80);
  p.bezierCurveTo(170, 60, 240, 30, 300, 62);
  p.closePath();
  furFill(ctx, p, [10, 20, 590, 185], 0.09);
}
{
  const c = document.getElementById('fur'), ctx = c.getContext('2d');
  const p = new Path2D(); p.rect(-20, -20, 760, 760);
  ctx.fillStyle = '#e9ebf0'; ctx.fillRect(0, 0, 720, 720);
  const n = 720 * 720 * 0.07;
  for (let i = 0; i < n; i++) {
    const x = rnd() * 720, y = rnd() * 720;
    if (rnd() < 0.3) { ctx.fillStyle = 'rgba(140,145,160,0.14)'; ctx.beginPath(); ctx.arc(x, y, 3 + rnd() * 7, 0, 7); ctx.fill(); }
    hairs(ctx, x, y, 2, 12 + rnd() * 10, 0.8);
  }
}
</script></body></html>`;

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(html);
  for (const id of ['hat', 'mus', 'fur']) {
    const data = await page.evaluate((id) => document.getElementById(id).toDataURL('image/png'), id);
    fs.writeFileSync(path.join(__dirname, '..', 'assets', id + '.png'), Buffer.from(data.split(',')[1], 'base64'));
  }
  await browser.close();
  console.log('ok');
})();
