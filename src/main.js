import { api, DEMO } from './api.js';
import { $, $$, esc, fechaBonita, toast, comprimirFoto, avatar, nieve, confeti } from './util.js';

const LS_CODIGO = 'foraneada_codigo';
const LS_ABIERTO = 'foraneada_regalo_abierto';

const st = {
  estado: null,
  offset: 0,       // diferencia entre la hora del servidor y la del celular
  codigo: null,
  perfil: null,
  amigo: null,     // respuesta de mi_amigo
  lista: [],
  editando: false,
};

const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* nada */ } };
const ahora = () => Date.now() + st.offset;
const revelado = () => st.estado && ahora() >= Date.parse(st.estado.revelar_en);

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
    if (st.estado.monto_regalo) {
      $('#info-monto').innerHTML = `Monto sugerido del regalo: <b>${esc(st.estado.monto_regalo)}</b> ¡No te pases ni te quedes corto!`;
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
  if (!st.codigo) return renderLogin();
  if (!st.perfil || st.editando) return renderFormulario();
  return renderMiZona();
}

function renderLogin() {
  panel.innerHTML = `
    <div class="tarjeta ticket entrar">
      <div class="ticket-lado" aria-hidden="true"><span>ADMIT ONE</span></div>
      <div class="ticket-cuerpo">
        <h2 class="marker">¿Tienes tu código?</h2>
        <p>El organizador te pasó un código de 6 letras. Con él armas tu perfil
        (<b>uno solo por código</b>) y el lunes descubres a quién le regalas.</p>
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
  st.perfil = r.perfil;
  lsSet(LS_CODIGO, r.codigo);
  renderPanel();
  if (st.perfil) {
    cargarAmigo();
    cargarLista();
  } else if (st.estado && !st.estado.registro_abierto) {
    toast('El registro está cerrado, pero si ya tenías perfil puedes entrar.');
  }
}

function salir() {
  st.codigo = st.perfil = st.amigo = null;
  st.lista = [];
  lsSet(LS_CODIGO, null);
  $('#seccion-participantes').hidden = true;
  renderPanel();
}

function renderFormulario() {
  const p = st.perfil || {};
  const nuevo = !st.perfil;
  const cerrado = nuevo && st.estado && !st.estado.registro_abierto;
  let foto = p.foto || '';
  panel.innerHTML = `
    <div class="tarjeta papel form-perfil">
      <span class="cinta" aria-hidden="true"></span>
      <h2 class="marker">${nuevo ? 'Arma tu perfil' : 'Editar mi perfil'}</h2>
      <p class="sub">${nuevo
        ? `Código <code>${esc(st.codigo)}</code> · con este código solo se puede crear <b>un</b> perfil.`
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
          <label class="ancho">Me gusta / me sirve
            <textarea name="me_gusta" maxlength="600" rows="3" placeholder="Ej: chocolates, libros de terror, cosas de anime, plantas...">${esc(p.me_gusta)}</textarea>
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

function renderMiZona() {
  const p = st.perfil;
  panel.innerHTML = `
    <div class="mi-zona">
      <div class="tarjeta regalo-tarjeta" id="zona-regalo">${htmlRegalo()}</div>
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
      <dl class="detalles-amigo">
        <div><dt>Le gusta</dt><dd>${esc(p.me_gusta) || '<i>No puso nada. ¡Investiga! 🕵️</i>'}</dd></div>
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
  $('#lista-participantes').innerHTML = st.lista.map((p, i) => `
    <button class="polaroid" data-i="${i}" style="--giro:${((i * 37) % 9) - 4}deg">
      <span class="pinza" aria-hidden="true"></span>
      ${avatar(p)}
      <span class="polaroid-nombre">${esc(p.apodo || p.nombre)}${p.id === st.perfil?.id ? ' <small>(tú)</small>' : ''}</span>
    </button>`).join('');
  $$('.polaroid').forEach((b) => b.addEventListener('click', () => abrirModal(st.lista[b.dataset.i])));
}

function abrirModal(p) {
  $('#modal-contenido').innerHTML = `
    <div class="modal-perfil">
      ${avatar(p, 'grande')}
      <h3>${esc(p.nombre)}</h3>
      ${p.apodo ? `<p class="apodo">"${esc(p.apodo)}"</p>` : ''}
      <dl>
        <dt>Le gusta</dt><dd>${esc(p.me_gusta) || '<i>Todavía no puso nada</i>'}</dd>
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
