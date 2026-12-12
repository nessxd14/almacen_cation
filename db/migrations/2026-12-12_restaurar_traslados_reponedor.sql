-- APLICADA en producción, no volver a ejecutar sin revisar.
-- Aplicada el 2026-12-12: restaura crear/recibir/despachar/recuperar/revertir
-- para reponedor, conservando perfil activo y validación de sucursal física.
-- Requiere public.perfil, public.sucursal, auth.uid() y los roles anon,
-- authenticated y service_role. Aplicar después de las migraciones de tareas.
create or replace function public.traslado_autorizar(p_sucursal bigint, p_accion text)
returns text language plpgsql security invoker
set search_path = pg_catalog, public, pg_temp as $$
declare actor public.perfil%rowtype;
begin
  select * into actor from public.perfil where id = auth.uid() and activo;
  if not found then raise exception 'Se requiere un perfil activo para operar traslados.' using errcode='42501'; end if;
  if p_accion in ('despachar','recuperar','revertir') and actor.rol not in ('admin','gerente','supervisor','almacen','almacenero','operario','reponedor') then
    raise exception 'Tu perfil no permite despachar ni recuperar faltantes.' using errcode='42501';
  end if;
  if p_accion in ('crear','recibir') and actor.rol not in ('admin','gerente','supervisor','almacen','almacenero','operario','vendedor','cajero','reponedor') then
    raise exception 'Tu perfil no permite solicitar ni recibir traslados.' using errcode='42501';
  end if;
  if p_accion <> 'crear' and actor.rol not in ('admin','gerente','supervisor') and actor.sucursal_id is not null and actor.sucursal_id <> p_sucursal then
    raise exception 'Esta operación no corresponde a tu sucursal asignada.' using errcode='42501';
  end if;
  if not exists (select 1 from public.sucursal where id = p_sucursal and activo and tipo <> 'virtual') then
    raise exception 'Selecciona una sucursal física activa.';
  end if;
  return actor.nombre;
end $$;
revoke all on function public.traslado_autorizar(bigint,text) from public, anon;
grant execute on function public.traslado_autorizar(bigint,text) to authenticated, service_role;
