// Capa de comunicación con Supabase (solo llamadas RPC a las funciones del schema.sql).
// Si no hay variables de entorno, la página funciona en "modo demo" con datos de prueba
// guardados en el navegador, para poder verla sin configurar nada.

const URL = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
// Sirve con cualquiera de los dos nombres (Supabase ahora la llama "publishable key")
const KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const DEMO = !URL || !KEY;

// Las funciones devuelven {ok:false, error} cuando el código no sirve
function revisar(data) {
  if (data && !Array.isArray(data) && data.ok === false) throw new Error(data.error || 'Algo salió mal');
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
  entrar: (codigo) => rpc('entrar', { p_codigo: codigo }),
  datosPago: (codigo) => rpc('datos_pago', { p_codigo: codigo }),
  subirComprobante: (codigo, imagen) => rpc('subir_comprobante', { p_codigo: codigo, p_imagen: imagen }),
  guardarPerfil: (codigo, datos) => rpc('guardar_perfil', { p_codigo: codigo, p_datos: datos }),
  guardarDeseos: async (codigo, deseos) => (await rpc('guardar_deseos', { p_codigo: codigo, p_deseos: deseos })).deseos,
  participantes: async (codigo) => (await rpc('participantes', { p_codigo: codigo })).lista,
  miAmigo: (codigo) => rpc('mi_amigo', { p_codigo: codigo }),

  admin: {
    // el código secreto NO está en la página: se comprueba en el servidor
    login: (codigoSecreto) => rpc('admin_login', { p_clave: codigoSecreto }),
    logout: (token) => rpc('admin_logout', { p_clave: token }),
    estado: (token) => rpc('admin_estado', { p_clave: token }),
    comprobante: (token, codigo) => rpc('admin_comprobante', { p_clave: token, p_codigo: codigo }),
    revisarPago: (token, codigo, aprobar, nota = '') =>
      rpc('admin_revisar_pago', { p_clave: token, p_codigo: codigo, p_aprobar: aprobar, p_nota: nota }),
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

// Dónde y cuándo es el evento (fijo)
export const EVENTO = {
  fecha: 'Domingo 13 de diciembre',
  hora: 'desde las 14:00',
  lugar: 'Casa José',
  direccion: 'Calle 5 de Obrajes, Edificio Villa Regina, Dpto. 3.2B',
  mapa: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('Edificio Villa Regina, Calle 5, Obrajes, La Paz, Bolivia'),
};

export const LS_TOKEN_ADMIN = 'foraneada_admin_token';

// "ABCDEFGH" -> "ABCD-EFGH" (más fácil de leer y dictar)
export const formatoCodigo = (c) => (c && c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c || '');
