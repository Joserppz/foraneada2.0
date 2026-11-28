// Capa de comunicación con Supabase (solo llamadas RPC a las funciones del schema.sql).
// Si no hay variables de entorno, la página funciona en "modo demo" con datos de prueba
// guardados en el navegador, para poder verla sin configurar nada.

const URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const DEMO = !URL || !KEY;

async function rpc(fn, args = {}) {
  if (DEMO) {
    const mock = await import('./mock.js');
    return mock.rpc(fn, args);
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
  return data;
}

export const api = {
  estado: () => rpc('estado'),
  entrar: (codigo) => rpc('entrar', { p_codigo: codigo }),
  datosPago: (codigo) => rpc('datos_pago', { p_codigo: codigo }),
  subirComprobante: (codigo, imagen) => rpc('subir_comprobante', { p_codigo: codigo, p_imagen: imagen }),
  guardarPerfil: (codigo, datos) => rpc('guardar_perfil', { p_codigo: codigo, p_datos: datos }),
  guardarDeseos: (codigo, deseos) => rpc('guardar_deseos', { p_codigo: codigo, p_deseos: deseos }),
  participantes: (codigo) => rpc('participantes', { p_codigo: codigo }),
  miAmigo: (codigo) => rpc('mi_amigo', { p_codigo: codigo }),

  admin: {
    estado: (clave) => rpc('admin_estado', { p_clave: clave }),
    comprobante: (clave, codigo) => rpc('admin_comprobante', { p_clave: clave, p_codigo: codigo }),
    revisarPago: (clave, codigo, aprobar, nota = '') =>
      rpc('admin_revisar_pago', { p_clave: clave, p_codigo: codigo, p_aprobar: aprobar, p_nota: nota }),
    crearCodigos: (clave, etiquetas) => rpc('admin_crear_codigos', { p_clave: clave, p_etiquetas: etiquetas }),
    borrarCodigo: (clave, codigo) => rpc('admin_borrar_codigo', { p_clave: clave, p_codigo: codigo }),
    guardarAjustes: (clave, datos) => rpc('admin_guardar_ajustes', { p_clave: clave, p_datos: datos }),
    sortear: (clave) => rpc('admin_sortear', { p_clave: clave }),
    reiniciarSorteo: (clave) => rpc('admin_reiniciar_sorteo', { p_clave: clave }),
    cambiarClave: (clave, nueva) => rpc('admin_cambiar_clave', { p_clave: clave, p_nueva: nueva }),
  },
};
