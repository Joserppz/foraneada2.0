# Backend · La Foraneada 2.0

El backend es **Supabase** (Postgres gratis en la nube). No hay un servidor Node aparte:
toda la lógica son funciones SQL dentro de la base de datos, así que es rápido y no se "duerme".

## Instalar
1. En `schema.sql` cambia `CAMBIA_ESTA_CLAVE` por tu clave de admin.
2. Supabase → **SQL Editor** → pega todo `schema.sql` → **Run**.
3. Copia la **Project URL** y la **anon/publishable key** (Project Settings → API) al frontend.

Se puede volver a correr sin perder datos (solo actualiza las funciones).

## Qué hay
- Tablas en el esquema `privado` (la API pública no puede leerlas): `ajustes`, `codigos`, `participantes`, `sorteo`.
- Funciones públicas que llama la página: `estado`, `entrar`, `guardar_perfil`, `participantes`, `mi_amigo`.
- Funciones del panel (piden clave): `admin_estado`, `admin_crear_codigos`, `admin_borrar_codigo`,
  `admin_guardar_ajustes`, `admin_sortear`, `admin_reiniciar_sorteo`, `admin_cambiar_clave`.

`mi_amigo` solo devuelve el resultado cuando la hora **del servidor** ya pasó `revelar_en`,
y si nadie sorteó todavía, hace el sorteo en ese momento.
