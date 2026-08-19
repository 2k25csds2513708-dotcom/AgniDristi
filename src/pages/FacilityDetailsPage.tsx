import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { BaseMap } from "../components/map/BaseMap";
import { ListFilter, Map, Layers } from "lucide-react";
import { formatNumber } from "../lib/utils";
import { extractCenter } from "../lib/geoparse";
import { fetchFacilityGeoContext } from "../lib/geo";

export default function FacilityDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const mapZoom = 15;
  const [showPopCells, setShowPopCells] = useState(true);

  // Queries
  const { data: facility } = useQuery({
    queryKey: ["facility", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("facilities").select("*").eq("id", id).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: geoContext, isLoading: geoLoading } = useQuery({
    queryKey: ["facility-geo", id],
    queryFn: async () => {
      if (!id) return null;
      return await fetchFacilityGeoContext(id);
    },
    enabled: !!id,
  });

  const { data: assets } = useQuery({
    queryKey: ["assets", "by-facility", id],
    queryFn: async () => {
      const { data, error } = await supabase.from("assets").select("*").eq("facility_id", id).order("name");
      if (error) throw error;
      return data || [];
    },
  });

  const { data: connections } = useQuery({
    queryKey: ["asset-connections", "by-facility", id],
    queryFn: async () => {
      // Fetch connections by joining assets
      const { data } = await supabase
        .from("asset_connections")
        .select("*, asset_id_a(facility_id)")
        .eq("asset_id_a.facility_id", id);
      return data || [];
    },
  });

  if (geoLoading || !facility) {
    return (
      <div className="p-8 space-y-6">
        <div className="h-8 w-64 bg-surface animate-pulse rounded" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 h-[500px] bg-surface animate-pulse rounded-md border border-border" />
          <div className="lg:col-span-4 h-[500px] bg-surface animate-pulse rounded-md border border-border" />
        </div>
      </div>
    );
  }

  // Parse facility coordinate
  const mapCenter: [number, number] = extractCenter(geoContext?.facility?.location);

  const assetsWithGeo = assets?.map((a) => {
    const match = geoContext?.assets?.find((ga: any) => ga.id === a.id);
    return {
      ...a,
      geojson: match ? match.geojson : null,
    };
  }) || [];

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      {/* Header bar */}
      <div className="flex justify-between items-center">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">{facility.name}</h1>
            <span className="font-mono text-xs text-accent bg-accent/15 border border-accent/20 px-2.5 py-0.5 rounded-full uppercase tracking-wider">DEMO</span>
          </div>
          <p className="text-text-secondary text-xs mt-1">{facility.address}</p>
        </div>
        <Link
          to={`/scenarios/new`}
          className="bg-accent hover:bg-accent/80 text-base font-semibold uppercase tracking-wider px-4 py-2.5 rounded-md transition-all text-xs"
        >
          Build Incident Scenario
        </Link>
      </div>

      {/* Main Map & HUD Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[550px]">
        {/* Map Panel (8 cols) */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-md overflow-hidden relative flex flex-col h-full">
          <div className="bg-base border-b border-border px-6 py-3 flex justify-between items-center z-10">
            <div className="flex items-center gap-2">
              <Map className="text-accent w-4 h-4" />
              <span className="font-display text-xs font-semibold text-text-primary uppercase tracking-wider">Spatial Command View</span>
            </div>
            <button
              onClick={() => setShowPopCells(!showPopCells)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[10px] font-semibold uppercase tracking-wider border transition-all ${
                showPopCells
                  ? "bg-accent/15 text-accent border-accent/20"
                  : "bg-surface border-border text-text-secondary"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Evac Density Overlay</span>
            </button>
          </div>
          <div className="flex-1 relative">
            <BaseMap
              center={mapCenter}
              zoom={mapZoom}
              assetMarkers={assetsWithGeo}
              criticalInfrastructure={geoContext?.critical_infrastructure}
              evacuationPoints={geoContext?.evacuation_points}
              accessRoutes={geoContext?.access_routes}
              assetConnections={connections}
              hazardZones={[]}
            />
          </div>
        </div>

        {/* Info panel (4 cols) */}
        <div className="lg:col-span-4 bg-surface border border-border rounded-md flex flex-col h-full overflow-hidden">
          <div className="bg-base border-b border-border px-6 py-4">
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Facility Metadata</span>
          </div>
          <div className="p-6 flex-grow overflow-y-auto space-y-6">
            <div>
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono">Status & Description</span>
              <p className="text-xs text-text-primary leading-relaxed mt-1">{facility.description}</p>
            </div>

            {/* Critical infrastructure */}
            <div>
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono mb-2 block">Critical Infrastructure</span>
              <div className="space-y-3">
                {geoContext?.critical_infrastructure?.map((infra: any) => (
                  <div key={infra.id} className="flex justify-between items-center text-xs">
                    <span className="text-text-primary font-medium">{infra.name}</span>
                    <span className="font-mono text-text-secondary text-[10px] uppercase bg-base px-2 py-0.5 border border-border rounded">
                      {infra.infrastructure_type.replace(/_/g, " ")}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Emergency Contacts */}
            <div className="pt-4 border-t border-border/50">
              <span className="text-[10px] text-text-secondary uppercase tracking-wider font-mono mb-2 block">Response Dispatch Contacts</span>
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-secondary">Main Plant Control Room</span>
                  <span className="font-mono text-accent font-semibold">+91 22 555-0199</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-secondary">Sector Fire Dispatch</span>
                  <span className="font-mono text-accent font-semibold">+91 22 555-0101</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-secondary">Assembly Outpost B</span>
                  <span className="font-mono text-accent font-semibold">+91 22 555-0112</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Assets telemetry table */}
      <section className="bg-surface border border-border rounded-md overflow-hidden mb-6">
        <div className="bg-base border-b border-border px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <ListFilter className="text-text-secondary w-4 h-4" />
            <span className="font-display text-sm font-semibold text-text-primary uppercase tracking-wider">Facility Hazardous Assets</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-base/50 text-text-secondary font-mono text-[10px] uppercase tracking-wider border-b border-border">
                <th className="px-6 py-3 font-medium">Asset Name</th>
                <th className="px-6 py-3 font-medium">Type</th>
                <th className="px-6 py-3 font-medium">Material</th>
                <th className="px-6 py-3 font-medium">Capacity</th>
                <th className="px-6 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="font-body text-xs text-text-primary divide-y divide-border">
              {assets && assets.length > 0 ? (
                assets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-base/30 transition-colors">
                    <td className="px-6 py-4 font-semibold text-text-primary">
                      <Link to={`/assets/${asset.id}`} className="hover:text-accent">
                        {asset.name}
                      </Link>
                    </td>
                    <td className="px-6 py-4 font-mono text-[11px] uppercase text-text-secondary">{asset.asset_type.replace(/_/g, " ")}</td>
                    <td className="px-6 py-4 text-text-secondary">{asset.material}</td>
                    <td className="px-6 py-4 font-mono text-[11px] tabular-nums">
                      {asset.capacity_value ? `${formatNumber(asset.capacity_value, 0)} ${asset.capacity_unit}` : "N/A"}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-semibold uppercase ${
                        asset.status === "normal" ? "bg-operational/15 text-operational border border-operational/20" :
                        asset.status === "warning" ? "bg-severity-high/15 text-severity-high border border-severity-high/20" :
                        "bg-severity-extreme/15 text-severity-extreme border border-severity-extreme/20 animate-pulse"
                      }`}>
                        {asset.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <Link
                        to={`/scenarios/new`}
                        className="text-accent hover:underline uppercase text-[10px] tracking-wider font-semibold"
                      >
                        Model Scenario
                      </Link>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="text-center py-8 text-text-secondary">
                    No assets found for this facility.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
