-- Ejecutar en una sesión nueva, después de la migración autorizada.
select p.oid::regprocedure::text as firma, p.prosecdef, p.proconfig,
  has_function_privilege('anon', p.oid, 'execute') as anon,
  has_function_privilege('authenticated', p.oid, 'execute') as autenticado,
  has_function_privilege('service_role', p.oid, 'execute') as servicio,
  (select bool_and(c.relrowsecurity and not has_table_privilege('authenticated', c.oid, 'select,insert,update,delete'))
     and count(*) = 2 from pg_class c where c.relnamespace = 'gemelo'::regnamespace
     and c.relname in ('iso_plano','iso_posicion')) as tablas_privadas
from pg_proc p where p.pronamespace = 'public'::regnamespace
and p.proname in ('gemelo_iso_leer','gemelo_iso_guardar') order by 1;
