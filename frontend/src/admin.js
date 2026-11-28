import { api, DEMO } from './api.js';
import { $, $$, esc, fechaBonita, toast, isoAInputBolivia, inputBoliviaAIso } from './util.js';

const SS = 'foraneada_admin';
let clave = (() => { try { return sessionStorage.getItem(SS) || ''; } catch { return ''; } })();
let datos = null;

if (DEMO) $('#demo-aviso').hidden = false;

const urlCodigo = (c) => `${location.origin}/?codigo=${encodeURIComponent(c)}`;
const mensaje = (c) =>
  `🎄 *La Foraneada 2.0 · Amigo Secreto* 🎁\n\n` +
  `${c.etiqueta ? `¡Hola ${c.etiqueta}! ` : ''}Tu código es: *${c.codigo}*\n\n` +
  `Entra aquí y arma tu perfil (solo puedes crear uno):\n${urlCodigo(c.codigo)}\n\n` +
  `${datos?.ajustes?.revelar_en ? `El ${fechaBonita(datos.ajustes.revelar_en)} descubres a quién le regalas 🤫` : ''}`;

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
    toast('Copiado 📋', 'bien');
  } catch {
    prompt('Copia esto:', texto);
  }
}

async function cargar() {
  try {
    datos = await api.admin.estado(clave);
    try { sessionStorage.setItem(SS, clave); } catch { /* nada */ }
    $('#login').hidden = true;
    $('#panel-admin').hidden = false;
    render();
  } catch (e) {
    $('#login').hidden = false;
    $('#panel-admin').hidden = true;
    if (clave) $('#error-login').textContent = e.message;
    try { sessionStorage.removeItem(SS); } catch { /* nada */ }
  }
}

function render() {
  const cods = datos.codigos;
  const reg = cods.filter((c) => c.nombre).length;
  const a = datos.ajustes;
  const revelado = Date.parse(datos.ahora) >= Date.parse(a.revelar_en);

  $('#stats').innerHTML = `
    <div class="stat"><b>${cods.length}</b><span>códigos</span></div>
    <div class="stat verde"><b>${reg}</b><span>registrados</span></div>
    <div class="stat amarillo"><b>${cods.length - reg}</b><span>pendientes</span></div>
    <div class="stat ${datos.sorteo_hecho ? 'verde' : 'rojo'}"><b>${datos.sorteo_hecho ? '✓' : '—'}</b><span>${datos.sorteo_hecho ? 'sorteo hecho' : 'sin sortear'}</span></div>`;

  $('#lista-codigos').innerHTML = cods.length ? cods.map((c) => `
    <div class="fila-codigo ${c.nombre ? 'usado' : ''}">
      <div class="fc-info">
        <span class="fc-codigo">${esc(c.codigo)}</span>
        <span class="fc-etiqueta">${esc(c.etiqueta || 'Sin nombre')}</span>
        <span class="fc-estado">${c.nombre ? `✓ Registrado como <b>${esc(c.nombre)}</b>${c.foto ? ' 📷' : ''}` : '⏳ Todavía no se registra'}</span>
      </div>
      <div class="fc-acciones">
        <a class="btn btn-chico btn-wsp" href="https://wa.me/?text=${encodeURIComponent(mensaje(c))}" target="_blank" rel="noopener">WhatsApp</a>
        <button class="btn btn-chico btn-fantasma" data-copiar="${esc(c.codigo)}">Copiar</button>
        <button class="btn btn-chico btn-borrar" data-borrar="${esc(c.codigo)}" aria-label="Borrar ${esc(c.codigo)}" title="Borrar">✕</button>
      </div>
    </div>`).join('') : '<p class="a-desc">Todavía no creaste códigos. Empieza arriba 👆</p>';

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
  f.revelar_en.value = isoAInputBolivia(a.revelar_en);
  f.monto_regalo.value = a.monto_regalo || '';
  f.fecha_evento.value = a.fecha_evento || '';
  f.registro_abierto.checked = a.registro_abierto;

  $('#sorteo-info').innerHTML = `
    <p class="sorteo-estado">${datos.sorteo_hecho
      ? `✅ Sorteo hecho. ${revelado ? 'Ya se reveló.' : `Se revela el <b>${esc(fechaBonita(a.revelar_en))}</b>.`}`
      : `⏳ Aún no se sorteó. Se hará solo el <b>${esc(fechaBonita(a.revelar_en))}</b>.`}</p>
    <div class="fila">
      ${!datos.sorteo_hecho ? `<button class="btn btn-rojo" id="btn-sortear" ${reg < 3 ? 'disabled title="Se necesitan 3 o más"' : ''}>Sortear ahora (${reg})</button>` : ''}
      ${datos.sorteo_hecho && !revelado ? '<button class="btn btn-fantasma" id="btn-reiniciar">Deshacer sorteo</button>' : ''}
    </div>`;
  $('#btn-sortear')?.addEventListener('click', async () => {
    if (!confirm(`Se sortearán ${reg} personas y se cerrará el registro. Los ${cods.length - reg} pendientes quedarán fuera. ¿Seguir?`)) return;
    try {
      const n = await api.admin.sortear(clave);
      toast(`Sorteo hecho entre ${n} personas 🎉`, 'bien');
      cargar();
    } catch (e) { toast(e.message, 'mal'); }
  });
  $('#btn-reiniciar')?.addEventListener('click', async () => {
    if (!confirm('¿Deshacer el sorteo? Se volverá a abrir el registro y luego habrá que sortear de nuevo.')) return;
    try {
      await api.admin.reiniciarSorteo(clave);
      toast('Sorteo deshecho');
      cargar();
    } catch (e) { toast(e.message, 'mal'); }
  });
}

$('#form-login').addEventListener('submit', (e) => {
  e.preventDefault();
  clave = $('#clave').value;
  $('#error-login').textContent = '';
  cargar();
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
  const txt = datos.codigos.map((c) => `${c.etiqueta || 'Sin nombre'}: ${c.codigo} → ${urlCodigo(c.codigo)}`).join('\n');
  copiar(txt);
});

$('#form-ajustes').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    await api.admin.guardarAjustes(clave, {
      revelar_en: inputBoliviaAIso(f.revelar_en.value),
      monto_regalo: f.monto_regalo.value.trim(),
      fecha_evento: f.fecha_evento.value.trim(),
      registro_abierto: f.registro_abierto.checked,
    });
    toast('Ajustes guardados', 'bien');
    cargar();
  } catch (err) { toast(err.message, 'mal'); }
});

$('#form-clave').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nueva = $('#nueva-clave').value;
  try {
    await api.admin.cambiarClave(clave, nueva);
    clave = nueva;
    try { sessionStorage.setItem(SS, clave); } catch { /* nada */ }
    $('#nueva-clave').value = '';
    toast('Clave cambiada', 'bien');
  } catch (err) { toast(err.message, 'mal'); }
});

$('#btn-salir').addEventListener('click', () => {
  clave = '';
  try { sessionStorage.removeItem(SS); } catch { /* nada */ }
  location.reload();
});

if (clave) cargar();
