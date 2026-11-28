-- =====================================================================
--  LA FORANEADA 2.0 · Amigo Secreto
--  Pega TODO este archivo en Supabase → SQL Editor → Run.
--  Se puede volver a correr sin perder datos.
--
--  👉 Después, en una consulta NUEVA (no la guardes en el repo), crea tu
--     cuenta de admin con:
--        select privado.configurar_admin('TU_USUARIO', 'TU_CONTRASEÑA');
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Las tablas viven en un esquema privado: la API pública de Supabase
-- NO puede leerlas. Todo pasa por las funciones de abajo.
create schema if not exists privado;
revoke all on schema privado from public;

-- ------------------------------------------------------------- tablas
create table if not exists privado.ajustes (
  id               int primary key default 1 check (id = 1),
  nombre_evento    text        not null default 'La Foraneada 2.0',
  revelar_en       timestamptz not null default '2026-11-30 00:00:00-04',  -- lunes 00:00 hora Bolivia
  registro_abierto boolean     not null default true,
  monto_regalo     text        not null default '',   -- ya no se usa
  fecha_evento     text        not null default '',
  admin_hash       text        not null default ''
);
alter table privado.ajustes add column if not exists monto_entrada      text not null default 'Bs 30';
alter table privado.ajustes add column if not exists pago_instrucciones text not null default '';
alter table privado.ajustes add column if not exists qr_pago            text not null default '';  -- QR subido desde /admin
alter table privado.ajustes add column if not exists admin_usuario      text not null default '';
alter table privado.ajustes add column if not exists ronda              int  not null default 0;   -- sube en cada sorteo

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
alter table privado.participantes add column if not exists deseos   jsonb not null default '[]'::jsonb;
-- PIN personal: protege el perfil para que nadie más entre con el mismo código
alter table privado.participantes add column if not exists pin_hash text  not null default '';

create table if not exists privado.sorteo (
  da        uuid primary key references privado.participantes(id) on delete cascade,
  recibe    uuid not null unique references privado.participantes(id) on delete cascade,
  creado_en timestamptz not null default now()
);

-- Intentos fallidos (para bloquear a quien quiera adivinar códigos, PINs o la clave)
create table if not exists privado.intentos (
  clave text not null,
  en    timestamptz not null default now()
);
create index if not exists intentos_clave_en on privado.intentos (clave, en);

create table if not exists privado.sesiones_admin (
  token_hash text primary key,
  expira     timestamptz not null
);

alter table privado.ajustes alter column admin_hash set default '';
insert into privado.ajustes (id) values (1) on conflict (id) do nothing;

-- Antes las funciones tenían otros parámetros: se borran las versiones viejas
drop function if exists public.entrar(text);
drop function if exists public.guardar_perfil(text, jsonb);
drop function if exists public.guardar_deseos(text, jsonb);
drop function if exists public.participantes(text);
drop function if exists public.mi_amigo(text);
drop function if exists privado.exigir_admin(text);

-- =====================================================================
--  Funciones internas (no expuestas)
-- =====================================================================

-- Crear / cambiar la cuenta de admin. Solo se puede correr desde el SQL Editor.
create or replace function privado.configurar_admin(p_usuario text, p_clave text) returns text
language plpgsql as $$
begin
  if char_length(coalesce(p_usuario, '')) < 3 or char_length(coalesce(p_clave, '')) < 6 then
    raise exception 'Usuario mínimo 3 letras y contraseña mínimo 6';
  end if;
  update privado.ajustes
  set admin_usuario = btrim(p_usuario), admin_hash = extensions.crypt(p_clave, extensions.gen_salt('bf', 10))
  where id = 1;
  delete from privado.sesiones_admin;
  return 'Cuenta de admin lista ✅';
end $$;

create or replace function privado.norm(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function privado.ip() returns text
language plpgsql stable as $$
declare h json;
begin
  h := nullif(current_setting('request.headers', true), '')::json;
  return coalesce(h->>'cf-connecting-ip', btrim(split_part(h->>'x-forwarded-for', ',', 1)), 'local');
exception when others then
  return 'local';
end $$;

create or replace function privado.bloqueado(p_clave text, p_max int, p_minutos int) returns boolean
language sql stable as $$
  select count(*) >= p_max from privado.intentos
  where clave = p_clave and en > now() - make_interval(mins => p_minutos)
$$;

create or replace function privado.fallo(p_clave text) returns void
language sql as $$
  delete from privado.intentos where en < now() - interval '1 day';
  insert into privado.intentos (clave) values (p_clave);
$$;

create or replace function privado.err(p_msg text, p_extra jsonb default '{}'::jsonb) returns jsonb
language sql immutable as $$
  select jsonb_build_object('ok', false, 'error', p_msg) || p_extra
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

create or replace function privado.pin_valido(p text) returns boolean
language sql immutable as $$
  select coalesce(p, '') ~ '^[0-9]{4,6}$'
$$;

-- Revisa código (+ PIN si ya tiene perfil). Devuelve NULL si todo bien,
-- o el mensaje de error. Los fallos se registran y bloquean por 15 min.
-- (Las funciones que la usan devuelven el error en vez de lanzarlo, para
--  que el registro del intento fallido no se deshaga.)
create or replace function privado.verificar(p_codigo text, p_pin text) returns text
language plpgsql as $$
declare v_ip text := 'ip:' || privado.ip(); c privado.codigos; p privado.participantes;
begin
  if privado.bloqueado(v_ip, 30, 10) then
    return 'Demasiados intentos fallidos desde esta red. Espera 10 minutos ⏳';
  end if;
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  if not found then
    perform privado.fallo(v_ip);
    perform pg_sleep(0.5);
    return 'Ese código no existe. Revísalo bien 👀';
  end if;
  p := privado.participante(p_codigo);
  if p.id is not null and p.pin_hash <> '' then
    if coalesce(p_pin, '') = '' then
      return 'PIN_REQUERIDO';
    end if;
    if privado.bloqueado('pin:' || c.codigo, 6, 15) then
      return 'Demasiados PIN incorrectos con este código. Espera 15 minutos ⏳';
    end if;
    if extensions.crypt(p_pin, p.pin_hash) <> p.pin_hash then
      perform privado.fallo('pin:' || c.codigo);
      perform privado.fallo(v_ip);
      perform pg_sleep(0.5);
      return 'PIN incorrecto';
    end if;
  end if;
  return null;
end $$;

create or replace function privado.err_acceso(p_msg text) returns jsonb
language sql immutable as $$
  select case when p_msg = 'PIN_REQUERIDO'
    then privado.err('Ya se creó un perfil con este código. Si es tuyo, ingresa tu PIN.', '{"pin_requerido": true}')
    else privado.err(p_msg) end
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

create or replace function privado.exigir_admin(p_token text) returns void
language plpgsql as $$
begin
  if not exists (
    select 1 from privado.sesiones_admin
    where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and expira > now()
  ) then
    raise exception 'Tu sesión de admin expiró. Vuelve a entrar.' using errcode = '28000';
  end if;
end $$;

-- Sorteo totalmente al azar: a cada persona le toca otra distinta, sin repetir
-- y sin que nadie se saque a sí mismo. No depende del orden en que se registraron.
create or replace function privado.hacer_sorteo() returns int
language plpgsql as $$
declare ids uuid[]; mezcla uuid[]; n int; valido boolean;
begin
  lock table privado.sorteo in exclusive mode;
  if exists (select 1 from privado.sorteo) then
    return (select count(*) from privado.sorteo);
  end if;
  select array_agg(id) into ids from privado.participantes;
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then
    raise exception 'Se necesitan al menos 3 participantes para sortear (hay %)', n;
  end if;
  loop
    select array_agg(x order by extensions.gen_random_bytes(16)) into mezcla from unnest(ids) as x;
    valido := true;
    for i in 1..n loop
      if mezcla[i] = ids[i] then valido := false; exit; end if;
    end loop;
    exit when valido;  -- se repite hasta que nadie se saque a sí mismo
  end loop;
  insert into privado.sorteo (da, recibe)
  select ids[i], mezcla[i] from generate_series(1, n) as i;
  update privado.ajustes set registro_abierto = false, ronda = ronda + 1 where id = 1;
  return n;
end $$;

create or replace function privado.nuevo_codigo() returns text
language plpgsql as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- sin 0/O ni 1/I
  b bytea; c text;
begin
  loop
    b := extensions.gen_random_bytes(8);
    c := '';
    for i in 0..7 loop
      c := c || substr(abc, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from privado.codigos where codigo = c);
  end loop;
  return c;  -- 8 caracteres: más de un billón de combinaciones
end $$;

create or replace function privado.pago_json(c privado.codigos) returns jsonb
language sql stable as $$
  select jsonb_build_object('estado', c.pago_estado, 'nota', c.pago_nota,
                            'tiene_comprobante', c.comprobante <> '')
$$;

-- =====================================================================
--  API pública (lo que llama la página)
--  Si algo falla por código/PIN devuelven {"ok": false, "error": "..."}
-- =====================================================================

-- Estado general + hora del servidor (para que el contador no dependa del celular)
create or replace function public.estado() returns jsonb
language sql stable security definer set search_path = privado, public as $$
  select jsonb_build_object(
    'nombre_evento', a.nombre_evento,
    'revelar_en', a.revelar_en,
    'registro_abierto', a.registro_abierto,
    'monto_entrada', a.monto_entrada,
    'fecha_evento', a.fecha_evento,
    'ahora', now(),
    'total_participantes', (select count(*) from privado.participantes),
    'sorteo_hecho', exists (select 1 from privado.sorteo))
  from privado.ajustes a where a.id = 1
$$;

-- Entrar con el código (y el PIN si ya tiene perfil)
create or replace function public.entrar(p_codigo text, p_pin text default '') returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text; c privado.codigos; p privado.participantes;
begin
  v_err := privado.verificar(p_codigo, p_pin);
  if v_err is not null then return privado.err_acceso(v_err); end if;
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  p := privado.participante(p_codigo);
  return jsonb_build_object(
    'ok', true,
    'codigo', c.codigo,
    'pago', privado.pago_json(c),
    'necesita_pin', p.id is not null and p.pin_hash = '',
    'perfil', case when p.id is null then null else privado.perfil_json(p) end);
end $$;

-- Crear un PIN nuevo (solo si el organizador lo reinició)
create or replace function public.crear_pin(p_codigo text, p_pin text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text; p privado.participantes;
begin
  v_err := privado.verificar(p_codigo, '');
  if v_err is not null then return privado.err_acceso(v_err); end if;
  p := privado.participante(p_codigo);
  if p.id is null or p.pin_hash <> '' then
    return privado.err('Este código no necesita un PIN nuevo');
  end if;
  if not privado.pin_valido(p_pin) then
    return privado.err('El PIN debe ser de 4 a 6 números');
  end if;
  update privado.participantes set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)) where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

-- QR e instrucciones para pagar la entrada (+ el comprobante que ya subiste)
create or replace function public.datos_pago(p_codigo text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text; c privado.codigos; a privado.ajustes;
begin
  v_err := privado.verificar(p_codigo, '');
  if v_err is not null then return privado.err_acceso(v_err); end if;
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  select * into a from privado.ajustes where id = 1;
  return privado.pago_json(c) || jsonb_build_object(
    'ok', true, 'monto', a.monto_entrada, 'instrucciones', a.pago_instrucciones,
    'qr', a.qr_pago, 'comprobante', c.comprobante);
end $$;

-- Subir (o cambiar) el comprobante de pago
create or replace function public.subir_comprobante(p_codigo text, p_imagen text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text; c privado.codigos;
begin
  v_err := privado.verificar(p_codigo, '');
  if v_err is not null then return privado.err_acceso(v_err); end if;
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  if c.pago_estado = 'aprobado' then
    return privado.err('Tu pago ya fue aprobado 🎉');
  end if;
  if coalesce(p_imagen, '') = '' or not privado.imagen_valida(p_imagen, 1500000) then
    return privado.err('El comprobante debe ser una imagen (foto o captura) y no muy pesada');
  end if;
  update privado.codigos
  set comprobante = p_imagen, comprobante_en = now(), pago_estado = 'pendiente', pago_nota = ''
  where codigo = c.codigo
  returning * into c;
  return privado.pago_json(c) || '{"ok": true}'::jsonb;
end $$;

-- Crear o editar el perfil. Un código = un solo perfil, solo con el pago aprobado.
-- Al crearlo se elige un PIN (p_datos.pin) para poder volver a entrar.
create or replace function public.guardar_perfil(p_codigo text, p_datos jsonb, p_pin text default '') returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare
  v_err text; c privado.codigos; p privado.participantes; a privado.ajustes;
  v_nombre text := btrim(coalesce(p_datos->>'nombre', ''));
  v_apodo  text := btrim(coalesce(p_datos->>'apodo', ''));
  v_foto   text := coalesce(p_datos->>'foto', '');
  v_gusta  text := btrim(coalesce(p_datos->>'me_gusta', ''));
  v_no     text := btrim(coalesce(p_datos->>'no_regalar', ''));
  v_talla  text := btrim(coalesce(p_datos->>'talla', ''));
  v_nuevo_pin text := coalesce(p_datos->>'pin', '');
  v_deseos jsonb;
begin
  v_err := privado.verificar(p_codigo, p_pin);
  if v_err is not null then return privado.err_acceso(v_err); end if;
  select * into c from privado.codigos where codigo = privado.norm(p_codigo);
  select * into a from privado.ajustes where id = 1;

  if char_length(v_nombre) < 2 or char_length(v_nombre) > 50 then
    return privado.err('El nombre debe tener entre 2 y 50 letras');
  end if;
  if char_length(v_apodo) > 40 or char_length(v_gusta) > 600 or char_length(v_no) > 400 or char_length(v_talla) > 60 then
    return privado.err('Algún campo es demasiado largo');
  end if;
  if not privado.imagen_valida(v_foto, 400000) then
    return privado.err('La foto no es válida o es muy pesada');
  end if;
  begin
    v_deseos := privado.limpiar_deseos(p_datos->'deseos');
  exception when others then
    return privado.err(sqlerrm);
  end;

  p := privado.participante(p_codigo);
  if p.id is null then
    if exists (select 1 from privado.participantes where codigo = c.codigo) then
      return privado.err('Ya se creó un perfil con este código.');
    end if;
    if c.pago_estado <> 'aprobado' then
      return privado.err('Primero el organizador tiene que aprobar tu pago');
    end if;
    if not a.registro_abierto or exists (select 1 from privado.sorteo) then
      return privado.err('El registro ya está cerrado 😢 Habla con el organizador');
    end if;
    if not privado.pin_valido(v_nuevo_pin) then
      return privado.err('Elige un PIN de 4 a 6 números');
    end if;
    insert into privado.participantes (codigo, nombre, apodo, foto, me_gusta, no_regalar, talla, deseos, pin_hash)
    values (c.codigo, v_nombre, v_apodo, v_foto, v_gusta, v_no, v_talla, v_deseos,
            extensions.crypt(v_nuevo_pin, extensions.gen_salt('bf', 8)))
    returning * into p;
    update privado.codigos set usado_en = now() where codigo = c.codigo;
  else
    update privado.participantes set
      nombre = v_nombre, apodo = v_apodo, foto = v_foto,
      me_gusta = v_gusta, no_regalar = v_no, talla = v_talla,
      deseos = case when p_datos ? 'deseos' then v_deseos else deseos end,
      actualizado_en = now()
    where id = p.id
    returning * into p;
  end if;
  return privado.perfil_json(p) || '{"ok": true}'::jsonb;
end $$;

-- Guardar solo la lista de deseos (se puede cambiar en cualquier momento)
create or replace function public.guardar_deseos(p_codigo text, p_deseos jsonb, p_pin text default '') returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text; p privado.participantes; v_deseos jsonb;
begin
  v_err := privado.verificar(p_codigo, p_pin);
  if v_err is not null then return privado.err_acceso(v_err); end if;
  p := privado.participante(p_codigo);
  if p.id is null then return privado.err('Primero crea tu perfil'); end if;
  begin
    v_deseos := privado.limpiar_deseos(p_deseos);
  exception when others then
    return privado.err(sqlerrm);
  end;
  update privado.participantes set deseos = v_deseos, actualizado_en = now() where id = p.id;
  return jsonb_build_object('ok', true, 'deseos', v_deseos);
end $$;

-- Quiénes ya están: SOLO nombre y foto (la lista de deseos se ve recién en el sorteo)
create or replace function public.participantes(p_codigo text, p_pin text default '') returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text;
begin
  v_err := privado.verificar(p_codigo, p_pin);
  if v_err is not null then return privado.err_acceso(v_err); end if;
  if not exists (select 1 from privado.codigos where codigo = privado.norm(p_codigo) and pago_estado = 'aprobado') then
    return privado.err('Tu pago todavía no está aprobado');
  end if;
  return jsonb_build_object('ok', true, 'lista', coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'foto', p.foto) order by p.creado_en)
    from privado.participantes p), '[]'::jsonb));
end $$;

-- Tu amigo secreto. El SERVIDOR decide si ya es hora: cambiar la hora del celular no sirve.
-- Si llega la hora y nadie sorteó, el sorteo se hace solo en ese momento.
create or replace function public.mi_amigo(p_codigo text, p_pin text default '') returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare v_err text; a privado.ajustes; yo privado.participantes; amigo privado.participantes;
begin
  v_err := privado.verificar(p_codigo, p_pin);
  if v_err is not null then return privado.err_acceso(v_err); end if;
  yo := privado.participante(p_codigo);
  if yo.id is null then return privado.err('Primero crea tu perfil'); end if;
  select * into a from privado.ajustes where id = 1;
  if now() < a.revelar_en then
    return jsonb_build_object('ok', true, 'listo', false, 'revelar_en', a.revelar_en, 'ahora', now());
  end if;
  if not exists (select 1 from privado.sorteo) then
    begin
      perform privado.hacer_sorteo();
    exception when others then
      return jsonb_build_object('ok', true, 'listo', true, 'amigo', null, 'mensaje', sqlerrm);
    end;
    select * into a from privado.ajustes where id = 1;
  end if;
  select p.* into amigo
  from privado.sorteo s join privado.participantes p on p.id = s.recibe
  where s.da = yo.id;
  if amigo.id is null then
    return jsonb_build_object('ok', true, 'listo', true, 'amigo', null, 'ronda', a.ronda,
      'mensaje', 'Te registraste después del sorteo. Habla con el organizador.');
  end if;
  return jsonb_build_object('ok', true, 'listo', true, 'ronda', a.ronda, 'amigo', privado.perfil_json(amigo));
end $$;

-- =====================================================================
--  Panel de admin: se entra con usuario y contraseña y se recibe un token.
--  Ojo: el admin NO puede ver quién le toca a quién. Ni el organizador sabe 🤫
-- =====================================================================

create or replace function public.admin_login(p_usuario text, p_clave text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
declare a privado.ajustes; v_ip text := 'admin:' || privado.ip(); v_token text;
begin
  if privado.bloqueado(v_ip, 8, 15) then
    return privado.err('Demasiados intentos. Espera 15 minutos ⏳');
  end if;
  select * into a from privado.ajustes where id = 1;
  if a.admin_hash = '' then
    return privado.err('Todavía no se creó la cuenta de admin (ver README).');
  end if;
  if lower(btrim(coalesce(p_usuario, ''))) <> lower(a.admin_usuario)
     or extensions.crypt(coalesce(p_clave, ''), a.admin_hash) <> a.admin_hash then
    perform privado.fallo(v_ip);
    perform pg_sleep(0.8);
    return privado.err('Usuario o contraseña incorrectos');
  end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  delete from privado.sesiones_admin where expira < now();
  insert into privado.sesiones_admin (token_hash, expira)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), now() + interval '14 days');
  return jsonb_build_object('ok', true, 'token', v_token, 'usuario', a.admin_usuario);
end $$;

create or replace function public.admin_logout(p_clave text) returns void
language sql security definer set search_path = privado, public as $$
  delete from privado.sesiones_admin where token_hash = encode(extensions.digest(coalesce(p_clave, ''), 'sha256'), 'hex')
$$;

-- (en todas las funciones admin_*, p_clave es el token de la sesión)
create or replace function public.admin_estado(p_clave text) returns jsonb
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  return jsonb_build_object(
    'ajustes', (select jsonb_build_object(
        'nombre_evento', nombre_evento, 'revelar_en', revelar_en,
        'registro_abierto', registro_abierto, 'fecha_evento', fecha_evento,
        'monto_entrada', monto_entrada, 'pago_instrucciones', pago_instrucciones,
        'qr_pago', qr_pago, 'admin_usuario', admin_usuario, 'ronda', ronda)
      from privado.ajustes where id = 1),
    'ahora', now(),
    'sorteo_hecho', exists (select 1 from privado.sorteo),
    'codigos', coalesce((
      select jsonb_agg(jsonb_build_object(
          'codigo', c.codigo, 'etiqueta', c.etiqueta, 'creado_en', c.creado_en,
          'usado_en', c.usado_en, 'nombre', p.nombre, 'foto', p.foto <> '',
          'tiene_pin', coalesce(p.pin_hash <> '', false),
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

-- Si alguien olvidó su PIN: lo borra y la persona crea uno nuevo al entrar
create or replace function public.admin_reiniciar_pin(p_clave text, p_codigo text) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  update privado.participantes set pin_hash = '' where codigo = privado.norm(p_codigo);
  delete from privado.intentos where clave = 'pin:' || privado.norm(p_codigo);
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

-- Deshacer el sorteo, en cualquier momento (por si algo sale mal).
-- Si la hora de revelar ya pasó, se vuelve a sortear apenas alguien abra la página.
create or replace function public.admin_reiniciar_sorteo(p_clave text) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  delete from privado.sorteo;
  update privado.ajustes set registro_abierto = true where id = 1;
end $$;

create or replace function public.admin_cambiar_clave(p_clave text, p_nueva text) returns void
language plpgsql security definer set search_path = privado, public as $$
begin
  perform privado.exigir_admin(p_clave);
  if char_length(coalesce(p_nueva, '')) < 6 then
    raise exception 'La nueva contraseña debe tener al menos 6 caracteres';
  end if;
  update privado.ajustes set admin_hash = extensions.crypt(p_nueva, extensions.gen_salt('bf', 10)) where id = 1;
  -- cierra las otras sesiones
  delete from privado.sesiones_admin
  where token_hash <> encode(extensions.digest(p_clave, 'sha256'), 'hex');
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
      'estado', 'entrar', 'crear_pin', 'datos_pago', 'subir_comprobante', 'guardar_perfil',
      'guardar_deseos', 'participantes', 'mi_amigo',
      'admin_login', 'admin_logout', 'admin_estado', 'admin_comprobante', 'admin_revisar_pago',
      'admin_reiniciar_pin', 'admin_crear_codigos', 'admin_borrar_codigo', 'admin_guardar_ajustes',
      'admin_sortear', 'admin_reiniciar_sorteo', 'admin_cambiar_clave')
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
