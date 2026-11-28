// MODO DEMO: imita las funciones de Supabase usando localStorage.
// Solo se usa cuando no configuraste VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
// Admin de la demo: usuario "demo", contraseña "demo". Código libre para probar: DEMO-0001
// (Tu cuenta real de admin NO va aquí: se crea en Supabase, ver README.)

const KEY = 'foraneada_demo_v3';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ahoraIso = () => new Date().toISOString();
const err = (error, extra = {}) => ({ ok: false, error, ...extra });

function proximoLunesBolivia() {
  // lunes 00:00 en Bolivia (UTC-4) = 04:00 UTC
  const d = new Date();
  const faltan = ((8 - d.getUTCDay()) % 7) || 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + faltan, 4)).toISOString();
}

function semilla() {
  const gente = [
    ['Valeria', 'Vale', 'Chocolates, plantitas y cosas de Stitch', 'Nada de perfumes', 'S', ['Peluche de Stitch', 'Una suculenta en maceta', 'Chocolates rellenos']],
    ['Diego', 'El Dieguito', 'Fútbol, audífonos, snacks picantes', 'Ropa', 'M', ['Audífonos inalámbricos', 'Camiseta de Bolívar']],
    ['Camila', 'Cami', 'Libros de fantasía y tazas bonitas', 'Maquillaje', 'S', ['Una taza bonita', 'Separadores de libros']],
    ['Mateo', '', 'Juegos de mesa, café', 'Peluches', 'L', ['Café de Yungas', 'Un juego de cartas']],
    ['Lucía', 'Lu', 'Stickers, cuadernos, todo lo kawaii', '', 'M', ['Stickers kawaii', 'Cuaderno de tapa dura', 'Marcadores pastel']],
  ];
  const p = gente.map(([nombre, apodo, me_gusta, no_regalar, talla, deseos], i) => ({
    id: 'demo-' + i, codigo: 'DEMOPER' + i, nombre, apodo, foto: '', me_gusta, no_regalar, talla, pin: '1234',
    deseos: deseos.map((texto) => ({ texto, link: '' })),
  }));
  const codigo = (c, etiqueta, extra) => ({
    codigo: c, etiqueta, creado_en: ahoraIso(), usado_en: null,
    pago_estado: 'sin', pago_nota: '', comprobante: '', comprobante_en: null, ...extra,
  });
  return {
    ajustes: {
      nombre_evento: 'La Foraneada 2.0', revelar_en: proximoLunesBolivia(), registro_abierto: true,
      fecha_evento: '', monto_entrada: 'Bs 30', pago_instrucciones: '', qr_pago: '', ronda: 0,
      admin_usuario: 'demo',
    },
    codigos: [
      ...p.map((x) => codigo(x.codigo, x.nombre, { usado_en: ahoraIso(), pago_estado: 'aprobado' })),
      codigo('DEMO0001', 'Para probar'),
    ],
    participantes: p,
    sorteo: [],
    clave: 'demo',
    tokens: [],
  };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s) return s;
  } catch { /* nada */ }
  const s = semilla();
  save(s);
  return s;
}
function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* nada */ }
}

const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const perfil = (p) => p && {
  id: p.id, nombre: p.nombre, apodo: p.apodo, foto: p.foto, me_gusta: p.me_gusta,
  no_regalar: p.no_regalar, talla: p.talla, deseos: p.deseos || [],
};
const pago = (c) => ({ estado: c.pago_estado, nota: c.pago_nota, tiene_comprobante: !!c.comprobante });

function limpiarDeseos(d) {
  if (!Array.isArray(d)) return [];
  if (d.length > 15) throw new Error('Máximo 15 deseos en la lista');
  return d.map((x) => ({ texto: String(x.texto || '').trim(), link: String(x.link || '').trim() }))
    .filter((x) => x.texto)
    .map((x) => ({ texto: x.texto.slice(0, 120), link: /^https?:\/\//i.test(x.link) ? x.link : '' }));
}

// Igual que privado.verificar: devuelve null si todo bien, o la respuesta de error
function verificar(s, codigo, pin) {
  const c = s.codigos.find((k) => k.codigo === norm(codigo));
  if (!c) return err('Ese código no existe. Revísalo bien 👀');
  const p = s.participantes.find((x) => x.codigo === c.codigo);
  if (p && p.pin) {
    if (!pin) return err('Ya se creó un perfil con este código. Si es tuyo, ingresa tu PIN.', { pin_requerido: true });
    if (pin !== p.pin) return err('PIN incorrecto');
  }
  return null;
}

function sortear(s) {
  if (s.sorteo.length) return s.sorteo.length;
  const ids = s.participantes.map((p) => p.id);
  if (ids.length < 3) throw new Error(`Se necesitan al menos 3 participantes para sortear (hay ${ids.length})`);
  let mezcla;
  do {
    mezcla = [...ids];
    for (let i = mezcla.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [mezcla[i], mezcla[j]] = [mezcla[j], mezcla[i]];
    }
  } while (mezcla.some((id, i) => id === ids[i]));
  s.sorteo = ids.map((id, i) => ({ da: id, recibe: mezcla[i] }));
  s.ajustes.registro_abierto = false;
  s.ajustes.ronda += 1;
  return ids.length;
}

function admin(s, token) {
  if (!s.tokens.includes(token)) throw new Error('Tu sesión de admin expiró. Vuelve a entrar.');
}

const fns = {
  estado(s) {
    const a = s.ajustes;
    return {
      nombre_evento: a.nombre_evento, revelar_en: a.revelar_en, registro_abierto: a.registro_abierto,
      monto_entrada: a.monto_entrada, fecha_evento: a.fecha_evento,
      ahora: ahoraIso(), total_participantes: s.participantes.length, sorteo_hecho: s.sorteo.length > 0,
    };
  },
  entrar(s, { p_codigo, p_pin }) {
    const e = verificar(s, p_codigo, p_pin);
    if (e) return e;
    const c = s.codigos.find((x) => x.codigo === norm(p_codigo));
    const p = s.participantes.find((x) => x.codigo === c.codigo);
    return { ok: true, codigo: c.codigo, pago: pago(c), necesita_pin: !!p && !p.pin, perfil: perfil(p) };
  },
  crear_pin(s, { p_codigo, p_pin }) {
    const e = verificar(s, p_codigo, '');
    if (e) return e;
    const p = s.participantes.find((x) => x.codigo === norm(p_codigo));
    if (!p || p.pin) return err('Este código no necesita un PIN nuevo');
    if (!/^\d{4,6}$/.test(p_pin || '')) return err('El PIN debe ser de 4 a 6 números');
    p.pin = p_pin;
    return { ok: true };
  },
  datos_pago(s, { p_codigo }) {
    const e = verificar(s, p_codigo, '');
    if (e) return e;
    const c = s.codigos.find((x) => x.codigo === norm(p_codigo));
    return {
      ok: true, ...pago(c), monto: s.ajustes.monto_entrada, instrucciones: s.ajustes.pago_instrucciones,
      qr: s.ajustes.qr_pago, comprobante: c.comprobante,
    };
  },
  subir_comprobante(s, { p_codigo, p_imagen }) {
    const e = verificar(s, p_codigo, '');
    if (e) return e;
    const c = s.codigos.find((x) => x.codigo === norm(p_codigo));
    if (c.pago_estado === 'aprobado') return err('Tu pago ya fue aprobado 🎉');
    if (!/^data:image\//.test(p_imagen || '')) return err('El comprobante debe ser una imagen (foto o captura) y no muy pesada');
    Object.assign(c, { comprobante: p_imagen, comprobante_en: ahoraIso(), pago_estado: 'pendiente', pago_nota: '' });
    return { ok: true, ...pago(c) };
  },
  guardar_perfil(s, { p_codigo, p_datos, p_pin }) {
    const e = verificar(s, p_codigo, p_pin);
    if (e) return e;
    const c = s.codigos.find((x) => x.codigo === norm(p_codigo));
    const d = Object.fromEntries(['nombre', 'apodo', 'foto', 'me_gusta', 'no_regalar', 'talla'].map((k) => [k, String(p_datos[k] || '').trim()]));
    if (d.nombre.length < 2 || d.nombre.length > 50) return err('El nombre debe tener entre 2 y 50 letras');
    let deseos;
    try { deseos = limpiarDeseos(p_datos.deseos); } catch (x) { return err(x.message); }
    let p = s.participantes.find((x) => x.codigo === c.codigo);
    if (!p) {
      if (c.pago_estado !== 'aprobado') return err('Primero el organizador tiene que aprobar tu pago');
      if (!s.ajustes.registro_abierto || s.sorteo.length) return err('El registro ya está cerrado 😢 Habla con el organizador');
      if (!/^\d{4,6}$/.test(p_datos.pin || '')) return err('Elige un PIN de 4 a 6 números');
      p = { id: 'p-' + Date.now(), codigo: c.codigo, ...d, deseos, pin: p_datos.pin };
      s.participantes.push(p);
      c.usado_en = ahoraIso();
    } else {
      Object.assign(p, d);
      if ('deseos' in p_datos) p.deseos = deseos;
    }
    return { ok: true, ...perfil(p) };
  },
  guardar_deseos(s, { p_codigo, p_deseos, p_pin }) {
    const e = verificar(s, p_codigo, p_pin);
    if (e) return e;
    const p = s.participantes.find((x) => x.codigo === norm(p_codigo));
    if (!p) return err('Primero crea tu perfil');
    try { p.deseos = limpiarDeseos(p_deseos); } catch (x) { return err(x.message); }
    return { ok: true, deseos: p.deseos };
  },
  participantes(s, { p_codigo, p_pin }) {
    const e = verificar(s, p_codigo, p_pin);
    if (e) return e;
    if (s.codigos.find((x) => x.codigo === norm(p_codigo)).pago_estado !== 'aprobado') return err('Tu pago todavía no está aprobado');
    return { ok: true, lista: s.participantes.map((p) => ({ id: p.id, nombre: p.nombre, foto: p.foto })) };
  },
  mi_amigo(s, { p_codigo, p_pin }) {
    const e = verificar(s, p_codigo, p_pin);
    if (e) return e;
    const yo = s.participantes.find((x) => x.codigo === norm(p_codigo));
    if (!yo) return err('Primero crea tu perfil');
    if (Date.now() < Date.parse(s.ajustes.revelar_en)) return { ok: true, listo: false, revelar_en: s.ajustes.revelar_en, ahora: ahoraIso() };
    try { sortear(s); } catch (x) { return { ok: true, listo: true, amigo: null, mensaje: x.message }; }
    const par = s.sorteo.find((x) => x.da === yo.id);
    if (!par) return { ok: true, listo: true, amigo: null, ronda: s.ajustes.ronda, mensaje: 'Te registraste después del sorteo. Habla con el organizador.' };
    return { ok: true, listo: true, ronda: s.ajustes.ronda, amigo: perfil(s.participantes.find((p) => p.id === par.recibe)) };
  },
  admin_login(s, { p_usuario, p_clave }) {
    if (String(p_usuario || '').trim().toLowerCase() !== s.ajustes.admin_usuario || p_clave !== s.clave) {
      return err('Usuario o contraseña incorrectos');
    }
    const token = Math.random().toString(36).slice(2) + Date.now().toString(36);
    s.tokens.push(token);
    return { ok: true, token, usuario: s.ajustes.admin_usuario };
  },
  admin_logout(s, { p_clave }) {
    s.tokens = s.tokens.filter((t) => t !== p_clave);
    return null;
  },
  admin_estado(s, { p_clave }) {
    admin(s, p_clave);
    return {
      ajustes: s.ajustes, ahora: ahoraIso(), sorteo_hecho: s.sorteo.length > 0,
      codigos: s.codigos.map((c) => {
        const p = s.participantes.find((x) => x.codigo === c.codigo);
        const { comprobante, ...resto } = c;
        return { ...resto, tiene_comprobante: !!comprobante, nombre: p?.nombre ?? null, foto: !!p?.foto, tiene_pin: !!p?.pin };
      }),
    };
  },
  admin_comprobante(s, { p_clave, p_codigo }) {
    admin(s, p_clave);
    return s.codigos.find((k) => k.codigo === norm(p_codigo))?.comprobante || '';
  },
  admin_revisar_pago(s, { p_clave, p_codigo, p_aprobar, p_nota }) {
    admin(s, p_clave);
    const c = s.codigos.find((k) => k.codigo === norm(p_codigo));
    if (!c) throw new Error('Ese código no existe');
    if (!p_aprobar && s.participantes.some((p) => p.codigo === c.codigo)) {
      throw new Error('Esta persona ya creó su perfil. Si no pagó, borra su código.');
    }
    c.pago_estado = p_aprobar ? 'aprobado' : 'rechazado';
    c.pago_nota = p_aprobar ? '' : String(p_nota || '').slice(0, 200);
    return null;
  },
  admin_reiniciar_pin(s, { p_clave, p_codigo }) {
    admin(s, p_clave);
    const p = s.participantes.find((x) => x.codigo === norm(p_codigo));
    if (p) p.pin = '';
    return null;
  },
  admin_crear_codigos(s, { p_clave, p_etiquetas }) {
    admin(s, p_clave);
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return p_etiquetas.map((etiqueta) => {
      let codigo;
      do codigo = Array.from({ length: 8 }, () => abc[Math.floor(Math.random() * 32)]).join('');
      while (s.codigos.some((x) => x.codigo === codigo));
      s.codigos.push({
        codigo, etiqueta: etiqueta.trim(), creado_en: ahoraIso(), usado_en: null,
        pago_estado: 'sin', pago_nota: '', comprobante: '', comprobante_en: null,
      });
      return { codigo, etiqueta };
    });
  },
  admin_borrar_codigo(s, { p_clave, p_codigo }) {
    admin(s, p_clave);
    if (s.sorteo.length) throw new Error('Ya se hizo el sorteo. Reinícialo antes de borrar a alguien.');
    s.codigos = s.codigos.filter((c) => c.codigo !== norm(p_codigo));
    s.participantes = s.participantes.filter((p) => p.codigo !== norm(p_codigo));
    return null;
  },
  admin_guardar_ajustes(s, { p_clave, p_datos }) {
    admin(s, p_clave);
    for (const k of ['nombre_evento', 'revelar_en', 'registro_abierto', 'fecha_evento', 'monto_entrada', 'pago_instrucciones', 'qr_pago']) {
      if (p_datos[k] !== undefined && p_datos[k] !== null) s.ajustes[k] = p_datos[k];
    }
    return null;
  },
  admin_sortear(s, { p_clave }) {
    admin(s, p_clave);
    return sortear(s);
  },
  admin_reiniciar_sorteo(s, { p_clave }) {
    admin(s, p_clave);
    s.sorteo = [];
    s.ajustes.registro_abierto = true;
    return null;
  },
  admin_cambiar_clave(s, { p_clave, p_nueva }) {
    admin(s, p_clave);
    if (String(p_nueva || '').length < 6) throw new Error('La nueva contraseña debe tener al menos 6 caracteres');
    s.clave = p_nueva;
    return null;
  },
};

export async function rpc(fn, args) {
  await wait(250);
  const s = load();
  const out = fns[fn](s, args || {});
  save(s);
  return JSON.parse(JSON.stringify(out ?? null));
}
