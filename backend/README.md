# Backend · La Foraneada 2.0

El backend es **Supabase** (Postgres gratis en la nube). No hay un servidor Node aparte:
toda la lógica son funciones SQL dentro de la base de datos, así que es rápido y no se "duerme".

## Instalar
1. Supabase → **SQL Editor** → pega todo `schema.sql` → **Run**.
2. En otra consulta: `select privado.configurar_admin('TU_USUARIO', 'TU_CONTRASEÑA');`
   (nunca guardes la contraseña en el repo, es público).
3. Copia la **Project URL** y la **anon/publishable key** (Project Settings → API) al frontend.

Se puede volver a correr sin perder datos (solo actualiza las funciones).

## Qué hay
- Tablas en el esquema `privado` (la API pública no puede leerlas): `ajustes`, `codigos`,
  `participantes`, `sorteo`, `intentos` (bloqueo por intentos fallidos) y `sesiones_admin`.
- Funciones públicas que llama la página: `estado`, `entrar`, `crear_pin`, `datos_pago`,
  `subir_comprobante`, `guardar_perfil`, `guardar_deseos`, `participantes`, `mi_amigo`.
  Si el código o el PIN no sirven devuelven `{"ok": false, "error": "..."}`.
- Panel: `admin_login` (usuario + contraseña → token de 14 días) y las `admin_*`, que reciben ese token.

`mi_amigo` solo devuelve el resultado cuando la hora **del servidor** ya pasó `revelar_en`,
y si nadie sorteó todavía, hace el sorteo en ese momento (al azar, sin que nadie se saque a sí mismo).
