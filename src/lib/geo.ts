import { supabase } from "./supabase";
import { parseEwkb } from "./ewkb";

export async function fetchFacilityGeoContext(facilityId: string) {
  try {
    // 1. Try calling the RPC first
    const { data, error } = await supabase.rpc("get_facility_geo_context", { p_facility_id: facilityId });
    if (!error && data) {
      return data;
    }
    
    // If PGRST202 (not found) or other database function error, fall back to manual tables select
    console.warn("RPC get_facility_geo_context failed or is missing, executing manual fallback queries...");
  } catch (e) {
    console.warn("RPC exception, executing manual fallback queries:", e);
  }

  // MANUAL FALLBACK LAYER
  const [
    { data: facility },
    { data: assets },
    { data: critInfra },
    { data: evacPoints },
    { data: accessRoutes },
    { data: popCells }
  ] = await Promise.all([
    supabase.from("facilities").select("*").eq("id", facilityId).single(),
    supabase.from("assets").select("*").eq("facility_id", facilityId),
    supabase.from("critical_infrastructure").select("*").eq("facility_id", facilityId),
    supabase.from("evacuation_points").select("*").eq("facility_id", facilityId),
    supabase.from("access_routes").select("*").eq("facility_id", facilityId),
    supabase.from("population_cells").select("*").eq("facility_id", facilityId),
  ]);

  return {
    facility: facility ? {
      ...facility,
      location: parseEwkb(facility.location),
      boundary: facility.boundary ? parseEwkb(facility.boundary) : null
    } : null,
    assets: (assets || []).map((a) => ({
      id: a.id,
      name: a.name,
      asset_type: a.asset_type,
      status: a.status || "normal",
      material: a.material,
      geojson: parseEwkb(a.location)
    })),
    critical_infrastructure: (critInfra || []).map((c) => ({
      id: c.id,
      name: c.name,
      infrastructure_type: c.infrastructure_type,
      geojson: parseEwkb(c.location),
      capacity_people: c.capacity_people,
      notes: c.notes
    })),
    evacuation_points: (evacPoints || []).map((e) => ({
      id: e.id,
      name: e.name,
      geojson: parseEwkb(e.location),
      capacity_people: e.capacity_people,
      notes: e.notes
    })),
    access_routes: (accessRoutes || []).map((r) => ({
      id: r.id,
      name: r.name,
      route_type: r.route_type,
      geojson: parseEwkb(r.geom),
      notes: r.notes
    })),
    population_cells: (popCells || []).map((p) => ({
      id: p.id,
      geojson: parseEwkb(p.cell_geom),
      estimated_population: p.estimated_population,
      source_note: p.source_note
    }))
  };
}
