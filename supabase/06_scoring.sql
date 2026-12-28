-- RxSite step 6: scoring. Run files 01 to 05 first.
-- Safe to run more than once, but a second run puts the weights, limits and advice
-- below back into the tables. Change them here first, then run the file.
begin;

-- One row per factor. PLACEHOLDER weights until expert (AHP) judgments exist.
create table if not exists public.criteria (
  id text primary key,
  position smallint not null,
  label text not null,
  weight numeric not null check (weight >= 0),
  low_limit smallint not null check (low_limit between 0 and 100), -- advice shows below this score
  advice text not null,
  is_sample boolean not null -- true: the weight is made up; false: it comes from experts
);

-- Turns a measurement into 0 (at worst) to 100 (at best). PLACEHOLDERS: roughly the
-- 10th and 90th percentile of 250 random places in Pasig with a 500 m radius, rounded.
create table if not exists public.cutoffs (
  measure text primary key,
  worst numeric not null,
  best numeric not null check (best <> worst)
);

-- Visitors can read these tables and do nothing else.
alter table public.criteria enable row level security;
alter table public.cutoffs enable row level security;
revoke all on public.criteria, public.cutoffs from anon, authenticated;
grant select on public.criteria, public.cutoffs to anon, authenticated;
drop policy if exists "Anyone can read criteria" on public.criteria;
create policy "Anyone can read criteria" on public.criteria
  for select to anon, authenticated using (true);
drop policy if exists "Anyone can read cutoffs" on public.cutoffs;
create policy "Anyone can read cutoffs" on public.cutoffs
  for select to anon, authenticated using (true);

insert into public.criteria (id, position, label, weight, low_limit, advice, is_sample) values
  ('population', 1, 'Population', 0.25, 40, 'Few people live nearby. Check if workers, students or passers-by could make up for it.', true),
  ('accessibility', 2, 'Accessibility', 0.20, 40, 'The site is far from a main road or has few public roads around it. Look for a spot closer to a main road.', true),
  ('competition', 3, 'Competition', 0.20, 40, 'There are already many pharmacies for the number of people here. Plan how yours would stand out, or try another area.', true),
  ('land_use', 4, 'Land use', 0.15, 60, 'The zoning may not allow a drugstore here. Confirm with Pasig City Hall before spending money on this site.', true),
  ('flood', 5, 'Flood', 0.10, 40, 'This spot can flood deeply in a severe (100-year) flood. Check past floods and plan to keep medicines above flood level.', true),
  ('amenities', 6, 'Amenities', 0.10, 40, 'Few hospitals, clinics, schools, shops or transport stops are nearby, so fewer people may pass by.', true)
on conflict (id) do update set
  position = excluded.position, label = excluded.label, weight = excluded.weight,
  low_limit = excluded.low_limit, advice = excluded.advice, is_sample = excluded.is_sample;

insert into public.cutoffs (measure, worst, best) values
  ('main_road_m', 500, 50),
  ('road_km_per_km2', 5, 20),
  ('people_per_km2', 8000, 36000),
  ('seniors_per_km2', 800, 2300),
  ('pharmacies_per_10000', 5, 0),
  ('amenities_per_km2', 0, 30)
on conflict (measure) do update set worst = excluded.worst, best = excluded.best;

create or replace function public.scale_score(p_measure text, p_value double precision)
returns double precision
language sql stable set search_path = ''
as $$
  select least(100, greatest(0, 100 * (p_value - worst::float8) / (best::float8 - worst::float8)))
  from public.cutoffs where measure = p_measure
$$;

create or replace function public.score_site(p_lat double precision, p_lng double precision, p_radius integer)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  spot extensions.geometry;    -- the pin
  spot_m extensions.geometry;  -- the pin, in metres (UTM zone 51N)
  circle extensions.geometry;
  circle_m extensions.geometry;
  inside_m extensions.geometry; -- the part of the circle inside Pasig, in metres
  inside extensions.geometry;
  km2 double precision;
  people double precision;
  seniors double precision;
  road_km double precision;
  road_m double precision;
  road_name text;
  pharmacies integer;
  pharmacies_outside integer;
  amenities integer;
  flood_level integer;
  zone_name text;
  zone_rule text;
  unavailable jsonb;
  scores jsonb;
  result jsonb;
begin
  if p_lat is null or p_lng is null or p_radius is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'A valid location and radius are needed.' using errcode = '22023';
  end if;
  if p_radius not between 250 and 2000 then
    raise exception 'The radius must be from 250 to 2000 metres.' using errcode = '22023';
  end if;

  spot := extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326);
  if not exists (select 1 from public.barangays b where extensions.ST_Intersects(b.shape, spot)) then
    raise exception 'That spot is outside Pasig City.' using errcode = '22023';
  end if;
  spot_m := extensions.ST_Transform(spot, 32651);
  circle_m := extensions.ST_Buffer(spot_m, p_radius, 32);
  circle := extensions.ST_Transform(circle_m, 4326);

  -- People are assumed to be spread evenly inside each barangay.
  select extensions.ST_Union(part.g),
         sum(part.population * extensions.ST_Area(part.g) / part.whole),
         sum(part.seniors * extensions.ST_Area(part.g) / part.whole)
    into inside_m, people, seniors
  from (
    select b.population, b.seniors, extensions.ST_Area(m.g) as whole,
           extensions.ST_Intersection(m.g, circle_m) as g
    from public.barangays b
    cross join lateral (select extensions.ST_Transform(b.shape, 32651) as g) m
    where extensions.ST_Intersects(b.shape, circle)
  ) part;
  km2 := extensions.ST_Area(inside_m) / 1000000;
  inside := extensions.ST_Transform(inside_m, 4326);

  select coalesce(sum(extensions.ST_Length(extensions.ST_Intersection(extensions.ST_Transform(r.shape, 32651), inside_m))), 0) / 1000
    into road_km
  from public.roads r where extensions.ST_Intersects(r.shape, circle);

  select extensions.ST_Distance(extensions.ST_Transform(r.shape, 32651), spot_m), r.name
    into road_m, road_name
  from public.roads r
  where r.road_type in ('motorway', 'trunk', 'primary', 'secondary')
  order by 1 limit 1;

  -- Only places inside Pasig are scored, because population is known only there.
  select count(*) filter (where p.kind = 'pharmacy' and x.in_pasig),
         count(*) filter (where p.kind = 'pharmacy' and not x.in_pasig),
         count(*) filter (where p.kind <> 'pharmacy' and x.in_pasig)
    into pharmacies, pharmacies_outside, amenities
  from public.places p
  cross join lateral (select extensions.ST_Intersects(p.shape, inside) as in_pasig) x
  where extensions.ST_Intersects(p.shape, circle);

  select coalesce(max(f.level), 0) into flood_level
  from public.flood_zones f where extensions.ST_Intersects(f.shape, spot);

  select z.zone, z.drugstores into zone_name, zone_rule
  from public.zoning_zones z where extensions.ST_Intersects(z.shape, spot)
  order by z.id limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'name', a.name) order by a.kind, a.name), '[]')
    into unavailable
  from public.unavailable_areas a where extensions.ST_Intersects(a.shape, spot);

  scores := jsonb_build_object(
    'population', (public.scale_score('people_per_km2', people / km2) + public.scale_score('seniors_per_km2', seniors / km2)) / 2,
    'accessibility', (public.scale_score('main_road_m', road_m) + public.scale_score('road_km_per_km2', road_km / km2)) / 2,
    'competition', public.scale_score('pharmacies_per_10000', pharmacies * 10000 / greatest(people, 1)),
    'land_use', case zone_rule when 'listed' then 100 when 'check' then 50 else 0 end,
    'flood', case flood_level when 0 then 100 when 1 then 70 when 2 then 35 else 0 end,
    'amenities', public.scale_score('amenities_per_km2', amenities / km2)
  );

  select jsonb_build_object(
    'overall', round((sum(c.weight * s.score) / sum(c.weight))::numeric, 1),
    'sample_weights', bool_or(c.is_sample),
    'factors', jsonb_agg(jsonb_build_object(
      'id', c.id, 'label', c.label, 'weight', c.weight, 'score', round(s.score::numeric, 1),
      'advice', case when s.score < c.low_limit then c.advice end) order by c.position)
  ) into result
  from public.criteria c
  cross join lateral (select (scores ->> c.id)::float8 as score) s;

  return result || jsonb_build_object('facts', jsonb_build_object(
    'people', round(people), 'seniors', round(seniors),
    'pharmacies', pharmacies, 'pharmacies_outside_pasig', pharmacies_outside,
    'amenities', amenities, 'road_km', round(road_km::numeric, 2),
    'main_road_m', round(road_m), 'main_road_name', road_name,
    'flood_level', flood_level, 'zone', zone_name, 'drugstores', zone_rule,
    'unavailable', unavailable, 'km2_in_pasig', round(km2::numeric, 3)));
end
$$;

-- Visitors can use the scoring function. It runs with their own read-only rights.
revoke all on function public.scale_score(text, double precision) from public;
revoke all on function public.score_site(double precision, double precision, integer) from public;
grant execute on function public.scale_score(text, double precision) to anon, authenticated;
grant execute on function public.score_site(double precision, double precision, integer) to anon, authenticated;

commit;

-- Expected result: one row with an overall score and six factors.
select public.score_site(14.5745, 121.0965, 500);
