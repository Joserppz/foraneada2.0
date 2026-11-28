-- =====================================================================
--  LA FORANEADA 2.0 · Amigo Secreto
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  Se puede volver a correr sin perder datos (solo agrega columnas
--  nuevas y recrea las funciones).
--
--  👉 ANTES de correrlo cambia la clave de admin (busca CAMBIA_ESTA_CLAVE).
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Las tablas viven en un esquema privado: la API pública de Supabase
-- NO puede leerlas. Todo pasa por las funciones de abajo.
create schema if not exists privado;
revoke all on schema privado from public;

create table if not exists privado.ajustes (
  id               int primary key default 1 check (id = 1),
  nombre_evento    text        not null default 'La Foraneada 2.0',
  revelar_en       timestamptz not null default '2026-11-30 00:00:00-04',  -- lunes 00:00 hora Bolivia
  registro_abierto boolean     not null default true,
  monto_regalo     text        not null default '',
  fecha_evento     text        not null default '',
  admin_hash       text        not null
);
alter table privado.ajustes add column if not exists monto_entrada      text not null default 'Bs 30';
alter table privado.ajustes add column if not exists pago_instrucciones text not null default '';
alter table privado.ajustes add column if not exists qr_pago            text not null default '';  -- imagen del QR (data URL)

create table if not exists privado.codigos (
  codigo    text primary key,
  etiqueta  text not null default '',          -- para quién es (solo lo ve el admin)
  creado_en timestamptz not null default now(),
  usado_en  timestamptz
);
-- Pago de la entrada: sin → pendiente (subió comprobante) → aprobado / rechazado
alter table privado.codigos add column if not exists pago_estado text not null default 'sin'
  check (pago_estado in ('sin', 'pendiente', 'aprobado', 'rechazado'));
alter table privado.codigos add column if not exists pago_nota        text not null default '';
alter table privado.codigos add column if not exists comprobante      text not null default '';
alter table privado.codigos add column if not exists comprobante_en   timestamptz;
alter table privado.codigos add column if not exists pago_revisado_en timestamptz;

create table if not exists privado.participantes (
  id             uuid primary key default gen_random_uuid(),
  codigo         text not null unique references privado.codigos(codigo) on delete cascade,
  nombre         text not null,
  apodo          text not null default '',
  foto           text not null default '',     -- imagen comprimida (data URL)
  me_gusta       text not null default '',
  no_regalar     text not null default '',
  talla          text not null default '',
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
-- Lista de deseos: [{ "texto": "...", "link": "https://..." }, ...]
alter table privado.participantes add column if not exists deseos jsonb not null default '[]'::jsonb;

create table if not exists privado.sorteo (
  da        uuid primary key references privado.participantes(id) on delete cascade,
  recibe    uuid not null unique references privado.participantes(id) on delete cascade,
  creado_en timestamptz not null default now()
);

-- Clave de admin inicial (solo se usa la primera vez).
insert into privado.ajustes (id, admin_hash)
values (1, extensions.crypt('CAMBIA_ESTA_CLAVE', extensions.gen_salt('bf')))
on conflict (id) do nothing;

-- =====================================================================
--  Funciones internas (no expuestas)
-- =====================================================================

create or replace function privado.norm(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function privado.perfil_json(p privado.participantes) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', p.id, 'nombre', p.nombre, 'apodo', p.apodo, 'foto', p.foto,
    'me_gusta', p.me_gusta, 'no_regalar', p.no_regalar, 'talla', p.talla,
    'deseos', p.deseos)
$$;

create or replace function privado.participante(p_codigo text) returns privado.participantes
language sql stable as $$
  select * from privado.participantes where codigo = privado.norm(p_codigo)
$$;

create or replace function privado.imagen_valida(p text, max_chars int) returns boolean
language sql immutable as $$
  select p = '' or (p ~ '^data:image/(jpeg|png|webp);base64,' and char_length(p) <= max_chars)
$$;

-- Limpia la lista de deseos: máx. 15, texto obligatorio, link solo http(s)
create or replace function privado.limpiar_deseos(p jsonb) returns jsonb
language plpgsql immutable as $$
declare item jsonb; t text; l text; salida jsonb := '[]'::jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return salida; end if;
  if jsonb_array_length(p) > 15 then raise exception 'Máximo 15 deseos en la lista'; end if;
  for item in select * from jsonb_array_elements(p) loop
    t := btrim(coalesce(item->>'texto', ''));
    l := btrim(coalesce(item->>'link', ''));
    continue when t = '';
    if char_length(t) > 120 then raise exception 'Cada deseo puede tener máximo 120 letras'; end if;
    if l <> '' and (l !~* '^https?://' or char_length(l) > 400) then l := ''; end if;
    salida := salida || jsonb_build_object('texto', t, 'link', l);
  end loop;
  return salida;
end $$;

create or replace function privado.exigir_admin(p_clave text) returns void
language plpgsql as $$
declare h text;
begin
  select admin_hash into h from privado.ajustes where id = 1;
  if h is null or extensions.crypt(coalesce(p_clave, ''), h) <> h then
    perform pg_sleep(0.8);
    raise exception 'Clave de admin incorrecta' using errcode = '28000';
  end if;
end $$;

-- Sorteo: se baraja a todos y cada uno le regala al siguiente de la lista.
-- Así se forma un solo círculo: nadie se saca a sí mismo y no hay parejas cerradas.
create or replace function privado.hacer_sorteo() returns int
language plpgsql as $$
declare ids uuid[]; n int;
begin
  lock table privado.sorteo in exclusive mode;
  if exists (select 1 from privado.sorteo) then
    return (select count(*) from privado.sorteo);
  end if;
  select array_agg(id order by extensions.gen_random_bytes(16)) into ids from privado.participantes;
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then
    raise exception 'Se necesitan al menos 3 participantes para sortear (hay %)', n;
  end if;
  insert into privado.sorteo (da, recibe)
  select ids[i], ids[(i % n) + 1] from generate_series(1, n) as i;
  update privado.ajustes set registro_abierto = false where id = 1;
  return n;
end $$;

create or replace function privado.nuevo_codigo() returns text
language plpgsql as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sin 0/O ni 1/I
  b bytea; c text;
begin
  loop
    b := extensions.gen_random_bytes(6);
    c := '';
    for i in 0..5 loop
      c := c || substr(abc, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from privado.codigos where codigo = c);
  end loop;
  return c;
end $$;

create or replace function privado.pago_json(c privado.codigos) returns jsonb
language sql stable as $$
  select jsonb_build_object('estado', c.pago_estado, 'nota', c.pago_nota,
                            'tiene_comprobante', c.comprobante <> '')
$$;

-- =====================================================================
--  API pública (lo que llama la página)
-- =====================================================================

-- Estado general + hora del servidor (para que el contador no dependa del celular)
create or replace function public.estado() returns jsonb
language sql stable security definer set search_path = privado, public as $$
  select jsonb_build_object(
    'nombre_evento', a.nombre_evento,
    'revelar_en', a.revelar_en,
    'registro_abierto', a.registro_abierto,
    'monto_regalo', a.monto_regalo,
    'monto_entrada', a.monto_entrada,
    'fecha_evento', a.fecha_evento,
    'ahora', now(),
    'total_participantes', (select count(*) from privado.participantes),
    'sorteo_hecho', exists (select 1 from privado.sorteo))
  from privado.ajustes a where a.id = 1
$$;

-- Entrar con el código. Devuelve el estado del pago y el perfil si ya existe.
create or replace function public.entrar(p_codigo text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare c privado.codigos; p privado.participantes;
begin
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  if not found then
    perform pg_sleep(0.6);  -- frena a quien quiera adivinar códigos
    return jsonb_build_object('ok', false, 'error', 'Ese código no existe. Revísalo bien 👀');
  end if;
  p := privado.participante(p_codigo);
  return jsonb_build_object(
    'ok', true,
    'codigo', c.codigo,
    'pago', privado.pago_json(c),
    'perfil', case when p.id is null then null else privado.perfil_json(p) end);
end $$;

-- QR e instrucciones para pagar la entrada (+ el comprobante que ya subiste)
create or replace function public.datos_pago(p_codigo text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare c privado.codigos; a privado.ajustes;
begin
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  if not found then
    perform pg_sleep(0.6);
    raise exception 'Código inválido';
  end if;
  select * into a from privado.ajustes where id = 1;
  return privado.pago_json(c) || jsonb_build_object(
    'monto', a.monto_entrada, 'instrucciones', a.pago_instrucciones,
    'qr', a.qr_pago, 'comprobante', c.comprobante);
end $$;

-- Subir (o cambiar) el comprobante de pago
create or replace function public.subir_comprobante(p_codigo text, p_imagen text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare c privado.codigos;
begin
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  if not found then
    perform pg_sleep(0.6);
    raise exception 'Código inválido';
  end if;
  if c.pago_estado = 'aprobado' then
    raise exception 'Tu pago ya fue aprobado 🎉';
  end if;
  if coalesce(p_imagen, '') = '' or not privado.imagen_valida(p_imagen, 1500000) then
    raise exception 'El comprobante debe ser una imagen (foto o captura) y no muy pesada';
  end if;
  update privado.codigos
  set comprobante = p_imagen, comprobante_en = now(), pago_estado = 'pendiente', pago_nota = ''
  where codigo = c.codigo
  returning * into c;
  return privado.pago_json(c);
end $$;

-- Crear o editar el perfil. Un código = un solo perfil, y solo con el pago aprobado.
create or replace function public.guardar_perfil(p_codigo text, p_datos jsonb) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare
  c privado.codigos; p privado.participantes; a privado.ajustes;
  v_nombre text := btrim(coalesce(p_datos->>'nombre', ''));
  v_apodo  text := btrim(coalesce(p_datos->>'apodo', ''));
  v_foto   text := coalesce(p_datos->>'foto', '');
  v_gusta  text := btrim(coalesce(p_datos->>'me_gusta', ''));
  v_no     text := btrim(coalesce(p_datos->>'no_regalar', ''));
  v_talla  text := btrim(coalesce(p_datos->>'talla', ''));
  v_deseos jsonb := privado.limpiar_deseos(p_datos->'deseos');
begin
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  if not found then
    perform pg_sleep(0.6);
    raise exception 'Código inválido';
  end if;
  select * into a from privado.ajustes where id = 1;

  if char_length(v_nombre) < 2 or char_length(v_nombre) > 50 then
    raise exception 'El nombre debe tener entre 2 y 50 letras';
  end if;
  if char_length(v_apodo) > 40 or char_length(v_gusta) > 600 or char_length(v_no) > 400 or char_length(v_talla) > 60 then
    raise exception 'Algún campo es demasiado largo';
  end if;
  if not privado.imagen_valida(v_foto, 400000) then
    raise exception 'La foto no es válida o es muy pesada';
  end if;

  p := privado.participante(p_codigo);
  if p.id is null then
    if c.pago_estado <> 'aprobado' then
      raise exception 'Primero el organizador tiene que aprobar tu pago';
    end if;
    if not a.registro_abierto or exists (select 1 from privado.sorteo) then
      raise exception 'El registro ya está cerrado 😢 Habla con el organizador';
    end if;
    insert into privado.participantes (codigo, nombre, apodo, foto, me_gusta, no_regalar, talla, deseos)
    values (c.codigo, v_nombre, v_apodo, v_foto, v_gusta, v_no, v_talla, v_deseos)
    returning * into p;
    update privado.codigos set usado_en = now() where codigo = c.codigo;
  else
    -- se puede editar siempre (así quien te regala ve tu lista actualizada)
    update privado.participantes set
      nombre = v_nombre, apodo = v_apodo, foto = v_foto,
      me_gusta = v_gusta, no_regalar = v_no, talla = v_talla,
      deseos = case when p_datos ? 'deseos' then v_deseos else deseos end,
      actualizado_en = now()
    where id = p.id
    returning * into p;
  end if;
  return privado.perfil_json(p);
end $$;

-- Guardar solo la lista de deseos (se puede cambiar en cualquier momento)
create or replace function public.guardar_deseos(p_codigo text, p_deseos jsonb) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare p privado.participantes;
begin
  p := privado.participante(p_codigo);
  if p.id is null then
    perform pg_sleep(0.6);
    raise exception 'Primero crea tu perfil';
  end if;
  update privado.participantes
  set deseos = privado.limpiar_deseos(p_deseos), actualizado_en = now()
  where id = p.id
  returning * into p;
  return p.deseos;
end $$;

-- Lista de participantes (solo para quien ya tiene su pago aprobado)
create or replace function public.participantes(p_codigo text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
begin
  if not exists (select 1 from privado.codigos where codigo = privado.norm(p_codigo) and pago_estado = 'aprobado') then
    perform pg_sleep(0.6);
    raise exception 'Código inválido o pago sin aprobar';
  end if;
  return coalesce((
    select jsonb_agg(privado.perfil_json(p) order by p.creado_en)
    from privado.participantes p), '[]'::jsonb);
end $$;

-- Tu amigo secreto. El SERVIDOR decide si ya es hora: cambiar la hora del celular no sirve.
-- Si llega la hora y nadie sorteó, el sorteo se hace solo en ese momento.
create or replace function public.mi_amigo(p_codigo text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare a privado.ajustes; yo privado.participantes; amigo privado.participantes;
begin
  yo := privado.participante(p_codigo);
  if yo.id is null then
    perform pg_sleep(0.6);
    raise exception 'Primero crea tu perfil';
  end if;
  select * into a from privado.ajustes where id = 1;
  if now() < a.revelar_en then
    return jsonb_build_object('listo', false, 'revelar_en', a.revelar_en, 'ahora', now());
  end if;
  if not exists (select 1 from privado.sorteo) then
    perform privado.hacer_sorteo();
  end if;
  select p.* into amigo
  from privado.sorteo s join privado.participantes p on p.id = s.recibe
  where s.da = yo.id;
  if amigo.id is null then
    return jsonb_build_object('listo', true, 'amigo', null,
      'mensaje', 'Te registraste después del sorteo. Habla con el organizador.');
  end if;
  return jsonb_build_object('listo', true, 'amigo', privado.perfil_json(amigo));
end $$;

-- =====================================================================
--  Panel de admin (protegido con clave)
--  Ojo: el admin NO puede ver quién le toca a quién. Ni el organizador sabe 🤫
-- =====================================================================

create or replace function public.admin_estado(p_clave text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  return jsonb_build_object(
    'ajustes', (select jsonb_build_object(
        'nombre_evento', nombre_evento, 'revelar_en', revelar_en,
        'registro_abierto', registro_abierto, 'monto_regalo', monto_regalo,
        'fecha_evento', fecha_evento, 'monto_entrada', monto_entrada,
        'pago_instrucciones', pago_instrucciones, 'qr_pago', qr_pago)
      from privado.ajustes where id = 1),
    'ahora', now(),
    'sorteo_hecho', exists (select 1 from privado.sorteo),
    'codigos', coalesce((
      select jsonb_agg(jsonb_build_object(
          'codigo', c.codigo, 'etiqueta', c.etiqueta, 'creado_en', c.creado_en,
          'usado_en', c.usado_en, 'nombre', p.nombre, 'foto', p.foto <> '',
          'pago_estado', c.pago_estado, 'pago_nota', c.pago_nota,
          'comprobante_en', c.comprobante_en, 'tiene_comprobante', c.comprobante <> '')
        order by c.creado_en, c.codigo)
      from privado.codigos c left join privado.participantes p on p.codigo = c.codigo), '[]'::jsonb));
end $$;

create or replace function public.admin_comprobante(p_clave text, p_codigo text) returns text
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  return (select comprobante from privado.codigos where codigo = privado.norm(p_codigo));
end $$;

-- Aprobar o rechazar un pago (también sirve para marcar como pagado a quien pagó en efectivo)
create or replace function public.admin_revisar_pago(p_clave text, p_codigo text, p_aprobar boolean, p_nota text default '')
returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  if not p_aprobar and exists (select 1 from privado.participantes where codigo = privado.norm(p_codigo)) then
    raise exception 'Esta persona ya creó su perfil. Si no pagó, borra su código.';
  end if;
  update privado.codigos set
    pago_estado = case when p_aprobar then 'aprobado' else 'rechazado' end,
    pago_nota = case when p_aprobar then '' else left(btrim(coalesce(p_nota, '')), 200) end,
    pago_revisado_en = now()
  where codigo = privado.norm(p_codigo);
  if not found then raise exception 'Ese código no existe'; end if;
end $$;

create or replace function public.admin_crear_codigos(p_clave text, p_etiquetas text[]) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare e text; nuevos jsonb := '[]'::jsonb; c text;
begin
  perform privado.exigir_admin(p_clave);
  if coalesce(array_length(p_etiquetas, 1), 0) > 100 then
    raise exception 'Máximo 100 códigos a la vez';
  end if;
  foreach e in array p_etiquetas loop
    c := privado.nuevo_codigo();
    insert into privado.codigos (codigo, etiqueta) values (c, left(btrim(coalesce(e, '')), 60));
    nuevos := nuevos || jsonb_build_object('codigo', c, 'etiqueta', left(btrim(coalesce(e, '')), 60));
  end loop;
  return nuevos;
end $$;

create or replace function public.admin_borrar_codigo(p_clave text, p_codigo text) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  if exists (select 1 from privado.sorteo) then
    raise exception 'Ya se hizo el sorteo. Reinícialo antes de borrar a alguien.';
  end if;
  delete from privado.codigos where codigo = privado.norm(p_codigo);
end $$;

create or replace function public.admin_guardar_ajustes(p_clave text, p_datos jsonb) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  if p_datos ? 'qr_pago' and not privado.imagen_valida(coalesce(p_datos->>'qr_pago', ''), 1500000) then
    raise exception 'El QR debe ser una imagen y no muy pesada';
  end if;
  update privado.ajustes set
    nombre_evento      = coalesce(nullif(btrim(p_datos->>'nombre_evento'), ''), nombre_evento),
    revelar_en         = coalesce((p_datos->>'revelar_en')::timestamptz, revelar_en),
    registro_abierto   = coalesce((p_datos->>'registro_abierto')::boolean, registro_abierto),
    monto_regalo       = coalesce(left(p_datos->>'monto_regalo', 60), monto_regalo),
    fecha_evento       = coalesce(left(p_datos->>'fecha_evento', 120), fecha_evento),
    monto_entrada      = coalesce(left(p_datos->>'monto_entrada', 40), monto_entrada),
    pago_instrucciones = coalesce(left(p_datos->>'pago_instrucciones', 400), pago_instrucciones),
    qr_pago            = case when p_datos ? 'qr_pago' then coalesce(p_datos->>'qr_pago', '') else qr_pago end
  where id = 1;
end $$;

-- Sortear ya (los resultados siguen ocultos hasta la hora de revelar)
create or replace function public.admin_sortear(p_clave text) returns int
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  return privado.hacer_sorteo();
end $$;

-- Deshacer el sorteo (solo antes de que se revele)
create or replace function public.admin_reiniciar_sorteo(p_clave text) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  if now() >= (select revelar_en from privado.ajustes where id = 1) then
    raise exception 'Ya se reveló el sorteo; no se puede reiniciar.';
  end if;
  delete from privado.sorteo;
  update privado.ajustes set registro_abierto = true where id = 1;
end $$;

create or replace function public.admin_cambiar_clave(p_clave text, p_nueva text) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  if char_length(coalesce(p_nueva, '')) < 6 then
    raise exception 'La nueva clave debe tener al menos 6 caracteres';
  end if;
  update privado.ajustes set admin_hash = extensions.crypt(p_nueva, extensions.gen_salt('bf')) where id = 1;
end $$;

-- =====================================================================
--  Permisos: nadie toca las tablas, solo se pueden llamar estas funciones
-- =====================================================================

revoke all on all tables in schema privado from public;
revoke all on all functions in schema privado from public;

do $$
declare r record; rol text;
begin
  foreach rol in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = rol) then
      execute format('revoke all on schema privado from %I', rol);
      execute format('revoke all on all tables in schema privado from %I', rol);
      execute format('revoke all on all functions in schema privado from %I', rol);
    end if;
  end loop;
  for r in
    select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'estado', 'entrar', 'datos_pago', 'subir_comprobante', 'guardar_perfil', 'guardar_deseos',
      'participantes', 'mi_amigo',
      'admin_estado', 'admin_comprobante', 'admin_revisar_pago', 'admin_crear_codigos',
      'admin_borrar_codigo', 'admin_guardar_ajustes', 'admin_sortear', 'admin_reiniciar_sorteo',
      'admin_cambiar_clave')
  loop
    execute format('revoke all on function %s from public', r.fn);
    foreach rol in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = rol) then
        execute format('grant execute on function %s to %I', r.fn, rol);
      end if;
    end loop;
  end loop;
end $$;

-- Para que la API vea las funciones nuevas al instante
notify pgrst, 'reload schema';
