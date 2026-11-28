// Capa de comunicación con Supabase (solo llamadas RPC a las funciones del schema.sql).
// Si no hay variables de entorno, la página funciona en "modo demo" con datos de prueba
// guardados en el navegador, para poder verla sin configurar nada.

const URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const DEMO = !URL || !KEY;

// Las funciones devuelven {ok:false, error} cuando el código/PIN no sirve
function revisar(data) {
  if (data && !Array.isArray(data) && data.ok === false) {
    const e = new Error(data.error || 'Algo salió mal');
    e.pinRequerido = !!data.pin_requerido;
    throw e;
  }
  return data;
}

async function rpc(fn, args = {}) {
  if (DEMO) {
    const mock = await import('./mock.js');
    return revisar(await mock.rpc(fn, args));
  }
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${KEY}`; // anon key clásica (JWT)
  let res;
  try {
    res = await fetch(`${URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  } catch {
    throw new Error('No hay conexión. Revisa tu internet e intenta otra vez.');
  }
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message || 'Algo salió mal, intenta de nuevo.');
  return revisar(data);
}

export const api = {
  estado: () => rpc('estado'),
  entrar: (codigo, pin = '') => rpc('entrar', { p_codigo: codigo, p_pin: pin || '' }),
  crearPin: (codigo, pin) => rpc('crear_pin', { p_codigo: codigo, p_pin: pin }),
  datosPago: (codigo) => rpc('datos_pago', { p_codigo: codigo }),
  subirComprobante: (codigo, imagen) => rpc('subir_comprobante', { p_codigo: codigo, p_imagen: imagen }),
  guardarPerfil: (codigo, datos, pin = '') => rpc('guardar_perfil', { p_codigo: codigo, p_datos: datos, p_pin: pin || '' }),
  guardarDeseos: async (codigo, deseos, pin = '') =>
    (await rpc('guardar_deseos', { p_codigo: codigo, p_deseos: deseos, p_pin: pin || '' })).deseos,
  participantes: async (codigo, pin = '') => (await rpc('participantes', { p_codigo: codigo, p_pin: pin || '' })).lista,
  miAmigo: (codigo, pin = '') => rpc('mi_amigo', { p_codigo: codigo, p_pin: pin || '' }),

  admin: {
    login: (usuario, clave) => rpc('admin_login', { p_usuario: usuario, p_clave: clave }),
    logout: (token) => rpc('admin_logout', { p_clave: token }),
    estado: (token) => rpc('admin_estado', { p_clave: token }),
    comprobante: (token, codigo) => rpc('admin_comprobante', { p_clave: token, p_codigo: codigo }),
    revisarPago: (token, codigo, aprobar, nota = '') =>
      rpc('admin_revisar_pago', { p_clave: token, p_codigo: codigo, p_aprobar: aprobar, p_nota: nota }),
    reiniciarPin: (token, codigo) => rpc('admin_reiniciar_pin', { p_clave: token, p_codigo: codigo }),
    crearCodigos: (token, etiquetas) => rpc('admin_crear_codigos', { p_clave: token, p_etiquetas: etiquetas }),
    borrarCodigo: (token, codigo) => rpc('admin_borrar_codigo', { p_clave: token, p_codigo: codigo }),
    guardarAjustes: (token, datos) => rpc('admin_guardar_ajustes', { p_clave: token, p_datos: datos }),
    sortear: (token) => rpc('admin_sortear', { p_clave: token }),
    reiniciarSorteo: (token) => rpc('admin_reiniciar_sorteo', { p_clave: token }),
    cambiarClave: (token, nueva) => rpc('admin_cambiar_clave', { p_clave: token, p_nueva: nueva }),
  },
};

// Número del organizador para pedir códigos por WhatsApp (con código de país 591 = Bolivia)
export const WHATSAPP_ORGANIZADOR = '59167916716';

// "ABCDEFGH" -> "ABCD-EFGH" (más fácil de leer y dictar)
export const formatoCodigo = (c) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c || '');
