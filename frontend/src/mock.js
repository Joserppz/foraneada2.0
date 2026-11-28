// MODO DEMO: imita las funciones de Supabase usando localStorage.
// Solo se usa cuando no configuraste VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
// Clave de admin en demo: "admin". Código libre para probar: DEMO01

const KEY = 'foraneada_demo_v2';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ahoraIso = () => new Date().toISOString();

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
    id: 'demo-' + i, codigo: 'DEMOP' + i, nombre, apodo, foto: '', me_gusta, no_regalar, talla,
    deseos: deseos.map((texto) => ({ texto, link: '' })),
  }));
  const codigo = (c, etiqueta, extra) => ({
    codigo: c, etiqueta, creado_en: ahoraIso(), usado_en: null,
    pago_estado: 'sin', pago_nota: '', comprobante: '', comprobante_en: null, ...extra,
  });
  return {
    ajustes: {
      nombre_evento: 'La Foraneada 2.0', revelar_en: proximoLunesBolivia(), registro_abierto: true,
      monto_regalo: 'Bs 50', fecha_evento: '', monto_entrada: 'Bs 30',
      pago_instrucciones: 'Paga con el QR y sube la captura del comprobante.', qr_pago: '/img/qr-ejemplo.svg',
    },
    codigos: [
      ...p.map((x) => codigo(x.codigo, x.nombre, { usado_en: ahoraIso(), pago_estado: 'aprobado' })),
      codigo('DEMO01', 'Para probar'),
    ],
    participantes: p,
    sorteo: [],
    clave: 'admin',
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

function buscarCodigo(s, c) {
  const x = s.codigos.find((k) => k.codigo === norm(c));
  if (!x) throw new Error('Código inválido');
  return x;
}

function sortear(s) {
  if (s.sorteo.length) return s.sorteo.length;
  const ids = s.participantes.map((p) => p.id);
  if (ids.length < 3) throw new Error(`Se necesitan al menos 3 participantes para sortear (hay ${ids.length})`);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  s.sorteo = ids.map((id, i) => ({ da: id, recibe: ids[(i + 1) % ids.length] }));
  s.ajustes.registro_abierto = false;
  return ids.length;
}

function admin(s, clave) {
  if (clave !== s.clave) throw new Error('Clave de admin incorrecta');
}

const fns = {
  estado(s) {
    const a = s.ajustes;
    return {
      nombre_evento: a.nombre_evento, revelar_en: a.revelar_en, registro_abierto: a.registro_abierto,
      monto_regalo: a.monto_regalo, monto_entrada: a.monto_entrada, fecha_evento: a.fecha_evento,
      ahora: ahoraIso(), total_participantes: s.participantes.length, sorteo_hecho: s.sorteo.length > 0,
    };
  },
  entrar(s, { p_codigo }) {
    const c = s.codigos.find((x) => x.codigo === norm(p_codigo));
    if (!c) return { ok: false, error: 'Ese código no existe. Revísalo bien 👀' };
    return { ok: true, codigo: c.codigo, pago: pago(c), perfil: perfil(s.participantes.find((p) => p.codigo === c.codigo)) };
  },
  datos_pago(s, { p_codigo }) {
    const c = buscarCodigo(s, p_codigo);
    return {
      ...pago(c), monto: s.ajustes.monto_entrada, instrucciones: s.ajustes.pago_instrucciones,
      qr: s.ajustes.qr_pago, comprobante: c.comprobante,
    };
  },
  subir_comprobante(s, { p_codigo, p_imagen }) {
    const c = buscarCodigo(s, p_codigo);
    if (c.pago_estado === 'aprobado') throw new Error('Tu pago ya fue aprobado 🎉');
    if (!/^data:image\//.test(p_imagen || '')) throw new Error('El comprobante debe ser una imagen (foto o captura) y no muy pesada');
    Object.assign(c, { comprobante: p_imagen, comprobante_en: ahoraIso(), pago_estado: 'pendiente', pago_nota: '' });
    return pago(c);
  },
  guardar_perfil(s, { p_codigo, p_datos }) {
    const c = buscarCodigo(s, p_codigo);
    const d = Object.fromEntries(['nombre', 'apodo', 'foto', 'me_gusta', 'no_regalar', 'talla'].map((k) => [k, String(p_datos[k] || '').trim()]));
    if (d.nombre.length < 2 || d.nombre.length > 50) throw new Error('El nombre debe tener entre 2 y 50 letras');
    let p = s.participantes.find((x) => x.codigo === c.codigo);
    if (!p) {
      if (c.pago_estado !== 'aprobado') throw new Error('Primero el organizador tiene que aprobar tu pago');
      if (!s.ajustes.registro_abierto || s.sorteo.length) throw new Error('El registro ya está cerrado 😢 Habla con el organizador');
      p = { id: 'p-' + Date.now(), codigo: c.codigo, ...d, deseos: limpiarDeseos(p_datos.deseos) };
      s.participantes.push(p);
      c.usado_en = ahoraIso();
    } else {
      Object.assign(p, d);
      if ('deseos' in p_datos) p.deseos = limpiarDeseos(p_datos.deseos);
    }
    return perfil(p);
  },
  guardar_deseos(s, { p_codigo, p_deseos }) {
    const p = s.participantes.find((x) => x.codigo === norm(p_codigo));
    if (!p) throw new Error('Primero crea tu perfil');
    p.deseos = limpiarDeseos(p_deseos);
    return p.deseos;
  },
  participantes(s, { p_codigo }) {
    const c = buscarCodigo(s, p_codigo);
    if (c.pago_estado !== 'aprobado') throw new Error('Código inválido o pago sin aprobar');
    return s.participantes.map(perfil);
  },
  mi_amigo(s, { p_codigo }) {
    const yo = s.participantes.find((x) => x.codigo === norm(p_codigo));
    if (!yo) throw new Error('Primero crea tu perfil');
    if (Date.now() < Date.parse(s.ajustes.revelar_en)) return { listo: false, revelar_en: s.ajustes.revelar_en, ahora: ahoraIso() };
    sortear(s);
    const par = s.sorteo.find((x) => x.da === yo.id);
    if (!par) return { listo: true, amigo: null, mensaje: 'Te registraste después del sorteo. Habla con el organizador.' };
    return { listo: true, amigo: perfil(s.participantes.find((p) => p.id === par.recibe)) };
  },
  admin_estado(s, { p_clave }) {
    admin(s, p_clave);
    return {
      ajustes: s.ajustes, ahora: ahoraIso(), sorteo_hecho: s.sorteo.length > 0,
      codigos: s.codigos.map((c) => {
        const p = s.participantes.find((x) => x.codigo === c.codigo);
        const { comprobante, ...resto } = c;
        return { ...resto, tiene_comprobante: !!comprobante, nombre: p?.nombre ?? null, foto: !!p?.foto };
      }),
    };
  },
  admin_comprobante(s, { p_clave, p_codigo }) {
    admin(s, p_clave);
    return buscarCodigo(s, p_codigo).comprobante;
  },
  admin_revisar_pago(s, { p_clave, p_codigo, p_aprobar, p_nota }) {
    admin(s, p_clave);
    const c = buscarCodigo(s, p_codigo);
    if (!p_aprobar && s.participantes.some((p) => p.codigo === c.codigo)) {
      throw new Error('Esta persona ya creó su perfil. Si no pagó, borra su código.');
    }
    c.pago_estado = p_aprobar ? 'aprobado' : 'rechazado';
    c.pago_nota = p_aprobar ? '' : String(p_nota || '').slice(0, 200);
    return null;
  },
  admin_crear_codigos(s, { p_clave, p_etiquetas }) {
    admin(s, p_clave);
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return p_etiquetas.map((etiqueta) => {
      let codigo;
      do codigo = Array.from({ length: 6 }, () => abc[Math.floor(Math.random() * 32)]).join('');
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
    for (const k of ['nombre_evento', 'revelar_en', 'registro_abierto', 'monto_regalo', 'fecha_evento', 'monto_entrada', 'pago_instrucciones', 'qr_pago']) {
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
    if (Date.now() >= Date.parse(s.ajustes.revelar_en)) throw new Error('Ya se reveló el sorteo; no se puede reiniciar.');
    s.sorteo = [];
    s.ajustes.registro_abierto = true;
    return null;
  },
  admin_cambiar_clave(s, { p_clave, p_nueva }) {
    admin(s, p_clave);
    if (String(p_nueva || '').length < 6) throw new Error('La nueva clave debe tener al menos 6 caracteres');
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
