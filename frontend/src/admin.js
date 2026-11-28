import { api, DEMO, formatoCodigo } from './api.js';
import { $, $$, esc, fechaBonita, toast, isoAInputBolivia, inputBoliviaAIso, comprimirFoto } from './util.js';

const LS_TOKEN = 'foraneada_admin_token';
// "clave" es el token de la sesión (no la contraseña): dura 14 días o hasta cerrar sesión
let clave = (() => { try { return localStorage.getItem(LS_TOKEN) || ''; } catch { return ''; } })();
function guardarToken(t) {
  try {
    if (t) localStorage.setItem(LS_TOKEN, t);
    else localStorage.removeItem(LS_TOKEN);
  } catch { /* nada */ }
}
let datos = null;
let qrNuevo; // undefined = sin cambios; '' = quitar; data URL = nuevo
let ajustesSucio = false; // hay cambios sin guardar en Ajustes

if (DEMO) $('#demo-aviso').hidden = false;

const urlCodigo = (c) => `${location.origin}/?codigo=${encodeURIComponent(c)}`;
const mensaje = (c) =>
  `*La Foraneada 2.0 · Amigo Secreto*\n\n` +
  `${c.etiqueta ? `¡Hola ${c.etiqueta}! ` : ''}Tu código es: *${formatoCodigo(c.codigo)}*\n\n` +
  `Entra aquí:\n${urlCodigo(c.codigo)}\n\n` +
  `1. Paga tu entrada (${datos?.ajustes?.monto_entrada || 'Bs 30'}) con el QR y sube tu comprobante\n` +
  `2. Cuando lo apruebe, arma tu perfil, tu lista de deseos y elige un PIN\n` +
  `${datos?.ajustes?.revelar_en ? `3. El ${fechaBonita(datos.ajustes.revelar_en)} descubres a quién le regalas` : ''}`;

const ESTADOS = {
  sin: ['No pagó todavía', ''],
  pendiente: ['Subió comprobante: falta revisar', 'revisar'],
  rechazado: ['Pago rechazado', 'rechazado'],
  aprobado: ['Pagó · falta su perfil', 'pagado'],
};
function estadoCodigo(c) {
  if (c.nombre) return [`Registrado como <b>${esc(c.nombre)}</b>${c.foto ? ' · con foto' : ''}`, 'usado'];
  const [txt, cls] = ESTADOS[c.pago_estado] || ESTADOS.sin;
  return [txt + (c.pago_estado === 'rechazado' && c.pago_nota ? ` <i>(${esc(c.pago_nota)})</i>` : ''), cls];
}

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    toast('Copiado', 'bien');
  } catch {
    prompt('Copia esto:', texto);
  }
}

async function cargar() {
  try {
    datos = await api.admin.estado(clave);
    $('#login').hidden = true;
    $('#panel-admin').hidden = false;
    render();
  } catch (e) {
    $('#login').hidden = false;
    $('#panel-admin').hidden = true;
    if (clave) $('#error-login').textContent = e.message;
    clave = '';
    guardarToken('');
  }
}

// ---------------------------------------------------------- comprobantes
async function verComprobante(codigo) {
  const c = datos.codigos.find((x) => x.codigo === codigo);
  $('#modal-contenido').innerHTML = '<p class="a-desc">Cargando comprobante...</p>';
  $('#modal').showModal();
  try {
    const img = await api.admin.comprobante(clave, codigo);
    $('#modal-contenido').innerHTML = `
      <h3 class="marker comp-titulo">${esc(c.etiqueta || 'Sin nombre')} · <span class="pixel">${esc(formatoCodigo(c.codigo))}</span></h3>
      ${c.comprobante_en ? `<p class="a-desc">Subido el ${esc(fechaBonita(c.comprobante_en))}</p>` : ''}
      ${img ? `<a href="${esc(img)}" target="_blank" rel="noopener"><img class="comp-img" src="${esc(img)}" alt="Comprobante de ${esc(c.etiqueta)}"></a>`
            : '<p class="a-desc">No subió comprobante.</p>'}
      ${c.nombre ? '' : `
      <div class="fila comp-acciones">
        ${c.pago_estado !== 'aprobado' ? '<button class="btn btn-verde" id="m-aprobar">Aprobar pago</button>' : ''}
        ${c.pago_estado !== 'rechazado' ? '<button class="btn btn-fantasma" id="m-rechazar">Rechazar</button>' : ''}
      </div>`}`;
    $('#m-aprobar')?.addEventListener('click', () => revisar(codigo, true));
    $('#m-rechazar')?.addEventListener('click', () => revisar(codigo, false));
  } catch (e) {
    $('#modal-contenido').innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

async function revisar(codigo, aprobar) {
  let nota = '';
  if (!aprobar) {
    nota = prompt('¿Por qué lo rechazas? (lo verá la persona)', 'No me llegó el depósito');
    if (nota === null) return;
  }
  try {
    await api.admin.revisarPago(clave, codigo, aprobar, nota);
    toast(aprobar ? 'Pago aprobado' : 'Pago rechazado', aprobar ? 'bien' : '');
    if ($('#modal').open) $('#modal').close();
    cargar();
  } catch (e) { toast(e.message, 'mal'); }
}

// ---------------------------------------------------------- render
function filaCodigo(c, modo = 'normal') {
  const [estado, cls] = estadoCodigo(c);
  const acciones = modo === 'revisar'
    ? `<button class="btn btn-chico btn-verde" data-ver="${esc(c.codigo)}">Ver comprobante</button>`
    : `
      <a class="btn btn-chico btn-wsp" href="https://wa.me/?text=${encodeURIComponent(mensaje(c))}" target="_blank" rel="noopener">WhatsApp</a>
      <button class="btn btn-chico btn-fantasma" data-copiar="${esc(c.codigo)}">Copiar</button>
      ${c.tiene_comprobante ? `<button class="btn btn-chico btn-fantasma" data-ver="${esc(c.codigo)}" title="Ver comprobante">Comprobante</button>` : ''}
      ${c.pago_estado !== 'aprobado' ? `<button class="btn btn-chico btn-fantasma" data-pagado="${esc(c.codigo)}" title="Marcar como pagado (efectivo)">Pagó en efectivo</button>` : ''}
      ${c.nombre ? `<button class="btn btn-chico btn-fantasma" data-pin="${esc(c.codigo)}" title="Si olvidó su PIN">Reiniciar PIN</button>` : ''}
      <button class="btn btn-chico btn-borrar" data-borrar="${esc(c.codigo)}" aria-label="Borrar ${esc(c.codigo)}" title="Borrar">&times;</button>`;
  return `
    <div class="fila-codigo ${cls}">
      <div class="fc-info">
        <span class="fc-codigo">${esc(formatoCodigo(c.codigo))}</span>
        <span class="fc-etiqueta">${esc(c.etiqueta || 'Sin nombre')}</span>
        <span class="fc-estado">${estado}</span>
      </div>
      <div class="fc-acciones">${acciones}</div>
    </div>`;
}

function fillAjustes(f, a) {
  f.revelar_en.value = isoAInputBolivia(a.revelar_en);
  f.monto_entrada.value = a.monto_entrada || '';
  f.pago_instrucciones.value = a.pago_instrucciones || '';
  f.fecha_evento.value = a.fecha_evento || '';
  f.registro_abierto.checked = a.registro_abierto;
}

function pintarQr(src) {
  $('#qr-preview').innerHTML = src
    ? `<img src="${esc(src)}" alt="Tu QR">`
    : '<img src="/img/qr-pago.png" alt="QR por defecto"><small class="qr-defecto">por defecto</small>';
  $('#btn-quitar-qr').hidden = !src;
}

function render() {
  const cods = datos.codigos;
  const reg = cods.filter((c) => c.nombre).length;
  const pagados = cods.filter((c) => c.pago_estado === 'aprobado').length;
  const porRevisar = cods.filter((c) => c.pago_estado === 'pendiente');
  const a = datos.ajustes;
  const revelado = Date.parse(datos.ahora) >= Date.parse(a.revelar_en);

  $('#stats').innerHTML = `
    <div class="stat"><b>${cods.length}</b><span>códigos</span></div>
    <div class="stat ${porRevisar.length ? 'amarillo' : ''}"><b>${porRevisar.length}</b><span>pagos por revisar</span></div>
    <div class="stat verde"><b>${pagados}</b><span>pagaron</span></div>
    <div class="stat verde"><b>${reg}</b><span>registrados</span></div>
    <div class="stat ${datos.sorteo_hecho ? 'verde' : 'rojo'}"><b>${datos.sorteo_hecho ? 'Sí' : 'No'}</b><span>${datos.sorteo_hecho ? 'sorteo hecho' : 'sin sortear'}</span></div>`;

  $('#seccion-revisar').hidden = !porRevisar.length;
  $('#lista-revisar').innerHTML = porRevisar.map((c) => filaCodigo(c, 'revisar')).join('');

  $('#lista-codigos').innerHTML = cods.length
    ? cods.map((c) => filaCodigo(c)).join('')
    : '<p class="a-desc">Todavía no creaste códigos. Empieza arriba.</p>';

  $$('[data-ver]').forEach((b) => b.addEventListener('click', () => verComprobante(b.dataset.ver)));
  $$('[data-pagado]').forEach((b) => b.addEventListener('click', () => {
    const c = cods.find((x) => x.codigo === b.dataset.pagado);
    if (confirm(`¿Marcar a ${c.etiqueta || c.codigo} como que ya pagó (por ejemplo en efectivo)?`)) revisar(c.codigo, true);
  }));
  $$('[data-pin]').forEach((b) => b.addEventListener('click', async () => {
    const c = cods.find((x) => x.codigo === b.dataset.pin);
    if (!confirm(`¿Reiniciar el PIN de ${c.nombre}? La próxima vez que entre con su código tendrá que crear uno nuevo.`)) return;
    try {
      await api.admin.reiniciarPin(clave, c.codigo);
      toast('PIN reiniciado. Avísale que entre y cree uno nuevo.', 'bien');
      cargar();
    } catch (e) { toast(e.message, 'mal'); }
  }));
  $$('[data-copiar]').forEach((b) => b.addEventListener('click', () => copiar(mensaje(cods.find((c) => c.codigo === b.dataset.copiar)))));
  $$('[data-borrar]').forEach((b) => b.addEventListener('click', async () => {
    const c = cods.find((x) => x.codigo === b.dataset.borrar);
    const extra = c.nombre ? `\n\nOJO: ${c.nombre} ya creó su perfil y se borrará también.` : '';
    if (!confirm(`¿Borrar el código ${c.codigo} (${c.etiqueta || 'sin nombre'})?${extra}`)) return;
    try {
      await api.admin.borrarCodigo(clave, c.codigo);
      toast('Código borrado');
      cargar();
    } catch (e) { toast(e.message, 'mal'); }
  }));

  const f = $('#form-ajustes');
  if (!ajustesSucio) fillAjustes(f, a);
  if (!ajustesSucio) {
    qrNuevo = undefined;
    pintarQr(a.qr_pago);
  }

  $('#sorteo-info').innerHTML = `
    <p class="sorteo-estado">${datos.sorteo_hecho
      ? `Sorteo hecho. ${revelado ? 'Ya se reveló.' : `Se revela el <b>${esc(fechaBonita(a.revelar_en))}</b>.`}`
      : `Aún no se sorteó. Se hará solo el <b>${esc(fechaBonita(a.revelar_en))}</b>.`}</p>
    <div class="fila">
      ${!datos.sorteo_hecho ? `<button class="btn btn-rojo" id="btn-sortear" ${reg < 3 ? 'disabled title="Se necesitan 3 o más"' : ''}>Sortear ahora (${reg})</button>` : ''}
      ${datos.sorteo_hecho ? '<button class="btn btn-fantasma" id="btn-reiniciar">Reiniciar sorteo</button>' : ''}
    </div>`;
  $('#btn-sortear')?.addEventListener('click', async () => {
    if (!confirm(`Se sortearán ${reg} personas y se cerrará el registro. Los ${cods.length - reg} sin perfil quedarán fuera. ¿Seguir?`)) return;
    try {
      const n = await api.admin.sortear(clave);
      toast(`Sorteo hecho entre ${n} personas`, 'bien');
      cargar();
    } catch (e) { toast(e.message, 'mal'); }
  });
  $('#btn-reiniciar')?.addEventListener('click', async () => {
    const msg = revelado
      ? '¿Reiniciar el sorteo?\n\nYa pasó la hora de revelar: apenas alguien abra la página se hará un sorteo NUEVO y todos verán a su nuevo amigo secreto.\n\nSi prefieres esperar, cambia primero la fecha de revelación en Ajustes.'
      : '¿Reiniciar el sorteo? Se borra el resultado actual y se vuelve a abrir el registro. A la hora de revelar se sorteará de nuevo.';
    if (!confirm(msg)) return;
    try {
      await api.admin.reiniciarSorteo(clave);
      toast('Sorteo reiniciado', 'bien');
      cargar();
    } catch (e) { toast(e.message, 'mal'); }
  });
}

// ---------------------------------------------------------- eventos
$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#form-login button');
  btn.disabled = true;
  $('#error-login').textContent = '';
  try {
    const r = await api.admin.login($('#usuario').value, $('#clave').value);
    clave = r.token;
    guardarToken(clave);
    $('#clave').value = '';
    await cargar();
  } catch (err) {
    $('#error-login').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

async function crear(etiquetas) {
  try {
    const nuevos = await api.admin.crearCodigos(clave, etiquetas);
    toast(`${nuevos.length} código(s) creados`, 'bien');
    $('#etiquetas').value = '';
    await cargar();
  } catch (e) { toast(e.message, 'mal'); }
}
$('#form-codigos').addEventListener('submit', (e) => {
  e.preventDefault();
  const etiquetas = $('#etiquetas').value.split('\n').map((s) => s.trim()).filter(Boolean);
  if (!etiquetas.length) return toast('Escribe al menos un nombre', 'mal');
  crear(etiquetas);
});
$('#btn-uno').addEventListener('click', () => crear(['']));

$('#btn-copiar-todos').addEventListener('click', () => {
  const txt = datos.codigos.map((c) => `${c.etiqueta || 'Sin nombre'}: ${formatoCodigo(c.codigo)} - ${urlCodigo(c.codigo)}`).join('\n');
  copiar(txt);
});

$('#input-qr').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    ajustesSucio = true;
    qrNuevo = await comprimirFoto(file, 900, 0.92, 'image/png');
    if (qrNuevo.length > 1400000) qrNuevo = await comprimirFoto(file, 900, 0.9);
    pintarQr(qrNuevo);
    toast('QR listo. Toca "Guardar ajustes"');
  } catch (err) { toast(err.message, 'mal'); }
});
$('#btn-quitar-qr').addEventListener('click', () => { ajustesSucio = true; qrNuevo = ''; pintarQr(''); });
$('#form-ajustes').addEventListener('input', () => { ajustesSucio = true; });

$('#form-ajustes').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const cambios = {
    revelar_en: inputBoliviaAIso(f.revelar_en.value),
    monto_entrada: f.monto_entrada.value.trim(),
    pago_instrucciones: f.pago_instrucciones.value.trim(),
    fecha_evento: f.fecha_evento.value.trim(),
    registro_abierto: f.registro_abierto.checked,
  };
  if (qrNuevo !== undefined) cambios.qr_pago = qrNuevo;
  try {
    await api.admin.guardarAjustes(clave, cambios);
    ajustesSucio = false;
    toast('Ajustes guardados', 'bien');
    cargar();
  } catch (err) { toast(err.message, 'mal'); }
});

$('#form-clave').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nueva = $('#nueva-clave').value;
  try {
    await api.admin.cambiarClave(clave, nueva);
    $('#nueva-clave').value = '';
    toast('Contraseña cambiada. Las otras sesiones se cerraron.', 'bien');
  } catch (err) { toast(err.message, 'mal'); }
});

$('#modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#btn-salir').addEventListener('click', async () => {
  try { await api.admin.logout(clave); } catch { /* nada */ }
  clave = '';
  guardarToken('');
  location.reload();
});

// refresca cada 30 s para ver comprobantes nuevos sin recargar
setInterval(() => { if (clave && !$('#panel-admin').hidden && !$('#modal').open) cargar(); }, 30000);

if (clave) cargar();
