import { api, DEMO, WHATSAPP_ORGANIZADOR, EVENTO, LS_TOKEN_ADMIN, formatoCodigo } from './api.js';
import { $, $$, esc, fechaBonita, toast, comprimirFoto, avatar, nieve, confeti } from './util.js';

const LS_CODIGO = 'foraneada_codigo';
const LS_INTRO = 'foraneada_intro_visto_v2'; // v2: video nuevo, todos lo ven una vez
const LS_ABIERTO = 'foraneada_regalo_abierto';
const SS_SCROLL = 'foraneada_scroll';
const SS_EDITANDO = 'foraneada_editando';

const st = {
  estado: null,
  offset: 0,       // diferencia entre la hora del servidor y la del celular
  codigo: null,
  pago: null,      // { estado: sin|pendiente|aprobado|rechazado, nota }
  perfil: null,
  amigo: null,     // respuesta de mi_amigo
  lista: [],
  editando: false,
};
let vigilaPago = null;

const ICO_SONIDO = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z" fill="currentColor"/></svg>';
const ICO_MUTE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9zm12.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z" fill="currentColor"/></svg>';
const ICO_CAMARA = '<svg class="ico-dibujo" viewBox="0 0 48 48" width="46" height="46" aria-hidden="true"><rect x="5" y="14" width="38" height="26" rx="5" fill="#fbf3e2" stroke="#1d1915" stroke-width="3"/><path d="M17 14l3-5h8l3 5" fill="#fbf3e2" stroke="#1d1915" stroke-width="3" stroke-linejoin="round"/><circle cx="24" cy="27" r="7.5" fill="#46f08a" stroke="#1d1915" stroke-width="3"/><circle cx="37" cy="20" r="2" fill="#d42a33"/></svg>';
const ICO_RECIBO = '<svg class="ico-dibujo" viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><path d="M11 5h26v38l-4.3-3-4.4 3-4.3-3-4.3 3-4.4-3L11 43z" fill="#fbf3e2" stroke="#1d1915" stroke-width="3" stroke-linejoin="round"/><path d="M17 15h14M17 22h14M17 29h8" stroke="#d42a33" stroke-width="3" stroke-linecap="round"/></svg>';
const ICO_CANDADO = '<svg viewBox="0 0 32 36" width="30" height="34" aria-hidden="true"><path d="M9 16v-5a7 7 0 0 1 14 0v5" fill="none" stroke="#1d1915" stroke-width="4"/><rect x="4" y="15" width="24" height="18" rx="4" fill="#ffe45c" stroke="#1d1915" stroke-width="3"/><circle cx="16" cy="24" r="2.6" fill="#1d1915"/></svg>';

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* nada */ } };
const ssGet = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = (k, v) => { try { v === null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch { /* nada */ } };
const ahora = () => Date.now() + st.offset;
const revelado = () => st.estado && ahora() >= Date.parse(st.estado.revelar_en);
const montoEntrada = () => st.estado?.monto_entrada || 'Bs 30';
const linkPedirCodigo = () => `https://wa.me/${WHATSAPP_ORGANIZADOR}?text=${encodeURIComponent(
  '¡Hola! Quiero mi código para el amigo secreto de La Foraneada 2.0.\nMi nombre es: ')}`;
const linkAyuda = (txt) => `https://wa.me/${WHATSAPP_ORGANIZADOR}?text=${encodeURIComponent(txt)}`;

// ======================================================= INTRO
const intro = $('#intro');
const video = $('#video');
const videoFondo = $('#video-fondo');
const app = $('#app');
let ocultarIntroTimer;

function mostrarVelo(texto) {
  $('#intro-velo').classList.remove('oculto');
  $('#intro-controles').hidden = true;
  if (texto) $('#btn-play span:last-child').textContent = texto;
}

function reproducirIntro() {
  clearTimeout(ocultarIntroTimer);
  intro.hidden = false;
  intro.classList.remove('saliendo');
  $('#intro-velo').classList.add('oculto');
  $('#intro-controles').hidden = false;
  // si el video quedó trabado o con error, se vuelve a cargar
  if (video.error || video.readyState === 0 || video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) video.load();
  try { video.currentTime = 0; videoFondo.currentTime = 0; } catch { /* aún no cargó */ }
  video.muted = false;
  $('#btn-sonido').innerHTML = ICO_SONIDO;
  video.play()
    .catch(() => { video.muted = true; $('#btn-sonido').innerHTML = ICO_MUTE; return video.play(); })
    .catch(() => mostrarVelo('Toca para reproducir'));
  videoFondo.play().catch(() => {});
}

function terminarIntro(animado = true) {
  clearTimeout(ocultarIntroTimer);
  video.pause();
  videoFondo.pause();
  lsSet(LS_INTRO, '1');
  app.hidden = false;
  if (!animado) {
    intro.hidden = true;
    app.classList.add('visible', 'sin-animacion');
    return;
  }
  intro.classList.add('saliendo');
  requestAnimationFrame(() => app.classList.add('visible'));
  ocultarIntroTimer = setTimeout(() => {
    intro.hidden = true;
    intro.classList.remove('saliendo');
  }, 900);
  window.scrollTo({ top: 0 });
}

function volverAVerIntro() {
  app.classList.remove('visible', 'sin-animacion');
  reproducirIntro();
  setTimeout(() => { if (!intro.hidden) app.hidden = true; }, 300);
}

$('#btn-play').addEventListener('click', reproducirIntro);
$('#btn-entrar-directo').addEventListener('click', () => terminarIntro());
$('#btn-saltar').addEventListener('click', () => terminarIntro());
$('#btn-ver-video').addEventListener('click', volverAVerIntro);
$('#btn-sonido').addEventListener('click', () => {
  video.muted = !video.muted;
  $('#btn-sonido').innerHTML = video.muted ? ICO_MUTE : ICO_SONIDO;
  $('#btn-sonido').setAttribute('aria-label', video.muted ? 'Activar sonido' : 'Silenciar');
});
video.addEventListener('ended', () => terminarIntro());
video.addEventListener('error', () => mostrarVelo('Reintentar'));
video.addEventListener('timeupdate', () => {
  if (video.duration) $('#intro-barra').style.width = `${(video.currentTime / video.duration) * 100}%`;
  if (Math.abs(videoFondo.currentTime - video.currentTime) > 0.3) videoFondo.currentTime = video.currentTime;
});
addEventListener('keydown', (e) => {
  if (!intro.hidden && e.key === 'Escape') terminarIntro();
});

// ======================================================= ACCESO OCULTO DEL ADMIN
// No hay botón visible. Si alguien escribe 8 números seguidos (con el teclado, o dentro de
// cualquier campo en el celular), se le pregunta al SERVIDOR si es el código de admin.
// El código no está guardado en la página, así que no se puede leer mirando el código fuente.
let teclas = '';
let ultimaTecla = 0;
let timerSecreto;
const probados = new Set();
function probarSecreto(cadena) {
  if (!/^\d{8}$/.test(cadena) || probados.has(cadena)) return;
  clearTimeout(timerSecreto);
  timerSecreto = setTimeout(async () => {
    probados.add(cadena);
    try {
      const r = await api.admin.login(cadena);
      lsSet(LS_TOKEN_ADMIN, r.token);
      location.href = '/admin.html';
    } catch { /* no era el código: no pasa nada */ }
  }, 700);
}
addEventListener('keydown', (e) => {
  const ahoraMs = Date.now();
  if (!/^\d$/.test(e.key || '')) { teclas = ''; return; }
  if (ahoraMs - ultimaTecla > 2500) teclas = '';
  ultimaTecla = ahoraMs;
  teclas = (teclas + e.key).slice(-8);
  if (teclas.length === 8) probarSecreto(teclas);
});
addEventListener('input', (e) => {
  const v = String(e.target?.value || '').replace(/[\s-]/g, '');
  if (/^\d{8}$/.test(v)) probarSecreto(v);
}, true);

// ======================================================= RECORDAR DÓNDE ESTABAS
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
let scrollPendiente = null;
addEventListener('scroll', () => {
  if (scrollPendiente) return;
  scrollPendiente = requestAnimationFrame(() => {
    scrollPendiente = null;
    if (!app.hidden) ssSet(SS_SCROLL, String(Math.round(scrollY)));
  });
}, { passive: true });
function restaurarScroll() {
  const y = Number(ssGet(SS_SCROLL));
  if (y > 0) requestAnimationFrame(() => window.scrollTo({ top: y }));
}

// borrador del formulario de perfil (para no perder lo escrito si se recarga)
const claveBorrador = () => `foraneada_borrador_${st.codigo}`;
const leerBorrador = () => { try { return JSON.parse(ssGet(claveBorrador())) || null; } catch { return null; } };

// ======================================================= CONTADOR
const dos = (n) => String(n).padStart(2, '0');
let yaAvisado = false;

function tick() {
  if (!st.estado) return;
  const falta = Math.max(0, Date.parse(st.estado.revelar_en) - ahora());
  const s = Math.floor(falta / 1000);
  $('#c-dias').textContent = dos(Math.floor(s / 86400));
  $('#c-horas').textContent = dos(Math.floor((s % 86400) / 3600));
  $('#c-min').textContent = dos(Math.floor((s % 3600) / 60));
  $('#c-seg').textContent = dos(s % 60);
  $$('.mini-contador').forEach((el) => {
    el.textContent = `${Math.floor(s / 86400)}d ${dos(Math.floor((s % 86400) / 3600))}h ${dos(Math.floor((s % 3600) / 60))}m ${dos(s % 60)}s`;
  });
  const contador = $('#contador');
  if (falta === 0) {
    contador.classList.add('listo');
    $('#contador-nota').innerHTML = '¡Ya puedes ver a tu amigo secreto!';
    if (!yaAvisado) {
      yaAvisado = true;
      if (st.perfil && !(st.amigo && st.amigo.listo)) cargarAmigo();
    }
  } else {
    contador.classList.remove('listo');
    $('#contador-nota').textContent = `para descubrir a tu amigo secreto · ${fechaBonita(st.estado.revelar_en)}`;
  }
}

async function cargarEstado() {
  try {
    const t0 = Date.now();
    st.estado = await api.estado();
    const latencia = (Date.now() - t0) / 2;
    st.offset = Date.parse(st.estado.ahora) - (Date.now() - latencia);
    yaAvisado = revelado() && !!st.amigo?.listo;
    $('#info-entrada').textContent = montoEntrada();
    tick();
  } catch (e) {
    $('#contador-nota').textContent = e.message;
  }
}

// ======================================================= PANEL
const panel = $('#panel');

function renderPanel() {
  clearInterval(vigilaPago);
  pintarEvento();
  if (!st.codigo) return renderLogin();
  if (!st.perfil && st.pago?.estado !== 'aprobado') return renderPago();
  if (!st.perfil || st.editando) return renderFormulario();
  return renderMiZona();
}

function htmlPasos(actual) {
  const pasos = ['Pago', 'Tu perfil', 'Sorteo'];
  return `<ol class="pasos" aria-label="Pasos">${pasos.map((p, i) => `
    <li class="${i < actual ? 'hecho' : i === actual ? 'actual' : ''}" ${i === actual ? 'aria-current="step"' : ''}>
      <span>${i < actual ? '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 12.5 9.5 18 20 7" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>' : i + 1}</span>${p}
    </li>`).join('')}</ol>`;
}

// ---------------------------------------------------------- entrar
function renderLogin() {
  panel.innerHTML = `
    <div class="tarjeta ticket entrar">
      <div class="ticket-lado" aria-hidden="true"><span>ADMIT ONE</span></div>
      <div class="ticket-cuerpo">
        <h2 class="marker">¿Tienes tu código?</h2>
        <p>Con tu código pagas la entrada, armas tu perfil (<b>uno solo por código</b>)
          y el lunes descubres a quién le regalas. Si ya tienes perfil, entra con el mismo
          código desde cualquier celular y vuelves a tu cuenta.</p>
        <form id="form-codigo" class="form-codigo" autocomplete="off">
          <label class="sr-only" for="input-codigo">Tu código</label>
          <input id="input-codigo" maxlength="9" inputmode="text" autocapitalize="characters"
                 spellcheck="false" placeholder="ABCD-2345" required>
          <button class="btn btn-rojo" type="submit">Entrar</button>
        </form>
        <p class="error" id="error-codigo" role="alert"></p>
        <div class="ticket-pie">
          <span>¿No tienes código?</span>
          <a class="btn btn-chico btn-wsp" target="_blank" rel="noopener" href="${linkPedirCodigo()}">
            <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>
            Pedir mi código por WhatsApp
          </a>
        </div>
      </div>
    </div>`;
  const input = $('#input-codigo');
  input.addEventListener('input', () => {
    const v = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    input.value = v.length === 8 ? `${v.slice(0, 4)}-${v.slice(4)}` : v;
  });
  $('#form-codigo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#form-codigo button[type=submit]');
    btn.disabled = true;
    btn.textContent = '...';
    try {
      await entrar(input.value, true);
    } catch (err) {
      $('#error-codigo').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  });
}

async function entrar(codigo, desdeFormulario = false) {
  const r = await api.entrar(codigo);
  st.codigo = r.codigo;
  st.pago = r.pago;
  st.perfil = r.perfil;
  lsSet(LS_CODIGO, r.codigo);
  // si el código ya tiene perfil, va directo a su cuenta (nunca se crea otro)
  if (desdeFormulario && st.perfil) toast(`Hola de nuevo, ${st.perfil.nombre}`, 'bien');
  renderPanel();
  if (st.pago?.estado === 'aprobado') cargarLista();
  if (st.perfil) cargarAmigo();
}

function salir() {
  clearInterval(vigilaPago);
  st.codigo = st.perfil = st.amigo = st.pago = null;
  st.lista = [];
  lsSet(LS_CODIGO, null);
  ssSet(SS_EDITANDO, null);
  $('#seccion-participantes').hidden = true;
  renderPanel();
}

function manejarError(e) {
  toast(e.message, 'mal');
}

// ---------------------------------------------------------- pago
async function renderPago() {
  panel.innerHTML = `${htmlPasos(0)}<div class="tarjeta papel cargando">Cargando...</div>`;
  let d;
  try {
    d = await api.datosPago(st.codigo);
  } catch (e) {
    panel.innerHTML = `<div class="tarjeta papel"><p class="error">${esc(e.message)}</p></div>`;
    return;
  }
  st.pago = { estado: d.estado, nota: d.nota };
  const qr = d.qr || '/img/qr-pago.png';
  const claveComp = `foraneada_comprobante_${st.codigo}`;
  let comprobante = d.estado === 'pendiente' ? '' : (ssGet(claveComp) || '');

  const aviso = {
    sin: '',
    pendiente: `<div class="aviso aviso-amarillo"><b>Comprobante enviado.</b> El organizador lo está revisando.
      Esta página se actualiza sola apenas lo apruebe.</div>`,
    rechazado: `<div class="aviso aviso-rojo"><b>Tu comprobante fue rechazado.</b>
      ${d.nota ? `Motivo: “${esc(d.nota)}”.` : ''} Revisa y vuelve a subirlo.</div>`,
  }[d.estado] || '';
  const vista = comprobante || d.comprobante;

  panel.innerHTML = `
    ${htmlPasos(0)}
    <div class="tarjeta papel pago">
      <span class="cinta" aria-hidden="true"></span>
      <h2 class="marker">Paga tu entrada</h2>
      <p class="sub">La entrada al evento cuesta <b class="monto">${esc(d.monto || montoEntrada())}</b>.
        Paga con el QR, sube tu comprobante y cuando el organizador lo apruebe armas tu perfil.</p>
      ${aviso}
      <div class="pago-grid">
        <figure class="qr-marco">
          <img src="${esc(qr)}" alt="QR para pagar la entrada" id="qr-img">
          <figcaption id="qr-sin" hidden>El organizador todavía no subió el QR. Vuelve en un rato.</figcaption>
          <a class="btn btn-chico btn-fantasma" href="${esc(qr)}" download="qr-foraneada.png" id="qr-descargar">Descargar QR</a>
        </figure>
        <div class="pago-pasos">
          <ol class="lista-numerada">
            <li>Escanea el QR con tu app del banco y paga <b>${esc(d.monto || montoEntrada())}</b>.</li>
            <li>Saca captura del comprobante.</li>
            <li>Súbela aquí abajo y espera la aprobación.</li>
          </ol>
          ${d.instrucciones ? `<p class="instrucciones">${esc(d.instrucciones)}</p>` : ''}
          <form id="form-comprobante">
            <label class="zona-archivo" for="input-comprobante">
              <span id="comp-preview">${vista
                ? `<img src="${esc(vista)}" alt="Tu comprobante">`
                : `<span class="zona-icono">${ICO_RECIBO}</span>`}</span>
              <span class="zona-texto">${vista ? 'Cambiar comprobante' : 'Toca para subir tu comprobante'}</span>
            </label>
            <input type="file" id="input-comprobante" accept="image/*" hidden>
            <button class="btn btn-verde" type="submit" id="btn-enviar-comp" ${comprobante ? '' : 'disabled'}>Enviar comprobante</button>
            <p class="error" id="error-comp" role="alert"></p>
          </form>
        </div>
      </div>
      <div class="acciones"><button type="button" class="btn btn-fantasma btn-chico" id="btn-otro-codigo">Usar otro código</button></div>
    </div>`;

  $('#qr-img').addEventListener('error', () => {
    $('#qr-img').hidden = true;
    $('#qr-descargar').hidden = true;
    $('#qr-sin').hidden = false;
  });
  $('#btn-otro-codigo').addEventListener('click', salir);
  $('#input-comprobante').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      comprobante = await comprimirFoto(file, 1200, 0.8);
      ssSet(claveComp, comprobante);
      $('#comp-preview').innerHTML = `<img src="${comprobante}" alt="Tu comprobante">`;
      $('.zona-texto').textContent = 'Cambiar comprobante';
      $('#btn-enviar-comp').disabled = false;
    } catch (err) {
      toast(err.message, 'mal');
    }
  });
  $('#form-comprobante').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!comprobante) return;
    const btn = $('#btn-enviar-comp');
    btn.disabled = true;
    btn.textContent = 'Enviando...';
    try {
      st.pago = await api.subirComprobante(st.codigo, comprobante);
      ssSet(claveComp, null);
      toast('¡Comprobante enviado!', 'bien');
      renderPanel();
    } catch (err) {
      $('#error-comp').textContent = err.message;
      btn.disabled = false;
      btn.textContent = 'Enviar comprobante';
    }
  });

  if (d.estado === 'pendiente') {
    vigilaPago = setInterval(async () => {
      try {
        const r = await api.entrar(st.codigo);
        if (r.pago.estado !== 'pendiente') {
          st.pago = r.pago;
          if (r.pago.estado === 'aprobado') {
            toast('¡Tu pago fue aprobado! Ahora arma tu perfil', 'bien');
            cargarLista();
          }
          renderPanel();
        }
      } catch { /* reintenta en la próxima vuelta */ }
    }, 15000);
  }
}

// ---------------------------------------------------------- lista de deseos
const MAX_LINK = 2000;

// Saca un link válido de lo que se pegó. Sirve aunque venga con texto alrededor
// ("Mira este producto https://...") o sin https://. Devuelve '' si no hay nada,
// o null si lo que hay no es un link.
export function normalizarLink(valor) {
  const v = String(valor || '').trim();
  if (!v) return '';
  let u = (v.match(/https?:\/\/[^\s<>"']+/i) || [])[0]
    || v.split(/\s+/).find((w) => /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]|$)/i.test(w));
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  u = u.replace(/[),.;!?]+$/, '');
  try {
    const url = new URL(u);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.')) return null;
    return url.href.length <= MAX_LINK ? url.href : null;
  } catch {
    return null;
  }
}
const sitioDe = (link) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return 'link'; } };

// Editor reutilizable: en el formulario guarda en memoria; en "mi zona" guarda al toque.
function editorDeseos(cont, inicial, alCambiar) {
  const deseos = (inicial || []).map((d) => ({ ...d }));
  const pintar = () => {
    cont.innerHTML = `
      <ul class="deseos-lista">
        ${deseos.length ? deseos.map((d, i) => `
          <li>
            <span class="deseo-num" aria-hidden="true">${i + 1}</span>
            <span class="deseo-texto">${esc(d.texto)}${d.link ? ` <a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">ver link</a>` : ''}</span>
            <button type="button" class="deseo-quitar" data-i="${i}" aria-label="Quitar ${esc(d.texto)}">&times;</button>
          </li>`).join('') : '<li class="deseos-vacio">Todavía no agregaste nada. Ayúdale a tu amigo secreto.</li>'}
      </ul>
      ${deseos.length < 15 ? `
      <div class="deseo-nuevo">
        <input class="deseo-input" maxlength="120" placeholder="Ej: Audífonos bluetooth" aria-label="Nuevo deseo">
        <input class="deseo-link" type="text" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false"
               maxlength="${MAX_LINK + 500}" placeholder="Pega el link (opcional)" aria-label="Link del deseo (opcional)">
        <button type="button" class="btn btn-chico btn-rojo deseo-agregar">+ Agregar</button>
      </div>
      <p class="deseo-aviso" aria-live="polite"></p>` : '<p class="nota">Llegaste al máximo de 15 deseos.</p>'}`;
    $$('.deseo-quitar', cont).forEach((b) => b.addEventListener('click', () => {
      deseos.splice(Number(b.dataset.i), 1);
      pintar();
      alCambiar(deseos);
    }));
    const aviso = (msg, mal = true) => {
      const el = $('.deseo-aviso', cont);
      if (el) { el.textContent = msg; el.classList.toggle('mal', mal); }
    };
    const campoTexto = $('.deseo-input', cont);
    const campoLink = $('.deseo-link', cont);
    // si pegan un link en el campo del nombre, se pasa solo al campo del link
    campoTexto?.addEventListener('input', () => {
      const m = campoTexto.value.match(/https?:\/\/\S+/i);
      if (m && !campoLink.value.trim()) {
        campoLink.value = m[0];
        campoTexto.value = campoTexto.value.replace(m[0], '').replace(/\s+/g, ' ').trim();
        campoLink.dispatchEvent(new Event('input'));
      }
    });
    campoLink?.addEventListener('input', () => {
      const l = normalizarLink(campoLink.value);
      if (!campoLink.value.trim()) aviso('', false);
      else if (l === null) aviso('Eso no parece un link. Cópialo desde la tienda y pégalo aquí.');
      else aviso(`Link de ${sitioDe(l)} listo. Toca "+ Agregar".`, false);
    });
    const agregar = () => {
      let texto = campoTexto.value.trim();
      const link = normalizarLink(campoLink.value);
      if (link === null) { aviso('Eso no parece un link. Cópialo desde la tienda y pégalo aquí.'); return campoLink.focus(); }
      if (!texto && !link) { aviso('Escribe qué te gustaría recibir o pega un link.'); return campoTexto.focus(); }
      if (!texto) {
        // si pegaron "Nombre del producto https://...", se usa ese nombre
        const resto = campoLink.value.replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
        texto = resto.length >= 3 ? resto : `Algo de ${sitioDe(link)}`;
      }
      deseos.push({ texto: texto.slice(0, 120), link });
      pintar();
      $('.deseo-input', cont)?.focus();
      alCambiar(deseos);
    };
    $('.deseo-agregar', cont)?.addEventListener('click', agregar);
    $$('.deseo-input, .deseo-link', cont).forEach((i) => i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); agregar(); }
    }));
  };
  pintar();
  return () => deseos;
}

function htmlDeseosLectura(deseos) {
  if (!deseos?.length) return '<p class="deseos-vacio">No puso nada en su lista. ¡Investiga!</p>';
  return `<ul class="deseos-lista lectura">${deseos.map((d, i) => `
    <li><span class="deseo-num" aria-hidden="true">${i + 1}</span>
      <span class="deseo-texto">${esc(d.texto)}${d.link ? ` <a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">ver link</a>` : ''}</span></li>`).join('')}
  </ul>`;
}

// ---------------------------------------------------------- perfil
function renderFormulario() {
  const nuevo = !st.perfil;
  const borrador = leerBorrador();
  const p = { ...(st.perfil || {}), ...(borrador || {}) };
  const cerrado = nuevo && st.estado && !st.estado.registro_abierto;
  let foto = p.foto || '';
  ssSet(SS_EDITANDO, nuevo ? null : '1');
  panel.innerHTML = `
    ${nuevo ? htmlPasos(1) : ''}
    <div class="tarjeta papel form-perfil">
      <span class="cinta" aria-hidden="true"></span>
      <h2 class="marker">${nuevo ? 'Arma tu perfil' : 'Editar mi perfil'}</h2>
      <p class="sub">${nuevo
        ? `Pago aprobado · Código <code>${esc(formatoCodigo(st.codigo))}</code> · con este código solo se puede crear <b>un</b> perfil.`
        : 'Lo que pongas aquí lo verá quien te regale. Sé específico.'}</p>
      ${cerrado ? '<p class="error">El registro ya está cerrado. Habla con el organizador.</p>' : ''}
      <form id="form-perfil" ${cerrado ? 'inert' : ''}>
        <div class="foto-campo">
          <label class="foto-selector" for="input-foto">
            <span id="foto-preview">${foto ? `<img src="${esc(foto)}" alt="">` : `<span class="foto-icono">${ICO_CAMARA}</span>`}</span>
            <span class="foto-texto">${foto ? 'Cambiar foto' : 'Sube una foto'}</span>
          </label>
          <input type="file" id="input-foto" accept="image/*" hidden>
          ${foto ? '<button type="button" class="link-suave" id="quitar-foto">Quitar foto</button>' : ''}
        </div>
        <div class="campos">
          <label>Nombre *
            <input name="nombre" required minlength="2" maxlength="50" value="${esc(p.nombre)}" placeholder="Como te conocen todos">
          </label>
          <label>Apodo
            <input name="apodo" maxlength="40" value="${esc(p.apodo)}" placeholder="Opcional">
          </label>
          <div class="ancho campo-deseos">
            <span class="etiqueta-campo">Mi lista de deseos</span>
            <span class="ayuda">Lo que te gustaría recibir. Solo la verá quien te toque en el sorteo.</span>
            <div id="editor-deseos-form"></div>
          </div>
          <label class="ancho">Otras cosas que me gustan
            <textarea name="me_gusta" maxlength="600" rows="2" placeholder="Ej: anime, café, plantas, el color verde...">${esc(p.me_gusta)}</textarea>
          </label>
          <label class="ancho">Por favor NO me regalen
            <textarea name="no_regalar" maxlength="400" rows="2" placeholder="Ej: perfumes, ropa, otro termo">${esc(p.no_regalar)}</textarea>
          </label>
          <label>Talla (si te regalan ropa)
            <input name="talla" maxlength="60" value="${esc(p.talla)}" placeholder="S / M / L, zapatos 40...">
          </label>
        </div>
        <div class="acciones">
          ${nuevo ? '<button type="button" class="btn btn-fantasma" id="btn-otro-codigo">Usar otro código</button>'
                  : '<button type="button" class="btn btn-fantasma" id="btn-cancelar">Cancelar</button>'}
          <button class="btn btn-verde" type="submit">${nuevo ? 'Crear mi perfil' : 'Guardar cambios'}</button>
        </div>
        <p class="error" id="error-perfil" role="alert"></p>
      </form>
    </div>`;

  const form = $('#form-perfil');
  const guardarBorrador = () => {
    const fd = new FormData(form);
    const b = Object.fromEntries(['nombre', 'apodo', 'me_gusta', 'no_regalar', 'talla'].map((k) => [k, fd.get(k) || '']));
    b.deseos = leerDeseos();
    if (foto.length < 350000) b.foto = foto;
    ssSet(claveBorrador(), JSON.stringify(b));
  };
  const leerDeseos = editorDeseos($('#editor-deseos-form'), p.deseos, guardarBorrador);
  form.addEventListener('input', (e) => { if (!e.target.classList.contains('deseo-input')) guardarBorrador(); });

  $('#input-foto').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      foto = await comprimirFoto(file);
      $('#foto-preview').innerHTML = `<img src="${foto}" alt="">`;
      $('.foto-texto').textContent = 'Cambiar foto';
      guardarBorrador();
    } catch (err) {
      toast(err.message, 'mal');
    }
  });
  $('#quitar-foto')?.addEventListener('click', () => {
    foto = '';
    $('#foto-preview').innerHTML = `<span class="foto-icono">${ICO_CAMARA}</span>`;
    $('#quitar-foto').remove();
    guardarBorrador();
  });
  $('#btn-otro-codigo')?.addEventListener('click', () => { ssSet(claveBorrador(), null); salir(); });
  $('#btn-cancelar')?.addEventListener('click', () => {
    st.editando = false;
    ssSet(SS_EDITANDO, null);
    ssSet(claveBorrador(), null);
    renderPanel();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const datos = Object.fromEntries(['nombre', 'apodo', 'me_gusta', 'no_regalar', 'talla'].map((k) => [k, (fd.get(k) || '').trim()]));
    datos.foto = foto;
    // si dejó algo escrito en el campo de deseo sin tocar "Agregar", también cuenta
    const pendTexto = $('.deseo-input')?.value.trim() || '';
    const pendLink = normalizarLink($('.deseo-link')?.value);
    if (pendLink === null) {
      $('#error-perfil').textContent = 'El link del deseo que dejaste escrito no es válido. Corrígelo o bórralo.';
      return;
    }
    const pendiente = pendTexto || pendLink ? [{ texto: (pendTexto || `Algo de ${sitioDe(pendLink)}`).slice(0, 120), link: pendLink }] : [];
    datos.deseos = [...leerDeseos(), ...pendiente];
    const btn = e.submitter;
    btn.disabled = true;
    try {
      st.perfil = await api.guardarPerfil(st.codigo, datos);
      st.editando = false;
      ssSet(SS_EDITANDO, null);
      ssSet(claveBorrador(), null);
      toast(nuevo ? '¡Listo! Ya estás en el sorteo' : 'Perfil actualizado', 'bien');
      renderPanel();
      cargarAmigo();
      cargarLista();
      cargarEstado();
    } catch (err) {
      $('#error-perfil').textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------------------------------------------------------- mi zona
function renderMiZona() {
  const p = st.perfil;
  panel.innerHTML = `
    <div class="mi-zona">
      <div class="tarjeta regalo-tarjeta" id="zona-regalo">${htmlRegalo()}</div>
      <section class="tarjeta papel mis-deseos">
        <span class="cinta" aria-hidden="true"></span>
        <div class="mis-deseos-titulo">
          <h2 class="marker">Mi lista de deseos</h2>
          <span class="guardado" id="estado-deseos" aria-live="polite"></span>
        </div>
        <p class="sub">Solo la verá quien te toque en el sorteo. Puedes cambiarla cuando quieras.</p>
        <div id="editor-deseos"></div>
      </section>
      <aside class="etiqueta-regalo">
        <span class="etiqueta-hoyo" aria-hidden="true"></span>
        <p class="etiqueta-para">Tu tarjeta</p>
        ${avatar(p, 'grande')}
        <h3>${esc(p.nombre)}</h3>
        ${p.apodo ? `<p class="apodo">"${esc(p.apodo)}"</p>` : ''}
        <dl>
          ${p.me_gusta ? `<dt>Me gusta</dt><dd>${esc(p.me_gusta)}</dd>` : ''}
          ${p.no_regalar ? `<dt>No me regalen</dt><dd>${esc(p.no_regalar)}</dd>` : ''}
          ${p.talla ? `<dt>Talla</dt><dd>${esc(p.talla)}</dd>` : ''}
        </dl>
        <p class="codigo-mio">Código <code>${esc(formatoCodigo(st.codigo))}</code></p>
        <div class="acciones">
          <button class="btn btn-chico btn-verde" id="btn-editar">Editar</button>
          <button class="btn btn-chico btn-fantasma" id="btn-salir">Salir</button>
        </div>
      </aside>
    </div>`;
  $('#btn-editar').addEventListener('click', () => { st.editando = true; renderPanel(); panel.scrollIntoView({ behavior: 'smooth' }); });
  $('#btn-salir').addEventListener('click', salir);

  let guardarTimer;
  editorDeseos($('#editor-deseos'), p.deseos, (deseos) => {
    const estado = $('#estado-deseos');
    estado.textContent = 'Guardando...';
    clearTimeout(guardarTimer);
    guardarTimer = setTimeout(async () => {
      try {
        st.perfil.deseos = await api.guardarDeseos(st.codigo, deseos);
        estado.textContent = 'Guardado';
      } catch (e) {
        estado.textContent = '';
        manejarError(e);
      }
    }, 400);
  });
  conectarRegalo();
  tick();
}

function htmlCaja(estado) {
  return `
    <div class="caja ${estado}" aria-hidden="true">
      <div class="caja-tapa"><i></i></div>
      <div class="caja-cuerpo"><i></i>${estado === 'cerrada' ? `<span class="candado">${ICO_CANDADO}</span>` : ''}</div>
      <div class="caja-sombra"></div>
    </div>`;
}

const claveAbierto = () => `${st.codigo}:${st.amigo?.ronda ?? 0}`;

function htmlRegalo() {
  const a = st.amigo;
  if (!a || !a.listo) {
    return `
      ${htmlCaja('cerrada')}
      <h2 class="marker">Tu amigo secreto</h2>
      <p>Está bien envuelto hasta el <b>${st.estado ? esc(fechaBonita(st.estado.revelar_en)) : 'lunes'}</b>.</p>
      <p class="mini-contador pixel">--</p>
      <p class="nota">Ni el organizador sabe quién le toca a quién.</p>`;
  }
  if (!a.amigo) {
    return `${htmlCaja('cerrada')}<h2 class="marker">Uy...</h2><p>${esc(a.mensaje || 'No tienes amigo asignado.')}</p>`;
  }
  if (lsGet(LS_ABIERTO) !== claveAbierto()) {
    return `
      ${htmlCaja('lista')}
      <h2 class="marker">¡Llegó la hora!</h2>
      <p>Tu regalo ya se puede abrir. Asegúrate de que nadie esté mirando tu pantalla.</p>
      <button class="btn btn-rojo btn-grande" id="btn-abrir">Abrir mi regalo</button>`;
  }
  return htmlAmigo(a.amigo);
}

function htmlAmigo(p) {
  return `
    <div class="revelado">
      <p class="pixel neon-amarillo">Le regalas a...</p>
      ${avatar(p, 'enorme')}
      <h2 class="nombre-amigo">${esc(p.nombre)}</h2>
      ${p.apodo ? `<p class="apodo">"${esc(p.apodo)}"</p>` : ''}
      <div class="deseos-amigo">
        <h3 class="pixel">Su lista de deseos</h3>
        ${htmlDeseosLectura(p.deseos)}
      </div>
      <dl class="detalles-amigo">
        ${p.me_gusta ? `<div><dt>También le gusta</dt><dd>${esc(p.me_gusta)}</dd></div>` : ''}
        ${p.no_regalar ? `<div><dt>No le regales</dt><dd>${esc(p.no_regalar)}</dd></div>` : ''}
        ${p.talla ? `<div><dt>Talla</dt><dd>${esc(p.talla)}</dd></div>` : ''}
      </dl>
      <p class="nota">Busca el mejor regalo para sorprenderle y llévalo el <b>${esc(EVENTO.fecha)}, ${esc(EVENTO.hora)}</b>
        a ${esc(EVENTO.lugar)}.<br>Shhh... es secreto. No le cuentes a nadie.</p>
    </div>`;
}

function conectarRegalo() {
  $('#btn-abrir')?.addEventListener('click', () => {
    const zona = $('#zona-regalo');
    const caja = $('.caja', zona);
    caja.classList.add('abriendo');
    setTimeout(() => {
      confeti(zona);
      lsSet(LS_ABIERTO, claveAbierto());
      zona.innerHTML = htmlAmigo(st.amigo.amigo);
      zona.classList.add('recien-abierto');
    }, 900);
  });
}

async function cargarAmigo() {
  if (!st.codigo || !st.perfil) return;
  try {
    st.amigo = await api.miAmigo(st.codigo);
    if (st.amigo.ahora) st.offset = Date.parse(st.amigo.ahora) - Date.now();
    if (st.amigo.listo && !yaAvisado) yaAvisado = true;
    const zona = $('#zona-regalo');
    if (zona) {
      zona.innerHTML = htmlRegalo();
      conectarRegalo();
      tick();
    }
  } catch (e) {
    manejarError(e);
  }
}

// ======================================================= PARTICIPANTES (solo nombre y foto)
async function cargarLista() {
  if (!st.codigo) return;
  try {
    st.lista = await api.participantes(st.codigo);
    renderLista();
  } catch { /* nada */ }
}

// El día y la hora se ven siempre; la dirección exacta solo la ven los confirmados.
function pintarEvento() {
  const confirmado = st.pago?.estado === 'aprobado';
  $('#evento-lugar').innerHTML = confirmado
    ? `<b>${esc(EVENTO.lugar)}</b><br>${esc(EVENTO.direccion)}
       <a class="evento-mapa" href="${EVENTO.mapa}" target="_blank" rel="noopener">Ver en el mapa</a>`
    : `<b>${esc(EVENTO.lugar)}</b><br><span class="evento-oculto">La dirección exacta aparece cuando tu pago esté confirmado.</span>`;
}

function renderLista() {
  const sec = $('#seccion-participantes');
  sec.hidden = false;
  $('#total-participantes').textContent = st.lista.length;
  $('#lista-participantes').innerHTML = st.lista.length ? st.lista.map((p, i) => `
    <figure class="polaroid" style="--giro:${((i * 37) % 9) - 4}deg">
      <span class="pinza" aria-hidden="true"></span>
      ${avatar(p)}
      <figcaption class="polaroid-nombre">${esc(p.nombre)}${p.id === st.perfil?.id ? ' <small>(tú)</small>' : ''}</figcaption>
    </figure>`).join('') : '<p class="seccion-desc">Todavía nadie armó su perfil. ¡Sé el primero!</p>';
}

// ======================================================= INICIO
async function iniciar() {
  nieve($('#nieve'));
  if (DEMO) $('#demo-aviso').hidden = false;
  const params = new URLSearchParams(location.search);
  // si ya viste el video, al recargar sigues donde estabas
  const yaVisto = lsGet(LS_INTRO) === '1' || params.has('sinvideo');
  if (yaVisto) terminarIntro(false);
  st.editando = ssGet(SS_EDITANDO) === '1';
  await cargarEstado();
  setInterval(tick, 1000);
  setInterval(cargarEstado, 5 * 60 * 1000);
  // la lista de los que ya están se actualiza sola (si ya estás confirmado)
  setInterval(() => { if (st.pago?.estado === 'aprobado' && !document.hidden) cargarLista(); }, 60 * 1000);
  // Por seguridad, un código en el enlace (?codigo=...) se IGNORA: nadie entra a una
  // cuenta solo por abrir un link. Se entra escribiendo el código, y ese celular lo recuerda.
  if (params.has('codigo')) history.replaceState(null, '', location.pathname);
  const guardado = lsGet(LS_CODIGO);
  if (guardado) {
    try {
      await entrar(guardado);
    } catch {
      salir();
    }
  } else {
    renderPanel();
  }
  if (yaVisto) setTimeout(restaurarScroll, 150);
}

iniciar();
