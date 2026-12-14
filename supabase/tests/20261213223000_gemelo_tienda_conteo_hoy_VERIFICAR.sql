-- Ejecutar en otra sesión tras aplicar la migración.
select p.oid::regprocedure::text as firma,p.prosecdef,p.proconfig,
  has_function_privilege('anon',p.oid,'execute') as anon,
  has_function_privilege('authenticated',p.oid,'execute') as autenticado,
  has_function_privilege('service_role',p.oid,'execute') as servicio
from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('tienda_conteo_hoy','tienda_conteo_ciclico_enviar') order by 1;
