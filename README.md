# 🎁 La Foraneada 2.0 · Amigo Secreto

Página para el intercambio de regalos de **La Foraneada 2.0 – Evento de Navidad**.

- Al entrar se ve el **video de Papá Noel** (con nieve y luces) y luego pasa a la página.
- Cada persona entra con un **código que le pasa el organizador**. **Un código = un solo perfil.**
- Lo primero que ve es el **QR para pagar la entrada (Bs 30)** y sube su **comprobante**.
  El organizador lo revisa en `/admin` y recién al **aprobarlo** la persona puede registrarse.
- Cada uno arma su perfil: foto, nombre, apodo, **lista de deseos** (con links opcionales),
  qué más le gusta, qué NO le regalen y talla. La lista se puede cambiar cuando quieran.
- Un **contador** muestra cuánto falta para el **lunes 30 de noviembre a las 00:00 (hora Bolivia)**.
- A esa hora cada uno abre su regalo y ve **solo a quién le toca**, con **su lista de deseos**.
- El sorteo lo hace el **servidor** y forma un solo círculo: nadie se saca a sí mismo.
  Cambiar la hora del celular no sirve de nada, y **ni el organizador puede ver quién le toca a quién**.

## 🧱 Qué se usa

| Parte | Herramienta | Costo |
|---|---|---|
| Front (la página) | HTML + CSS + JS con [Vite](https://vitejs.dev), sin frameworks | — |
| Hosting de la página | [Vercel](https://vercel.com) | Gratis |
| Back (base de datos + lógica) | [Supabase](https://supabase.com) (Postgres + funciones SQL) | Gratis |

No hace falta un servidor aparte (Render, etc.). Toda la lógica está en
`backend/schema.sql`: son funciones que corren dentro de la base de datos.
Las tablas están en un esquema privado, así que nadie puede leerlas directamente,
ni siquiera con la clave pública. Así es más rápido y además Supabase no "se duerme"
como Render gratis, que tarda unos 50 s en despertar.

```
frontend/                → la página (se publica en Vercel)
  index.html             → página principal (video + app)
  admin.html             → panel del organizador  (/admin)
  src/main.js            → lógica de la página
  src/admin.js           → lógica del panel
  src/api.js             → llamadas al backend (Supabase)
  src/mock.js            → "modo demo" (si no hay Supabase configurado)
  src/styles.css         → diseño (colores y letras del póster)
  public/video/          → video de Papá Noel
  public/img/            → fondo, póster y logos de auspiciadores

backend/                 → la base de datos y la lógica (se corre en Supabase)
  schema.sql             → tablas, sorteo, permisos y todas las funciones

video-papa-noel/         → script que generó el disfraz del video (no se publica)
```

---

## 🚀 Ponerlo en línea (unos 10 minutos)

### 1. Supabase (back)

1. Crea una cuenta en <https://supabase.com> → **New project** (región: *South America (São Paulo)*).
2. Abre `backend/schema.sql` y **cambia `CAMBIA_ESTA_CLAVE`** por tu clave de admin.
3. En Supabase ve a **SQL Editor → New query**, pega todo el archivo y dale **Run**.
4. Ve a **Project Settings → API** y copia:
   - **Project URL** → `https://xxxx.supabase.co`
   - **anon / publishable key**

### 2. Vercel (front)

1. Sube este repo a GitHub (ya está).
2. En <https://vercel.com> → **Add New → Project** → elige el repo.
3. En **Root Directory** dale **Edit** y elige la carpeta **`frontend`** (importante).
   Vercel detecta Vite solo (build `npm run build`, output `dist`).
4. En **Environment Variables** agrega:
   - `VITE_SUPABASE_URL` = tu Project URL
   - `VITE_SUPABASE_ANON_KEY` = tu anon/publishable key
5. **Deploy** ✅

> Si cambias las variables después, haz **Redeploy**, porque Vite las mete al compilar.

### 3. Crear los códigos

1. Entra a `https://tu-pagina.vercel.app/admin` con tu clave.
2. En **Crear códigos** escribe un nombre por línea (las 15 personas) → **Generar códigos**.
3. En **Ajustes** sube **tu QR de pago**, pon el costo de la entrada (Bs 30) y, si quieres,
   instrucciones (banco, a nombre de quién, etc.). Toca **Guardar ajustes**.
4. A cada uno mándale su código con el botón **WhatsApp**. El mensaje ya lleva un link
   que entra directo con su código y explica los pasos.
5. Cuando alguien sube su comprobante aparece en **Pagos por revisar**: ábrelo, revisa que
   el depósito te llegó y toca **Aprobar** (o **Rechazar** con un motivo que la persona verá).
   Si alguien te paga en efectivo, usa **💵 Pagó** en su fila.
6. En **Ajustes** también puedes cambiar la hora de revelación, el monto del regalo y la fecha/lugar.

Si se suma alguien más, solo crea otro código. Cuando llegue la hora (o si das **Sortear ahora**),
el registro se cierra solo.

---

## 💻 Probarlo en tu compu

```bash
cd frontend
```

```bash
npm install
```

```bash
npm run dev
```

Sin archivo `.env` funciona en **modo demo**: todo se guarda en tu navegador.
Usa el código `DEMO01`: sube cualquier imagen como comprobante y apruébalo en
`/admin.html` (clave `admin`). El QR de la demo es de ejemplo.

Para conectarlo a Supabase en local, copia `frontend/.env.example` como `frontend/.env` y llena los datos.

Atajo útil: `/?sinvideo` salta el video (para pruebas).

---

## 🎅 El video

`frontend/public/video/foraneada-santa.mp4` se generó desde el video original con
`video-papa-noel/video/santa.py`, que usa MediaPipe para detectar la cara y la ropa en cada cuadro:

- gorro, bigote y barba que siguen la cara (la barba se mueve con la boca),
- polera convertida en traje rojo de terciopelo con franja de piel blanca,
- nieve, guirnalda de luces, tono cálido y viñeta.

Para regenerarlo (necesita Python 3, ffmpeg y los modelos de MediaPipe en `video-papa-noel/models/`):

```bash
pip install mediapipe opencv-python-headless numpy
```

```bash
python video-papa-noel/video/santa.py video_original.mp4 frontend/public/video/foraneada-santa.mp4
```

Los modelos se descargan de:
- `face_landmarker.task` → https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
- `selfie_multiclass.tflite` → https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite
