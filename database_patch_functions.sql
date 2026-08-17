-- ============================================================================
-- AGNIDRISHTI — Database Spatial Functions Patch
-- Run this in the Supabase SQL editor to restore the PostGIS helper functions
-- ============================================================================

-- get_facility_geo_context: returns all geometries and entities for a facility in a single payload
create or replace function public.get_facility_geo_context(p_facility_id uuid)
returns jsonb
language plpgsql security definer stable set search_path = public
as $$
declare
  v_facility jsonb;
  v_assets jsonb;
  v_crit_infra jsonb;
  v_evac_points jsonb;
  v_access_routes jsonb;
  v_pop_cells jsonb;
begin
  -- 1. Fetch Facility Details
  select jsonb_build_object(
    'id', id,
    'name', name,
    'description', description,
    'address', address,
    'location', ST_AsGeoJSON(location)::jsonb,
    'boundary', case when boundary is not null then ST_AsGeoJSON(boundary)::jsonb else null end
  ) into v_facility
  from public.facilities
  where id = p_facility_id;

  -- 2. Fetch Assets
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'asset_type', asset_type,
    'status', status,
    'geojson', ST_AsGeoJSON(location)::jsonb
  )), '[]'::jsonb) into v_assets
  from public.assets
  where facility_id = p_facility_id;

  -- 3. Fetch Critical Infrastructure
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'infrastructure_type', infrastructure_type,
    'geojson', ST_AsGeoJSON(location)::jsonb,
    'capacity_people', capacity_people,
    'notes', notes
  )), '[]'::jsonb) into v_crit_infra
  from public.critical_infrastructure
  where facility_id = p_facility_id;

  -- 4. Fetch Evacuation Muster Points
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'geojson', ST_AsGeoJSON(location)::jsonb,
    'capacity_people', capacity_people,
    'notes', notes
  )), '[]'::jsonb) into v_evac_points
  from public.evacuation_points
  where facility_id = p_facility_id;

  -- 5. Fetch Access Routes
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'name', name,
    'route_type', route_type,
    'geojson', ST_AsGeoJSON(geom)::jsonb,
    'notes', notes
  )), '[]'::jsonb) into v_access_routes
  from public.access_routes
  where facility_id = p_facility_id;

  -- 6. Fetch Population Density Cells
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'geojson', ST_AsGeoJSON(cell_geom)::jsonb,
    'estimated_population', estimated_population,
    'source_note', source_note
  )), '[]'::jsonb) into v_pop_cells
  from public.population_cells
  where facility_id = p_facility_id;

  return jsonb_build_object(
    'facility', v_facility,
    'assets', v_assets,
    'critical_infrastructure', v_crit_infra,
    'evacuation_points', v_evac_points,
    'access_routes', v_access_routes,
    'population_cells', v_pop_cells
  );
end;
$$;

-- compute_hazard_exposure: populates affected_assets and estimated_population_exposed
create or replace function public.compute_hazard_exposure(
  p_simulation_result_id uuid,
  p_facility_id uuid,
  p_source_asset_id uuid
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_max_radius numeric;
  v_exposed_population integer := 0;
  v_assets_exposed jsonb;
begin
  -- Clear any previous affected assets for this simulation result
  delete from public.affected_assets where simulation_result_id = p_simulation_result_id;

  -- 1. Find max hazard zone distance
  select coalesce(max(distance_m), 0) into v_max_radius
  from public.hazard_zones
  where simulation_result_id = p_simulation_result_id;

  -- 2. Insert affected assets (all facility assets that fall inside any zone)
  insert into public.affected_assets (
    simulation_result_id,
    asset_id,
    hazard_zone_id,
    exposure_category,
    distance_from_source_m,
    is_domino_candidate,
    note
  )
  select
    p_simulation_result_id,
    a.id,
    hz.id,
    hz.severity,
    ST_Distance(a.location, src.location),
    case when hz.severity in ('extreme', 'high') then true else false end,
    'Potentially exposed to modeled consequence.'
  from public.assets a
  cross join public.assets src
  join public.hazard_zones hz on hz.simulation_result_id = p_simulation_result_id
  where src.id = p_source_asset_id
    and a.facility_id = p_facility_id
    and a.id <> p_source_asset_id
    -- check if asset location falls within the hazard zone polygon
    and ST_Covers(hz.geom, a.location)
  on conflict (simulation_result_id, asset_id, hazard_zone_id) do nothing;

  -- 3. Calculate population exposed (sum cells overlapping the hazard zones)
  select coalesce(sum(pc.estimated_population), 0) into v_exposed_population
  from public.population_cells pc
  join public.hazard_zones hz on hz.simulation_result_id = p_simulation_result_id
  where pc.facility_id = p_facility_id
    and ST_Intersects(pc.cell_geom, hz.geom);

  -- Update simulation result row
  update public.simulation_results
  set estimated_population_exposed = v_exposed_population
  where id = p_simulation_result_id;

  -- Build return payload of affected assets
  select coalesce(jsonb_agg(jsonb_build_object(
    'asset_id', asset_id,
    'exposure_category', exposure_category,
    'distance_from_source_m', distance_from_source_m
  )), '[]'::jsonb) into v_assets_exposed
  from public.affected_assets
  where simulation_result_id = p_simulation_result_id;

  return jsonb_build_object(
    'affectedAssets', v_assets_exposed,
    'estimatedPopulationExposed', v_exposed_population
  );
end;
$$;
