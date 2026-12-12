-- APLICADA en producci?n, no volver a ejecutar sin revisar.
-- Versi?n en producci?n: 20261106151805 (2026-11-06).
-- Registro hist?rico: a?ade reponedor al check de roles; excluye cajero y
-- reponedor de inventario; permite al reponedor crear/recibir/despachar/
-- recuperar/revertir traslados.
-- Requiere public.perfil (perfil_rol_check), public.app_rol_actual(),
-- public.sucursal, auth.uid() y los roles anon, authenticated y service_role.
-- Se omite la asignaci?n original del rol a un usuario concreto por id y correo:
-- no se conserva esa sentencia ni datos personales.
-- SQL conservado como comentario hist?rico: ejecutarlo podr?a reemplazar
-- definiciones posteriores, especialmente perfil_rol_check. Revisar el esquema
-- vigente antes de cualquier reutilizaci?n. La autorizaci?n de traslados se
-- registra tambi?n en 2026-12-12_restaurar_traslados_reponedor.sql.
/*
alter table public.perfil drop constraint if exists perfil_rol_check;
alter table public.perfil add constraint perfil_rol_check
  check (rol in ('admin','gerente','cajero','vendedor','almacenero','operario','reponedor'));

create or replace function public.app_puede_inventariar()
returns boolean language sql stable security invoker
set search_path = pg_catalog, public, pg_temp as $$
  select coalesce(public.app_rol_actual() not in ('cajero','reponedor'), false);
$$;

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
*/
