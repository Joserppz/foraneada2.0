# La Foraneada 2.0 · Amigo Secreto

Página para el intercambio de regalos de **La Foraneada 2.0 – Evento de Navidad**.

- La primera vez se ve el **video de Papá Noel** (con nieve y luces). Al recargar, la página
  sigue donde estabas (no repite el video, ni pierde lo que estabas escribiendo).
- Cada persona pide su **código** al organizador (hay un botón de WhatsApp que manda el mensaje solo).
  Los códigos son de 8 caracteres al azar (`ABCD-2345`): imposibles de adivinar, y además
  se bloquea a quien haga muchos intentos fallidos.
- Lo primero que ve es el **QR para pagar la entrada (Bs 30)** y sube su **comprobante**.
  El organizador lo revisa en `/admin` y recién al **aprobarlo** la persona puede registrarse.
- Cada uno arma **un solo perfil por código**: foto, nombre, apodo, **lista de deseos** (con links
  opcionales), qué más le gusta, qué NO le regalen y talla. Si ya tienes perfil y entras con
  el mismo código (desde cualquier celular), vas directo a tu cuenta: nunca se crea otro perfil.
- En "Los que ya están" solo se ve **nombre y foto**. La lista de deseos solo la ve quien te toca.
- Un **contador** muestra cuánto falta para el **lunes 30 de noviembre a las 00:00 (hora Bolivia)**.
- A esa hora cada uno abre su regalo y ve **solo a quién le toca**, con **su lista de deseos**.
- El sorteo lo hace el **servidor** como una **ronda al azar**: mezcla a todos en un orden
  aleatorio (no importa el orden de registro) y cada uno le regala al siguiente. Nadie se saca
  a sí mismo y nunca quedan dos regalándose entre ellos. Cambiar la hora del
  celular no sirve de nada, y **ni el organizador puede ver quién le toca a quién**.
- El organizador puede **reiniciar el sorteo** en cualquier momento, incluso después de revelarlo.

## Qué se usa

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

## Ponerlo en línea (unos 10 minutos)

### 1. Supabase (back)

1. Crea una cuenta en <https://supabase.com> → **New project** (región: *South America (São Paulo)*).
2. En Supabase ve a **SQL Editor → New query**, pega todo `backend/schema.sql` y dale **Run**.
3. Abre **otra** consulta nueva y guarda tu código secreto de admin (8 números):
   ```sql
   select privado.configurar_admin('TU_CODIGO');
   ```
   El repo es público: **nunca** escribas tu código en un archivo del repo.
   Esa línea solo se corre en Supabase. Si un día lo quieres cambiar, vuelve a correrla.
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
5. **Deploy** 

> Si cambias las variables después, haz **Redeploy**, porque Vite las mete al compilar.

### 3. Crear los códigos

1. El acceso al panel está **escondido**: en cualquier pantalla de la página escribe tu código
   secreto (con el teclado, o dentro de cualquier campo en el celular) y se abre el panel.
   El código NO está en la página: se comprueba en el servidor, así que nadie lo puede leer
   mirando el código fuente. También puedes ir directo a `https://tu-pagina.vercel.app/admin` y
   escribirlo ahí. La sesión dura 14 días en ese navegador.
2. En **Crear códigos** escribe un nombre por línea (las 15 personas) → **Generar códigos**.
3. Tu QR ya viene puesto (`frontend/public/img/qr-pago.png`). Si cambia, súbelo en
   **Ajustes → Subir QR**. Ahí también pones el costo (Bs 30) e instrucciones opcionales.
4. A cada uno mándale su código con el botón **WhatsApp**. El mensaje lleva el link de la página
   y el código aparte: abrir el link **no** entra a ninguna cuenta, hay que escribir el código.
   Cada celular recuerda la sesión después de la primera vez.
5. Cuando alguien sube su comprobante aparece en **Pagos por revisar**: ábrelo, revisa que
   el depósito te llegó y toca **Aprobar** (o **Rechazar** con un motivo que la persona verá).
   Si alguien te paga en efectivo, usa **Pagó en efectivo** en su fila.
6. En **Ajustes** también puedes cambiar la hora de revelación (por si hay que probar algo).

La fecha y el lugar del intercambio son fijos y están en `frontend/src/api.js` (`EVENTO`).
La dirección exacta solo la ven los que ya tienen el pago confirmado.

El número de WhatsApp para pedir códigos está en `frontend/src/api.js` (`WHATSAPP_ORGANIZADOR`).

Si se suma alguien más, solo crea otro código. Cuando llegue la hora (o si das **Sortear ahora**),
el registro se cierra solo.

---

## Empezar desde cero (antes de mandar el link oficial)

En Supabase → **SQL Editor** → pega `backend/reiniciar.sql` → **Run**. Borra los códigos,
pagos, perfiles y el sorteo de prueba; mantiene tu código de admin y tu QR, y vuelve a dejar la
revelación el lunes 30 de noviembre a las 00:00.

## Seguridad

- Las tablas están en un esquema privado con RLS: con las llaves públicas no se pueden leer.
- Nadie puede ver a quién le tocó a otro: el servidor solo te devuelve **tu** amigo secreto,
  y solo después de la hora de revelar.
- El panel de admin no guarda el sorteo y **oculta el código** de quien ya armó su perfil,
  así que ni el organizador puede entrar como otra persona desde la página.
- Los códigos son de 8 caracteres al azar y se bloquea a quien haga muchos intentos fallidos.
- El código de admin no está en la página: se comprueba en el servidor.

## Probarlo en tu compu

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
Usa el código `DEMO-0001`: sube cualquier imagen como comprobante y apruébalo en
`/admin.html` (código de admin de la demo: `12345678`).

Para conectarlo a Supabase en local, copia `frontend/.env.example` como `frontend/.env` y llena los datos.

Atajo útil: `/?sinvideo` salta el video (para pruebas).

---

## El video

`frontend/public/video/foraneada-navidad.mp4` es el video de bienvenida (720×1280, calidad
original, preparado para empezar a reproducirse rápido). Para cambiarlo, reemplaza ese archivo
por otro `.mp4` con el mismo nombre. Se ve completo y centrado en cualquier pantalla.

`video-papa-noel/` tiene el script que hizo el primer disfraz de Papá Noel con MediaPipe
(`video-papa-noel/video/santa.py`), por si se quiere volver a usar.
