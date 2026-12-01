-- Ensayo de 20261201150000_config_empresa_qr_cobro: aplica la migración y comprueba dentro de una transacción.
-- Termina SIEMPRE en excepción (el mensaje trae los resultados) y no deja nada en la base.
begin;
alter table public.config_empresa
  add column if not exists qr_cobro_url text,
  add column if not exists qr_cobro_titular text,
  add column if not exists qr_cobro_actualizado_en timestamptz,
  add column if not exists qr_cobro_actualizado_por text,
  add column if not exists qr_modo text not null default 'ESTATICO';
alter table public.config_empresa
  add constraint config_empresa_qr_modo_valido check (qr_modo in ('ESTATICO', 'API_BNB'));
do $$
declare v_modo text; v_rechazo text; v_pol text; v_cols int;
begin
  select qr_modo into v_modo from public.config_empresa order by id limit 1;
  begin
    update public.config_empresa set qr_modo = 'OTRO' where id = (select min(id) from public.config_empresa);
    v_rechazo := 'NO RECHAZÓ';
  exception when check_violation then v_rechazo := 'check_violation ok';
  end;
  select string_agg(policyname || ':' || cmd, ', ') into v_pol from pg_policies where tablename = 'config_empresa';
  select count(*) into v_cols from information_schema.columns where table_name = 'config_empresa' and column_name like 'qr_%';
  raise exception 'Ensayo QR cobro: modo actual=%, modo inválido=%, columnas qr_*=%, policies=%', v_modo, v_rechazo, v_cols, v_pol;
end $$;
rollback;
