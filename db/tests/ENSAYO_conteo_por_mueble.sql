-- Solo ensayo local sobre esquema con migraciones instaladas; siempre rollback.
begin;
create temp table b1_evidencia as select count(*) n from public.kardex_transacciones;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
begin
 if not exists(select 1 from pg_class where oid='public.tienda_conteo_lugar'::regclass and relrowsecurity) then
 raise exception 'B1 requiere RLS'; end if;
 if has_table_privilege('authenticated','public.tienda_conteo_lugar','INSERT') then raise exception 'Escritura directa permitida'; end if;
 if (select count(*) from public.kardex_transacciones)<>(select n from b1_evidencia) then raise exception 'Kardex cambiado'; end if;
end $$;
rollback;
