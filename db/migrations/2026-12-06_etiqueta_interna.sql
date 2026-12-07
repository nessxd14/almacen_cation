-- Etiqueta interna de abastecimiento (importado | temporada | continuo).
-- Solo uso interno: no sale en facturas ni cotizaciones.
--
-- BLOQUEA EL PR: el catálogo pide las columnas nuevas. Aplicar ANTES del merge.
-- Ritual: ensayo (begin; <este archivo>; verificación con raise exception) y
-- después aplicar.
--
-- Permisos: no se agrega gate propio. La única política de public.producto es
-- auth_all (ALL, authenticated, true): admin y almacenero ya pueden actualizar
-- productos, y precio_solo_admin solo mira las columnas de precio.
--
-- catalogo_version_bump_cambio NO se toca: estas columnas no van al Seller.

-- 1. Columnas y coherencia
alter table public.producto
  add column etiqueta_interna text,
  add column temporada text;

alter table public.producto
  add constraint producto_etiqueta_interna_valida
    check (etiqueta_interna in ('importado', 'temporada', 'continuo')),
  add constraint producto_temporada_coherente
    check ((temporada is not null) = (etiqueta_interna is not distinct from 'temporada')),
  add constraint producto_temporada_recortada
    check (temporada is null or (temporada <> '' and temporada = btrim(temporada)));

-- 2. Un libro siempre es stock continuo
create or replace function public.trg_producto_etiqueta_libro()
returns trigger language plpgsql
set search_path = pg_catalog as $$
begin
  if new.tipo = 'libro' then
    new.etiqueta_interna := 'continuo';
    new.temporada := null;
  end if;
  return new;
end $$;
revoke all on function public.trg_producto_etiqueta_libro() from public, anon;
grant execute on function public.trg_producto_etiqueta_libro() to authenticated, service_role;

create trigger producto_etiqueta_libro
  before insert or update of tipo, etiqueta_interna on public.producto
  for each row execute function public.trg_producto_etiqueta_libro();

update public.producto set etiqueta_interna = 'continuo' where tipo = 'libro';

-- 3. Búsqueda de parecidos
create extension if not exists pg_trgm with schema extensions;

create index producto_nombre_trgm_idx
  on public.producto using gin (lower(nombre) extensions.gin_trgm_ops)
  where activo;

-- 4. RPCs
create or replace function public.temporadas_en_uso()
returns table (temporada text, productos bigint)
language sql stable security invoker
set search_path = pg_catalog, public as $$
  select p.temporada, count(*) as productos
  from public.producto p
  where p.activo and p.temporada is not null
  group by p.temporada
  order by count(*) desc, p.temporada
$$;
revoke all on function public.temporadas_en_uso() from public, anon;
grant execute on function public.temporadas_en_uso() to authenticated, service_role;

-- El operador % (umbral por defecto de pg_trgm = 0.3) permite usar el índice.
-- El stock excluye las ubicaciones que no cuentan como disponible, igual que el catálogo.
create or replace function public.productos_parecidos(
  p_nombre text,
  p_tipo text,
  p_excluir_id bigint default null,
  p_limit int default 5
)
returns table (
  id bigint,
  nombre text,
  marca text,
  imagen_miniatura_url text,
  stock_total numeric,
  etiqueta_interna text,
  temporada text,
  similitud real
)
language sql stable security invoker
set search_path = pg_catalog, public, extensions as $$
  with candidatos as (
    select p.id, p.nombre::text as nombre, p.marca::text as marca, p.imagen_miniatura_url,
           p.etiqueta_interna, p.temporada,
           similarity(lower(p.nombre), lower(btrim(p_nombre))) as similitud
    from public.producto p
    where p.activo
      and lower(p.nombre) % lower(btrim(p_nombre))
      and p.tipo = p_tipo
      and p.id is distinct from p_excluir_id
    order by similitud desc, p.id
    limit least(greatest(coalesce(p_limit, 5), 1), 20)
  )
  select c.id, c.nombre, c.marca, c.imagen_miniatura_url,
         coalesce((
           select sum(sa.cantidad_base)
           from public.stock_actual sa
           join public.ubicacion u on u.id = sa.ubicacion_id
           where sa.producto_id = c.id and u.excluye_disponible is not true
         ), 0) as stock_total,
         c.etiqueta_interna, c.temporada, c.similitud
  from candidatos c
  where c.similitud >= 0.3
  order by c.similitud desc, c.id
$$;
revoke all on function public.productos_parecidos(text, text, bigint, int) from public, anon;
grant execute on function public.productos_parecidos(text, text, bigint, int) to authenticated, service_role;

notify pgrst, 'reload schema';

-- Verificación posterior (SELECT limpio en otra sesión):
--   select etiqueta_interna, count(*) from public.producto group by 1;
--   select * from public.temporadas_en_uso();
--   select nombre, similitud from public.productos_parecidos('cuaderno', 'producto');
