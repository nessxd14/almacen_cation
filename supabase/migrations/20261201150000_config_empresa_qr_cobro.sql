-- Cobro con QR estático: QR fijo de la tienda en config_empresa.
-- Requiere: config_empresa (policy config_empresa_write_admin: solo admin actualiza) y el bucket
--   documentos-empresa (sin bucket nuevo; el archivo se guarda como qr-cobro.{ext}, igual que sello_url).
-- Estado: NO aplicada. Ness la aplica con el ritual (ensayo en supabase/ensayos/..._ENSAYO.sql).
-- Las columnas heredan la policy de UPDATE de la tabla (app_es_admin()): no se agregan policies.
-- qr_modo: ESTATICO hoy; API_BNB queda como valor válido para cuando el BNB entregue el acceso.
-- qr_cobro_actualizado_por no estaba en el brief: hace falta para mostrar «Actualizado el … por …».
alter table public.config_empresa
  add column if not exists qr_cobro_url text,
  add column if not exists qr_cobro_titular text,
  add column if not exists qr_cobro_actualizado_en timestamptz,
  add column if not exists qr_cobro_actualizado_por text,
  add column if not exists qr_modo text not null default 'ESTATICO';

alter table public.config_empresa
  add constraint config_empresa_qr_modo_valido check (qr_modo in ('ESTATICO', 'API_BNB'));
