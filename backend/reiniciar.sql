-- =====================================================================
--  REINICIAR TODO PARA EMPEZAR OFICIALMENTE
--  Pega esto en Supabase → SQL Editor → Run.
--  (Supabase avisará que es "destructivo": es lo esperado, toca Run igual.)
--
--  BORRA:     todos los códigos, pagos y comprobantes, perfiles, listas de
--             deseos, el sorteo y los intentos fallidos.
--  MANTIENE:  tu código de admin, tu QR (si lo subiste desde el panel),
--             el costo de la entrada y las instrucciones de pago.
--  DEJA:      la revelación el lunes 30 de noviembre a las 00:00 (hora Bolivia)
--             y el registro abierto.
-- =====================================================================

truncate privado.sorteo, privado.participantes, privado.codigos, privado.intentos;

update privado.ajustes
set revelar_en = '2026-11-30 00:00:00-04',
    registro_abierto = true,
    ronda = 0
where id = 1;

select 'Base reiniciada. Ya puedes crear los códigos oficiales.' as resultado;
