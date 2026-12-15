-- Ejecutar tras aplicar la migración.
select p.oid::regprocedure::text as firma,
  position('v_origen.cara2_nota' in pg_get_functiondef(p.oid))>0 as copia_orientacion,
  has_function_privilege('anon',p.oid,'execute') as anon,
  has_function_privilege('authenticated',p.oid,'execute') as autenticado
from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='gemelo_iso_guardar_estructura';
