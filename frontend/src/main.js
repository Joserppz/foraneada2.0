import { api, DEMO } from './api.js';
import { $, $$, esc, fechaBonita, toast, comprimirFoto, avatar, nieve, confeti } from './util.js';

const LS_CODIGO = 'foraneada_codigo';
const LS_ABIERTO = 'foraneada_regalo_abierto';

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

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* nada */ } };
const ahora = () => Date.now() + st.offset;
const revelado = () => st.estado && ahora() >= Date.parse(st.estado.revelar_en);
const montoEntrada = () => st.estado?.monto_entrada || 'Bs 30';

// ======================================================= INTRO
const intro = $('#intro');
const video = $('#video');
const videoFondo = $('#video-fondo');
const app = $('#app');

function reproducirIntro() {
  $('#intro-velo').classList.add('oculto');
  $('#intro-controles').hidden = false;
  video.currentTime = 0;
  videoFondo.currentTime = 0;
  video.muted = false;
  $('#btn-sonido').textContent = '🔊';
  video.play().catch(() => { video.muted = true; video.play(); $('#btn-sonido').textContent = '🔇'; });
  videoFondo.play().catch(() => {});
}

function terminarIntro() {
  video.pause();
  videoFondo.pause();
  intro.classList.add('saliendo');
  app.hidden = false;
  requestAnimationFrame(() => app.classList.add('visible'));
  setTimeout(() => {
    intro.hidden = true;
    intro.classList.remove('saliendo');
  }, 900);
  window.scrollTo({ top: 0 });
}

function volverAVerIntro() {
  intro.hidden = false;
  app.classList.remove('visible');
  setTimeout(() => { app.hidden = true; }, 300);
  reproducirIntro();
}

$('#btn-play').addEventListener('click', reproducirIntro);
$('#btn-entrar-directo').addEventListener('click', terminarIntro);
$('#btn-saltar').addEventListener('click', terminarIntro);
$('#btn-ver-video').addEventListener('click', volverAVerIntro);
$('#btn-sonido').addEventListener('click', () => {
  video.muted = !video.muted;
  $('#btn-sonido').textContent = video.muted ? '🔇' : '🔊';
  $('#btn-sonido').setAttribute('aria-label', video.muted ? 'Activar sonido' : 'Silenciar');
});
video.addEventListener('ended', terminarIntro);
video.addEventListener('timeupdate', () => {
  if (video.duration) $('#intro-barra').style.width = `${(video.currentTime / video.duration) * 100}%`;
  if (Math.abs(videoFondo.currentTime - video.currentTime) > 0.3) videoFondo.currentTime = video.currentTime;
});
addEventListener('keydown', (e) => {
  if (!intro.hidden && e.key === 'Escape') terminarIntro();
});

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
    $('#contador-nota').innerHTML = '¡Ya puedes ver a tu amigo secreto! 🎉';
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
    if (st.estado.monto_regalo) {
      $('#info-monto').innerHTML = `Regalo de <b>${esc(st.estado.monto_regalo)}</b> aprox. ¡Ni más ni menos!`;
    }
    if (st.estado.fecha_evento) {
      $('#info-fecha').hidden = false;
      $('#info-fecha').innerHTML = `📍 ${esc(st.estado.fecha_evento)}`;
    }
    tick();
  } catch (e) {
    $('#contador-nota').textContent = e.message;
  }
}

// ======================================================= PANEL
const panel = $('#panel');

function renderPanel() {
  clearInterval(vigilaPago);
  if (!st.codigo) return renderLogin();
  if (!st.perfil && st.pago?.estado !== 'aprobado') return renderPago();
  if (!st.perfil || st.editando) return renderFormulario();
  return renderMiZona();
}

function htmlPasos(actual) {
  const pasos = ['Pago', 'Tu perfil', 'Sorteo'];
  return `<ol class="pasos" aria-label="Pasos">${pasos.map((p, i) => `
    <li class="${i < actual ? 'hecho' : i === actual ? 'actual' : ''}" ${i === actual ? 'aria-current="step"' : ''}>
      <span>${i < actual ? '✓' : i + 1}</span>${p}
    </li>`).join('')}</ol>`;
}

function renderLogin() {
  panel.innerHTML = `
    <div class="tarjeta ticket entrar">
      <div class="ticket-lado" aria-hidden="true"><span>ADMIT ONE</span></div>
      <div class="ticket-cuerpo">
        <h2 class="marker">¿Tienes tu código?</h2>
        <p>El organizador te pasó un código de 6 letras. Con él pagas tu entrada,
        armas tu perfil (<b>uno solo por código</b>) y el lunes descubres a quién le regalas.</p>
        <form id="form-codigo" class="form-codigo" autocomplete="off">
          <label class="sr-only" for="input-codigo">Tu código</label>
          <input id="input-codigo" maxlength="9" inputmode="text" autocapitalize="characters"
                 spellcheck="false" placeholder="ABC123" required>
          <button class="btn btn-rojo" type="submit">Entrar</button>
        </form>
        <p class="error" id="error-codigo" role="alert"></p>
      </div>
    </div>`;
  const input = $('#input-codigo');
  input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('#form-codigo').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('#form-codigo button');
    btn.disabled = true;
    btn.textContent = '...';
    try {
      await entrar(input.value);
    } catch (err) {
      $('#error-codigo').textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  });
}

async function entrar(codigo) {
  const r = await api.entrar(codigo);
  if (!r.ok) {
    if (st.codigo) salir(); // el código guardado ya no existe
    throw new Error(r.error);
  }
  st.codigo = r.codigo;
  st.pago = r.pago;
  st.perfil = r.perfil;
  lsSet(LS_CODIGO, r.codigo);
  renderPanel();
  if (st.pago?.estado === 'aprobado') cargarLista();
  if (st.perfil) cargarAmigo();
}

function salir() {
  clearInterval(vigilaPago);
  st.codigo = st.perfil = st.amigo = st.pago = null;
  st.lista = [];
  lsSet(LS_CODIGO, null);
  $('#seccion-participantes').hidden = true;
  renderPanel();
}

// ---------------------------------------------------------- pago
async function renderPago() {
  panel.innerHTML = `<div class="tarjeta papel cargando">Cargando...</div>`;
  let d;
  try {
    d = await api.datosPago(st.codigo);
  } catch (e) {
    panel.innerHTML = `<div class="tarjeta papel"><p class="error">${esc(e.message)}</p></div>`;
    return;
  }
  st.pago = { estado: d.estado, nota: d.nota };
  const qr = d.qr || '/img/qr-pago.jpg';
  let comprobante = '';

  const aviso = {
    sin: '',
    pendiente: `<div class="aviso aviso-amarillo"><b>⏳ Comprobante enviado.</b> El organizador lo está revisando.
      Esta página se actualiza sola apenas lo apruebe.</div>`,
    rechazado: `<div class="aviso aviso-rojo"><b>✕ Tu comprobante fue rechazado.</b>
      ${d.nota ? `Motivo: “${esc(d.nota)}”.` : ''} Revisa y vuelve a subirlo.</div>`,
  }[d.estado] || '';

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
          <figcaption id="qr-sin" hidden>El organizador todavía no subió el QR. Vuelve en un rato 🙏</figcaption>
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
              <span id="comp-preview">${d.comprobante
                ? `<img src="${esc(d.comprobante)}" alt="Tu comprobante">`
                : '<span class="zona-icono" aria-hidden="true">🧾</span>'}</span>
              <span class="zona-texto">${d.comprobante ? 'Cambiar comprobante' : 'Toca para subir tu comprobante'}</span>
            </label>
            <input type="file" id="input-comprobante" accept="image/*" hidden>
            <button class="btn btn-verde" type="submit" id="btn-enviar-comp" disabled>Enviar comprobante</button>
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
      toast('¡Comprobante enviado! 🙌', 'bien');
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
        if (r.ok && r.pago.estado !== 'pendiente') {
          st.pago = r.pago;
          if (r.pago.estado === 'aprobado') {
            toast('¡Tu pago fue aprobado! Ahora arma tu perfil 🎄', 'bien');
            cargarLista();
          }
          renderPanel();
        }
      } catch { /* reintenta en la próxima vuelta */ }
    }, 15000);
  }
}

// ---------------------------------------------------------- lista de deseos
// Editor reutilizable: en el formulario guarda en memoria; en "mi zona" guarda al toque.
function editorDeseos(cont, inicial, alCambiar) {
  let deseos = (inicial || []).map((d) => ({ ...d }));
  const pintar = () => {
    cont.innerHTML = `
      <ul class="deseos-lista">
        ${deseos.length ? deseos.map((d, i) => `
          <li>
            <span class="deseo-num" aria-hidden="true">${i + 1}</span>
            <span class="deseo-texto">${esc(d.texto)}${d.link ? ` <a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">ver ↗</a>` : ''}</span>
            <button type="button" class="deseo-quitar" data-i="${i}" aria-label="Quitar ${esc(d.texto)}">✕</button>
          </li>`).join('') : '<li class="deseos-vacio">Todavía no agregaste nada. ¡Ayúdale a tu amigo secreto! 🙏</li>'}
      </ul>
      ${deseos.length < 15 ? `
      <div class="deseo-nuevo">
        <input class="deseo-input" maxlength="120" placeholder="Ej: Audífonos bluetooth" aria-label="Nuevo deseo">
        <input class="deseo-link" maxlength="400" inputmode="url" placeholder="Link (opcional)" aria-label="Link del deseo (opcional)">
        <button type="button" class="btn btn-chico btn-rojo deseo-agregar">+ Agregar</button>
      </div>` : '<p class="nota">Llegaste al máximo de 15 deseos.</p>'}`;
    $$('.deseo-quitar', cont).forEach((b) => b.addEventListener('click', () => {
      deseos.splice(Number(b.dataset.i), 1);
      pintar();
      alCambiar(deseos);
    }));
    const agregar = () => {
      const texto = $('.deseo-input', cont).value.trim();
      let link = $('.deseo-link', cont).value.trim();
      if (!texto) return $('.deseo-input', cont).focus();
      if (link && !/^https?:\/\//i.test(link)) link = `https://${link}`;
      deseos.push({ texto, link });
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
  if (!deseos?.length) return '<p class="deseos-vacio">No puso nada en su lista. ¡Investiga! 🕵️</p>';
  return `<ul class="deseos-lista lectura">${deseos.map((d, i) => `
    <li><span class="deseo-num" aria-hidden="true">${i + 1}</span>
      <span class="deseo-texto">${esc(d.texto)}${d.link ? ` <a href="${esc(d.link)}" target="_blank" rel="noopener noreferrer">ver ↗</a>` : ''}</span></li>`).join('')}
  </ul>`;
}

// ---------------------------------------------------------- perfil
function renderFormulario() {
  const p = st.perfil || {};
  const nuevo = !st.perfil;
  const cerrado = nuevo && st.estado && !st.estado.registro_abierto;
  let foto = p.foto || '';
  panel.innerHTML = `
    ${nuevo ? htmlPasos(1) : ''}
    <div class="tarjeta papel form-perfil">
      <span class="cinta" aria-hidden="true"></span>
      <h2 class="marker">${nuevo ? 'Arma tu perfil' : 'Editar mi perfil'}</h2>
      <p class="sub">${nuevo
        ? `✅ Pago aprobado · Código <code>${esc(st.codigo)}</code> · con este código solo se puede crear <b>un</b> perfil.`
        : 'Lo que pongas aquí lo verá quien te regale. Sé específico 😉'}</p>
      ${cerrado ? '<p class="error">El registro ya está cerrado. Habla con el organizador.</p>' : ''}
      <form id="form-perfil" ${cerrado ? 'inert' : ''}>
        <div class="foto-campo">
          <label class="foto-selector" for="input-foto">
            <span id="foto-preview">${foto ? `<img src="${esc(foto)}" alt="">` : '<span class="foto-icono" aria-hidden="true">📷</span>'}</span>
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
            <span class="etiqueta-campo">🎁 Mi lista de deseos</span>
            <span class="ayuda">Lo que te gustaría recibir. Esto es lo que verá quien te regale.</span>
            <div id="editor-deseos-form"></div>
          </div>
          <label class="ancho">Otras cosas que me gustan
            <textarea name="me_gusta" maxlength="600" rows="2" placeholder="Ej: anime, café, plantas, el color verde...">${esc(p.me_gusta)}</textarea>
          </label>
          <label class="ancho">Por favor NO me regalen
            <textarea name="no_regalar" maxlength="400" rows="2" placeholder="Ej: perfumes, ropa, otro termo 😅">${esc(p.no_regalar)}</textarea>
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

  const leerDeseos = editorDeseos($('#editor-deseos-form'), p.deseos, () => {});

  $('#input-foto').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      foto = await comprimirFoto(file);
      $('#foto-preview').innerHTML = `<img src="${foto}" alt="">`;
      $('.foto-texto').textContent = 'Cambiar foto';
    } catch (err) {
      toast(err.message, 'mal');
    }
  });
  $('#quitar-foto')?.addEventListener('click', () => {
    foto = '';
    $('#foto-preview').innerHTML = '<span class="foto-icono" aria-hidden="true">📷</span>';
    $('#quitar-foto').remove();
  });
  $('#btn-otro-codigo')?.addEventListener('click', salir);
  $('#btn-cancelar')?.addEventListener('click', () => { st.editando = false; renderPanel(); });

  $('#form-perfil').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const datos = Object.fromEntries(['nombre', 'apodo', 'me_gusta', 'no_regalar', 'talla'].map((k) => [k, (fd.get(k) || '').trim()]));
    datos.foto = foto;
    // si dejó algo escrito en el campo de deseo sin tocar "Agregar", también cuenta
    const pendiente = $('.deseo-input')?.value.trim();
    datos.deseos = [...leerDeseos(), ...(pendiente ? [{ texto: pendiente, link: $('.deseo-link').value.trim() }] : [])];
    const btn = e.submitter;
    btn.disabled = true;
    try {
      st.perfil = await api.guardarPerfil(st.codigo, datos);
      st.editando = false;
      toast(nuevo ? '¡Listo! Ya estás en el sorteo 🎄' : 'Perfil actualizado', 'bien');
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
        <p class="sub">Quien te toque verá esta lista. Puedes cambiarla cuando quieras.</p>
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
        estado.textContent = '✓ Guardado';
        const yo = st.lista.find((x) => x.id === st.perfil.id);
        if (yo) yo.deseos = st.perfil.deseos;
      } catch (e) {
        estado.textContent = '';
        toast(e.message, 'mal');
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
      <div class="caja-cuerpo"><i></i>${estado === 'cerrada' ? '<span class="candado">🔒</span>' : ''}</div>
      <div class="caja-sombra"></div>
    </div>`;
}

function htmlRegalo() {
  const a = st.amigo;
  if (!a || !a.listo) {
    return `
      ${htmlCaja('cerrada')}
      <h2 class="marker">Tu amigo secreto</h2>
      <p>Está bien envuelto hasta el <b>${st.estado ? esc(fechaBonita(st.estado.revelar_en)) : 'lunes'}</b>.</p>
      <p class="mini-contador pixel">--</p>
      <p class="nota">Ni el organizador sabe quién le toca a quién 🤫</p>`;
  }
  if (!a.amigo) {
    return `${htmlCaja('cerrada')}<h2 class="marker">Uy...</h2><p>${esc(a.mensaje || 'No tienes amigo asignado.')}</p>`;
  }
  if (lsGet(LS_ABIERTO) !== st.codigo) {
    return `
      ${htmlCaja('lista')}
      <h2 class="marker">¡Llegó la hora!</h2>
      <p>Tu regalo ya se puede abrir. Asegúrate de que nadie esté mirando tu pantalla 👀</p>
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
      ${st.estado?.monto_regalo ? `<p class="nota">Monto sugerido: <b>${esc(st.estado.monto_regalo)}</b></p>` : ''}
      <p class="nota">Shhh... es secreto. No le cuentes a nadie 🤐</p>
    </div>`;
}

function conectarRegalo() {
  $('#btn-abrir')?.addEventListener('click', () => {
    const zona = $('#zona-regalo');
    const caja = $('.caja', zona);
    caja.classList.add('abriendo');
    setTimeout(() => {
      confeti(zona);
      lsSet(LS_ABIERTO, st.codigo);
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
    toast(e.message, 'mal');
  }
}

// ======================================================= PARTICIPANTES
async function cargarLista() {
  if (!st.codigo) return;
  try {
    st.lista = await api.participantes(st.codigo);
    renderLista();
  } catch { /* nada */ }
}

function renderLista() {
  const sec = $('#seccion-participantes');
  sec.hidden = false;
  $('#total-participantes').textContent = st.lista.length;
  $('#lista-participantes').innerHTML = st.lista.length ? st.lista.map((p, i) => `
    <button class="polaroid" data-i="${i}" style="--giro:${((i * 37) % 9) - 4}deg">
      <span class="pinza" aria-hidden="true"></span>
      ${avatar(p)}
      <span class="polaroid-nombre">${esc(p.apodo || p.nombre)}${p.id === st.perfil?.id ? ' <small>(tú)</small>' : ''}</span>
    </button>`).join('') : '<p class="seccion-desc">Todavía nadie armó su perfil. ¡Sé el primero!</p>';
  $$('.polaroid').forEach((b) => b.addEventListener('click', () => abrirModal(st.lista[b.dataset.i])));
}

function abrirModal(p) {
  $('#modal-contenido').innerHTML = `
    <div class="modal-perfil">
      ${avatar(p, 'grande')}
      <h3>${esc(p.nombre)}</h3>
      ${p.apodo ? `<p class="apodo">"${esc(p.apodo)}"</p>` : ''}
      <h4 class="modal-sub">Lista de deseos</h4>
      ${htmlDeseosLectura(p.deseos)}
      <dl>
        ${p.me_gusta ? `<dt>También le gusta</dt><dd>${esc(p.me_gusta)}</dd>` : ''}
        ${p.no_regalar ? `<dt>No le regales</dt><dd>${esc(p.no_regalar)}</dd>` : ''}
        ${p.talla ? `<dt>Talla</dt><dd>${esc(p.talla)}</dd>` : ''}
      </dl>
    </div>`;
  $('#modal').showModal();
}
$('#modal').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ======================================================= INICIO
async function iniciar() {
  nieve($('#nieve'));
  if (DEMO) $('#demo-aviso').hidden = false;
  if (new URLSearchParams(location.search).has('sinvideo')) terminarIntro();
  await cargarEstado();
  setInterval(tick, 1000);
  setInterval(cargarEstado, 5 * 60 * 1000);
  // ?codigo=ABC123 en el enlace entra directo (útil para mandarlo por WhatsApp)
  const delLink = new URLSearchParams(location.search).get('codigo');
  const guardado = delLink || lsGet(LS_CODIGO);
  if (guardado) {
    try { await entrar(guardado); } catch { renderPanel(); }
    if (delLink) history.replaceState(null, '', location.pathname);
  } else {
    renderPanel();
  }
}

iniciar();
