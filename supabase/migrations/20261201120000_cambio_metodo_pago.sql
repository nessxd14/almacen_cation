-- Caja: solicitud de cambio de método de pago (EFECTIVO / QR / TRANSFERENCIA).
--
-- El cajero pide corregir el método de un cobro (marcó efectivo y el cliente pagó por QR, o al revés);
-- Ness o el gerente (app_puede_anular()) lo aprueban o rechazan. Funciona como la anulación, pero más simple.
--
-- Requiere (ya aplicado): app_puede_anular(), app_rol_actual(), sesion_caja, venta, venta_pago,
--   movimiento_caja, banco_qr_movimiento, caja_operacion_vtd.
-- Estado: NO aplicada. Ness la aplica con el ritual de migraciones (ensayo en
--   supabase/ensayos/20261201120000_cambio_metodo_pago_ENSAYO.sql).
--
-- HALLAZGO que corrige el brief: resumen_turno NO lee venta_pago para las cifras por método ni para el
-- efectivo esperado: las saca de movimiento_caja (tipo VENTA, metodo). Por eso aprobar_solicitud_cambio_metodo
-- cambia la fila de movimiento_caja además de venta_pago; con solo venta_pago el desglose y el esperado
-- no se moverían. movimiento_caja no tiene trigger de UPDATE/DELETE, así que el cambio es una edición
-- en el lugar (lo que quedó auditado es la propia solicitud).
--
-- Límites conocidos (a revisar con Ness):
--  * Solo tickets con UNA línea de pago. Una sola constante lo controla: c_solo_un_pago en
--    solicitar_cambio_metodo_pago.
--  * Se excluyen las VTD vinculadas a una operación Caja–Almacén (caja_almacen.guardar_integridad las bloquea).
--  * Los eventos de Hermes se capturan al INSERTAR movimiento_caja; el cambio en el lugar no los regenera.
--  * sesion_caja.diferencia (si el turno ya se envió a revisión) conserva el valor que se calculó al cerrar;
--    Supervisión recalcula esperado − contado en vivo con resumen_turno.

create table if not exists public.caja_cambio_metodo_solicitud (
  id bigserial primary key,
  venta_pago_id bigint not null references public.venta_pago(id),
  venta_id bigint not null references public.venta(id),
  sesion_caja_id bigint not null references public.sesion_caja(id),
  metodo_anterior text not null,
  metodo_nuevo text not null check (metodo_nuevo in ('EFECTIVO','QR','TRANSFERENCIA')),
  monto numeric(12,2) not null,
  motivo_tipo text not null check (motivo_tipo in ('QR_MARCADO_EFECTIVO','EFECTIVO_MARCADO_QR','CLIENTE_CAMBIO','OTRO')),
  detalle text not null check (length(trim(detalle)) >= 10 and length(detalle) <= 300),
  estado text not null default 'SOLICITADA' check (estado in ('SOLICITADA','APROBADA','RECHAZADA','RETIRADA')),
  solicitado_por uuid not null default auth.uid(),
  solicitado_en timestamptz not null default now(),
  resuelto_por uuid,
  resuelto_en timestamptz,
  nota_resolucion text,
  check (metodo_anterior in ('EFECTIVO','QR','TRANSFERENCIA') and metodo_anterior <> metodo_nuevo)
);

-- Una sola solicitud abierta por pago.
create unique index if not exists caja_cambio_metodo_abierta_uq
  on public.caja_cambio_metodo_solicitud (venta_pago_id) where estado = 'SOLICITADA';
create index if not exists caja_cambio_metodo_sesion_idx
  on public.caja_cambio_metodo_solicitud (sesion_caja_id, estado);

-- RLS activa y sin políticas: se lee y escribe solo a través de las RPC (security definer).
alter table public.caja_cambio_metodo_solicitud enable row level security;
revoke all on table public.caja_cambio_metodo_solicitud from anon, authenticated, public;
revoke all on sequence public.caja_cambio_metodo_solicitud_id_seq from anon, authenticated, public;

-- ---------------------------------------------------------------------------------------------
-- solicitar
-- ---------------------------------------------------------------------------------------------
create or replace function public.solicitar_cambio_metodo_pago(
  p_venta_pago_id bigint, p_metodo_nuevo text, p_motivo_tipo text, p_detalle text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  -- v1: solo tickets con una línea de pago. Cambiar a false para aceptar pagos mixtos.
  c_solo_un_pago constant boolean := true;
  v_uid uuid := auth.uid();
  v_rol text := app_rol_actual();
  v_aprobador boolean := app_puede_anular();
  v_pago venta_pago%rowtype;
  v_venta venta%rowtype;
  v_ses sesion_caja%rowtype;
  v_n int;
  v_ses_id bigint;
  v_detalle text := btrim(coalesce(p_detalle, ''));
  v_numero text;
  v_id bigint;
begin
  if v_uid is null or v_rol is null or v_rol not in ('cajero', 'admin', 'gerente') then
    raise exception 'Tu cuenta no puede solicitar cambios de método de pago.' using errcode = 'insufficient_privilege';
  end if;
  if p_metodo_nuevo is null or p_metodo_nuevo not in ('EFECTIVO', 'QR', 'TRANSFERENCIA') then
    raise exception 'El método nuevo debe ser EFECTIVO, QR o TRANSFERENCIA.' using errcode = 'check_violation';
  end if;
  if p_motivo_tipo is null or p_motivo_tipo not in ('QR_MARCADO_EFECTIVO', 'EFECTIVO_MARCADO_QR', 'CLIENTE_CAMBIO', 'OTRO') then
    raise exception 'Elige el motivo del cambio.' using errcode = 'check_violation';
  end if;
  if length(v_detalle) < 10 or length(v_detalle) > 300 then
    raise exception 'Escribe el detalle del cambio (entre 10 y 300 caracteres).' using errcode = 'check_violation';
  end if;

  select * into v_pago from venta_pago where id = p_venta_pago_id for update;
  if not found then
    raise exception 'El pago % no existe.', p_venta_pago_id;
  end if;
  select * into v_venta from venta where id = v_pago.venta_id for update;
  v_numero := coalesce(v_venta.numero, '#' || v_venta.id);
  if v_venta.estado::text <> 'COMPLETADA' then
    raise exception '% está en estado % y no admite cambios de método.', v_numero, v_venta.estado;
  end if;
  if v_pago.metodo::text not in ('EFECTIVO', 'QR', 'TRANSFERENCIA') then
    raise exception 'Solo se puede cambiar un pago en efectivo, QR o transferencia.';
  end if;
  if v_pago.metodo::text = p_metodo_nuevo then
    raise exception 'El método nuevo debe ser distinto del actual (%).', v_pago.metodo;
  end if;
  if v_pago.estado_verificacion = 'RECHAZADO' then
    raise exception 'El pago de % fue rechazado; no se puede cambiar su método.', v_numero;
  end if;
  if c_solo_un_pago and (select count(*) from venta_pago where venta_id = v_pago.venta_id) <> 1 then
    raise exception 'Ticket con pago mixto: pide la corrección al gerente.';
  end if;
  if exists (select 1 from caja_operacion_vtd where venta_id = v_pago.venta_id) then
    raise exception '% está vinculada a una operación de Almacén; se corrige desde esa operación.', v_numero;
  end if;

  -- El cobro es el movimiento de caja VENTA que coincide en método y monto: de ahí sale el turno.
  select count(*), min(sesion_caja_id) into v_n, v_ses_id from movimiento_caja
   where venta_id = v_pago.venta_id and tipo = 'VENTA' and metodo = v_pago.metodo and monto = v_pago.monto;
  if v_n <> 1 then
    raise exception 'No se encontró el movimiento de caja de este cobro (%).', v_numero;
  end if;
  select * into v_ses from sesion_caja where id = v_ses_id;
  if v_ses.estado::text not in ('ABIERTA', 'EN_REVISION') then
    raise exception 'El turno ya cerró.';
  end if;
  if not v_aprobador and v_ses.cajero_id is distinct from v_uid then
    raise exception 'Solo el cajero de ese turno puede pedir el cambio.' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from caja_cambio_metodo_solicitud where venta_pago_id = p_venta_pago_id and estado = 'SOLICITADA') then
    raise exception 'Ya hay una solicitud de cambio de método pendiente para %.', v_numero;
  end if;

  begin
    insert into caja_cambio_metodo_solicitud (venta_pago_id, venta_id, sesion_caja_id, metodo_anterior, metodo_nuevo, monto,
                                              motivo_tipo, detalle, solicitado_por)
    values (p_venta_pago_id, v_pago.venta_id, v_ses_id, v_pago.metodo::text, p_metodo_nuevo, v_pago.monto,
            p_motivo_tipo, v_detalle, v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'Ya hay una solicitud de cambio de método pendiente para %.', v_numero;
  end;
  return jsonb_build_object('solicitud_id', v_id, 'venta_id', v_pago.venta_id, 'numero', v_numero, 'estado', 'SOLICITADA');
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- retirar (solo quien la pidió, mientras esté SOLICITADA)
-- ---------------------------------------------------------------------------------------------
create or replace function public.retirar_solicitud_cambio_metodo(p_solicitud_id bigint)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id bigint;
begin
  update caja_cambio_metodo_solicitud
     set estado = 'RETIRADA', resuelto_por = auth.uid(), resuelto_en = now()
   where id = p_solicitud_id and estado = 'SOLICITADA' and solicitado_por = auth.uid()
  returning id into v_id;
  if v_id is null then
    raise exception 'La solicitud % no está pendiente o no es tuya.', p_solicitud_id;
  end if;
  return jsonb_build_object('solicitud_id', v_id, 'estado', 'RETIRADA');
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- aprobar: una sola transacción
-- ---------------------------------------------------------------------------------------------
create or replace function public.aprobar_solicitud_cambio_metodo(p_solicitud_id bigint, p_nota text default null)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_sol caja_cambio_metodo_solicitud%rowtype;
  v_pago venta_pago%rowtype;
  v_ses sesion_caja%rowtype;
  v_n int;
  v_mov bigint;
  v_estado_nuevo text;
begin
  if not app_puede_anular() then
    raise exception 'Solo Ness o el gerente pueden resolver solicitudes de cambio de método.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_sol from caja_cambio_metodo_solicitud where id = p_solicitud_id and estado = 'SOLICITADA' for update;
  if not found then
    raise exception 'La solicitud % ya no está pendiente.', p_solicitud_id;
  end if;
  select * into v_pago from venta_pago where id = v_sol.venta_pago_id for update;
  if not found or v_pago.metodo::text <> v_sol.metodo_anterior or v_pago.monto <> v_sol.monto then
    raise exception 'El pago cambió desde que se pidió. Rechaza la solicitud y pide una nueva.';
  end if;
  if not exists (select 1 from venta where id = v_sol.venta_id and estado::text = 'COMPLETADA') then
    raise exception 'La venta ya no está completada.';
  end if;
  select * into v_ses from sesion_caja where id = v_sol.sesion_caja_id for update;
  if v_ses.estado::text not in ('ABIERTA', 'EN_REVISION') then
    raise exception 'El turno ya cerró.';
  end if;

  -- resumen_turno y el efectivo esperado leen movimiento_caja: se mueve el cobro ahí.
  select count(*), min(id) into v_n, v_mov from movimiento_caja
   where venta_id = v_sol.venta_id and sesion_caja_id = v_sol.sesion_caja_id and tipo = 'VENTA'
     and metodo = v_pago.metodo and monto = v_pago.monto;
  if v_n <> 1 then
    raise exception 'No se encontró el movimiento de caja de este cobro.';
  end if;
  update movimiento_caja set metodo = v_sol.metodo_nuevo::metodo_pago where id = v_mov;

  -- Digital → pendiente de verificación; efectivo → NO_APLICA (el valor que usan hoy los pagos en efectivo).
  v_estado_nuevo := case when v_sol.metodo_nuevo in ('QR', 'TRANSFERENCIA') then 'PENDIENTE' else 'NO_APLICA' end;
  update venta_pago
     set metodo = v_sol.metodo_nuevo::metodo_pago,
         estado_verificacion = v_estado_nuevo,
         verificado_en = null, verificado_por = null,
         referencia = case when v_sol.metodo_anterior = 'EFECTIVO' then referencia else null end,
         recibido = case when v_sol.metodo_nuevo = 'EFECTIVO' then monto else null end
   where id = v_pago.id;

  -- Al salir de QR se suelta el movimiento del banco que estuviera vinculado.
  if v_sol.metodo_anterior = 'QR' then
    update banco_qr_movimiento set venta_pago_id = null, vinculado_en = null, vinculado_por = null
     where venta_pago_id = v_pago.id;
  end if;

  update caja_cambio_metodo_solicitud
     set estado = 'APROBADA', resuelto_por = auth.uid(), resuelto_en = now(), nota_resolucion = nullif(btrim(coalesce(p_nota, '')), '')
   where id = v_sol.id;
  return jsonb_build_object('solicitud_id', v_sol.id, 'estado', 'APROBADA', 'venta_id', v_sol.venta_id,
                            'metodo_anterior', v_sol.metodo_anterior, 'metodo_nuevo', v_sol.metodo_nuevo);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- rechazar
-- ---------------------------------------------------------------------------------------------
create or replace function public.rechazar_solicitud_cambio_metodo(p_solicitud_id bigint, p_nota text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_id bigint;
begin
  if not app_puede_anular() then
    raise exception 'Solo Ness o el gerente pueden resolver solicitudes de cambio de método.' using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_nota, ''))) < 5 then
    raise exception 'Indica al cajero por qué se rechaza (mínimo 5 caracteres).' using errcode = 'check_violation';
  end if;
  update caja_cambio_metodo_solicitud
     set estado = 'RECHAZADA', resuelto_por = auth.uid(), resuelto_en = now(), nota_resolucion = btrim(p_nota)
   where id = p_solicitud_id and estado = 'SOLICITADA'
  returning id into v_id;
  if v_id is null then
    raise exception 'La solicitud % ya no está pendiente.', p_solicitud_id;
  end if;
  return jsonb_build_object('solicitud_id', v_id, 'estado', 'RECHAZADA');
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- listar: aprobadores ven todo; los demás solo lo suyo
-- banco_hint (solo SOLICITADA): misma tolerancia que sugerirPagosQr (±2 %, mín. Bs 1, ±10 min).
--   QR_ENCONTRADO   → el método nuevo es QR y hay un movimiento sin vincular que coincide.
--   SIN_QR_EN_BANCO → el método anterior era QR y no hay ningún movimiento (ni vinculado ni suelto).
--   NO_ENCONTRADO   → cualquier otro caso: hay que revisar antes de aprobar.
-- ---------------------------------------------------------------------------------------------
create or replace function public.listar_solicitudes_cambio_metodo(p_estado text default null, p_limite integer default 50)
returns jsonb
language sql stable security definer set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(to_jsonb(r) order by r.solicitado_en desc), '[]'::jsonb)
  from (
    select a.id, a.venta_id, v.numero, c.nombre as cliente, a.venta_pago_id, a.sesion_caja_id,
           s.estado::text as sesion_estado, a.metodo_anterior, a.metodo_nuevo, a.monto, a.motivo_tipo, a.detalle,
           a.estado, sp.email as solicitado_por, a.solicitado_en, rp.email as resuelto_por, a.resuelto_en,
           a.nota_resolucion, vp.creado_en as cobro_en,
           case when a.estado <> 'SOLICITADA' then null
                when a.metodo_nuevo = 'QR' and m.id is not null
                  then jsonb_build_object('tipo', 'QR_ENCONTRADO', 'importe', m.importe, 'fecha', m.fecha_transaccion, 'banco_id', m.banco_id)
                when a.metodo_anterior = 'QR' and m.id is null
                     and not exists (select 1 from banco_qr_movimiento b where b.venta_pago_id = a.venta_pago_id)
                  then jsonb_build_object('tipo', 'SIN_QR_EN_BANCO')
                else jsonb_build_object('tipo', 'NO_ENCONTRADO')
           end as banco_hint
      from caja_cambio_metodo_solicitud a
      join venta v on v.id = a.venta_id
      join venta_pago vp on vp.id = a.venta_pago_id
      join sesion_caja s on s.id = a.sesion_caja_id
      left join cliente c on c.id = v.cliente_id
      left join perfil sp on sp.id = a.solicitado_por
      left join perfil rp on rp.id = a.resuelto_por
      left join lateral (
        select b.id, b.importe, b.fecha_transaccion, b.banco_id
          from banco_qr_movimiento b
         where a.estado = 'SOLICITADA' and b.venta_pago_id is null
           and abs(b.importe - a.monto) <= greatest(1, a.monto * 0.02)
           and abs(extract(epoch from (b.fecha_transaccion - vp.creado_en))) <= 600
         order by abs(b.importe - a.monto), abs(extract(epoch from (b.fecha_transaccion - vp.creado_en)))
         limit 1
      ) m on true
     where (p_estado is null or a.estado = p_estado)
       and (public.app_puede_anular() or a.solicitado_por = auth.uid())
     order by a.solicitado_en desc
     limit greatest(1, least(coalesce(p_limite, 50), 200))
  ) r;
$$;

-- Supabase no respeta los default privileges en funciones: se cierran a mano.
revoke all on function public.solicitar_cambio_metodo_pago(bigint, text, text, text) from anon, public;
revoke all on function public.retirar_solicitud_cambio_metodo(bigint) from anon, public;
revoke all on function public.aprobar_solicitud_cambio_metodo(bigint, text) from anon, public;
revoke all on function public.rechazar_solicitud_cambio_metodo(bigint, text) from anon, public;
revoke all on function public.listar_solicitudes_cambio_metodo(text, integer) from anon, public;
grant execute on function public.solicitar_cambio_metodo_pago(bigint, text, text, text) to authenticated, service_role;
grant execute on function public.retirar_solicitud_cambio_metodo(bigint) to authenticated, service_role;
grant execute on function public.aprobar_solicitud_cambio_metodo(bigint, text) to authenticated, service_role;
grant execute on function public.rechazar_solicitud_cambio_metodo(bigint, text) to authenticated, service_role;
grant execute on function public.listar_solicitudes_cambio_metodo(text, integer) to authenticated, service_role;
