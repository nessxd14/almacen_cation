begin;
do $$
begin
 if has_function_privilege('anon','public.tienda_conteo_mueble_revisar(bigint,bigint)','EXECUTE') then
 raise exception 'anon no debe poder revisar'; end if;
 if not has_function_privilege('authenticated','public.tienda_conteo_mueble_revisar(bigint,bigint)','EXECUTE') then
 raise exception 'Falta permiso authenticated'; end if;
 raise notice 'Ensayo de privilegios correcto; rollback';
end $$;
rollback;
