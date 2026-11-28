export const ZONA = 'America/La_Paz';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fechaBonita(iso) {
  const d = new Date(iso);
  const txt = new Intl.DateTimeFormat('es-BO', {
    timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
  return txt.replace(/^./, (c) => c.toUpperCase());
}

// "2026-11-30T00:00" (hora Bolivia) <-> ISO
export function isoAInputBolivia(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}
export function inputBoliviaAIso(v) {
  return new Date(`${v}:00-04:00`).toISOString(); // Bolivia no tiene horario de verano
}

let toastTimer;
export function toast(msg, tipo = '') {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = msg;
  el.className = `toast visible ${tipo}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 3200);
}

// Reduce la imagen (por defecto a máx. 420px) para que cargue rápido y no pese en la base de datos
export function comprimirFoto(file, max = 420, calidad = 0.82, tipo = 'image/jpeg') {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('Eso no es una imagen'));
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s);
      c.height = Math.round(img.height * s);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; // fondo blanco para PNG con transparencia
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL(tipo, calidad));
    };
    img.onerror = () => reject(new Error('No se pudo leer la imagen'));
    img.src = url;
  });
}

export function iniciales(nombre) {
  return String(nombre || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

export function avatar(p, clase = '') {
  return p.foto
    ? `<img class="avatar ${clase}" src="${esc(p.foto)}" alt="Foto de ${esc(p.nombre)}" loading="lazy">`
    : `<span class="avatar avatar-vacio ${clase}" aria-hidden="true">${esc(iniciales(p.nombre))}</span>`;
}

// Nieve de fondo (ligera, se pausa si la pestaña no está visible)
export function nieve(canvas) {
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let w, h, copos;
  const crear = () => {
    w = canvas.width = innerWidth * devicePixelRatio;
    h = canvas.height = innerHeight * devicePixelRatio;
    const n = Math.min(140, Math.round(innerWidth / 9));
    copos = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, z: Math.random() ** 1.5, f: Math.random() * 6.28,
    }));
  };
  crear();
  addEventListener('resize', crear);
  let t = 0;
  const frame = () => {
    t += 0.016;
    ctx.clearRect(0, 0, w, h);
    for (const c of copos) {
      const r = (0.8 + c.z * 2.6) * devicePixelRatio;
      c.y += (0.35 + c.z * 1.3) * devicePixelRatio;
      c.x += Math.sin(t + c.f) * 0.35 * devicePixelRatio;
      if (c.y > h + 10) { c.y = -10; c.x = Math.random() * w; }
      ctx.globalAlpha = 0.35 + c.z * 0.6;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, 6.283);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    if (!reduce) requestAnimationFrame(frame);
  };
  frame();
}

export function confeti(cont) {
  const colores = ['#e63946', '#3ddc84', '#ffe066', '#ffffff', '#2a9d4b'];
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.className = 'confeti';
    p.style.setProperty('--x', `${(Math.random() - 0.5) * 520}px`);
    p.style.setProperty('--y', `${-160 - Math.random() * 320}px`);
    p.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    p.style.setProperty('--d', `${0.9 + Math.random() * 0.8}s`);
    p.style.background = colores[i % colores.length];
    cont.append(p);
    setTimeout(() => p.remove(), 2000);
  }
}
