import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "../lib/supabase";
import { FileText, Download, Calendar, User, RefreshCw, FileText as PdfIcon } from "lucide-react";
import { Document, Page, Text, View, StyleSheet, pdf } from "@react-pdf/renderer";
import { formatNumber } from "../lib/utils";

// Styles for react-pdf
const pdfStyles = StyleSheet.create({
  page: {
    padding: 40,
    backgroundColor: "#ffffff",
    color: "#1f2937",
    fontFamily: "Helvetica",
  },
  header: {
    borderBottomWidth: 2,
    borderBottomColor: "#dc2626",
    paddingBottom: 15,
    marginBottom: 20,
  },
  title: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#dc2626",
    textTransform: "uppercase",
  },
  tagline: {
    fontSize: 8,
    color: "#7f1d1d",
    marginTop: 4,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  subtitle: {
    fontSize: 12,
    color: "#4b5563",
    marginTop: 6,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#0891b2",
    textTransform: "uppercase",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    paddingBottom: 4,
    marginBottom: 8,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  label: {
    fontSize: 10,
    color: "#4b5563",
    fontWeight: "bold",
  },
  value: {
    fontSize: 10,
    color: "#111827",
  },
  disclaimer: {
    fontSize: 8,
    color: "#6b7280",
    marginTop: 40,
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    paddingTop: 10,
    fontStyle: "italic",
    textAlign: "center",
  }
});

export default function ReportsPage() {
  const queryClient = useQueryClient();
  const [exportingId, setExportingId] = useState<string | null>(null);

  const { data: reports, isLoading } = useQuery({
    queryKey: ["reports", "list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reports")
        .select("*, profiles(*)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  const handleDownloadJson = (content: any, title: string) => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(content, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `${title.replace(/\s+/g, "_")}_Safety_Report.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleDownloadPdf = async (rep: any) => {
    setExportingId(rep.id);
    try {
      // 1. Render PDF blob client-side using @react-pdf/renderer
      const doc = (
        <Document>
          <Page size="A4" style={pdfStyles.page}>
            <View style={pdfStyles.header}>
              <Text style={pdfStyles.title}>AGNI-DRISHTI SAFETY OVERWATCH</Text>
              <Text style={pdfStyles.tagline}>Industrial Explosion Threat-Zone Intelligence & Decision Support</Text>
              <Text style={pdfStyles.subtitle}>{rep.title}</Text>
            </View>

            <View style={pdfStyles.section}>
              <Text style={pdfStyles.sectionTitle}>Incident Information</Text>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Facility Complex:</Text><Text style={pdfStyles.value}>{rep.content_snapshot?.facility || "N/A"}</Text></View>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Incident Descriptor:</Text><Text style={pdfStyles.value}>{rep.content_snapshot?.incident || "N/A"}</Text></View>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Target Asset:</Text><Text style={pdfStyles.value}>{rep.content_snapshot?.asset || "N/A"}</Text></View>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Consequence Scenario:</Text><Text style={pdfStyles.value}>{rep.content_snapshot?.scenarioType?.replace(/_/g, " ").toUpperCase() || "N/A"}</Text></View>
            </View>

            <View style={pdfStyles.section}>
              <Text style={pdfStyles.sectionTitle}>Meteorological & Input Conditions</Text>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Inventory Quantity (Mass):</Text><Text style={pdfStyles.value}>{formatNumber(rep.content_snapshot?.inputConditions?.inventoryKg, 0)} kg</Text></View>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Fuel Material:</Text><Text style={pdfStyles.value}>{rep.content_snapshot?.inputConditions?.material || "N/A"}</Text></View>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Wind Velocity Vector:</Text><Text style={pdfStyles.value}>{formatNumber(rep.content_snapshot?.inputConditions?.windSpeedMs, 1)} m/s @ {rep.content_snapshot?.inputConditions?.windDirectionDeg || "0"}°</Text></View>
            </View>

            <View style={pdfStyles.section}>
              <Text style={pdfStyles.sectionTitle}>Deterministic Impact Estimates</Text>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Modeled Consequence Risk Level:</Text><Text style={pdfStyles.value}>{rep.content_snapshot?.overallRisk?.toUpperCase() || "LOW"}</Text></View>
              <View style={pdfStyles.row}><Text style={pdfStyles.label}>Exposed Zone Population:</Text><Text style={pdfStyles.value}>{formatNumber(rep.content_snapshot?.estimatedPopulationExposed, 0)} people</Text></View>
            </View>

            <Text style={pdfStyles.disclaimer}>
              {rep.content_snapshot?.disclaimer || "AI-generated explanation of modeled data — not a substitute for professional emergency judgment"}
            </Text>
          </Page>
        </Document>
      );

      const blob = await pdf(doc).toBlob();

      // 2. Upload blob to Supabase Storage under reports bucket
      const filePath = `reports/${rep.id}.pdf`;
      const { error: uploadErr } = await supabase.storage
        .from("reports")
        .upload(filePath, blob, {
          contentType: "application/pdf",
          upsert: true,
        });

      if (uploadErr) {
        console.error("PDF upload to storage failed:", uploadErr);
      } else {
        // 3. Update storage_path column in public.reports
        const { error: updateErr } = await supabase
          .from("reports")
          .update({ storage_path: filePath })
          .eq("id", rep.id);
        if (updateErr) {
          console.error("Failed to update report storage path:", updateErr);
        } else {
          queryClient.invalidateQueries({ queryKey: ["reports", "list"] });
        }
      }

      // 4. Download file locally
      const downloadUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = `${rep.title.replace(/\s+/g, "_")}_Safety_Report.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(downloadUrl);

    } catch (e) {
      console.error("PDF Generation/Upload Error:", e);
      alert("Error compiling PDF report.");
    } finally {
      setExportingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="p-8 space-y-6">
        <div className="h-8 w-64 bg-surface animate-pulse rounded" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-surface animate-pulse rounded-md border border-border" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="px-8 py-6 w-full flex flex-col gap-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-bold uppercase tracking-wider text-text-primary m-0">Safety & Consequence Reports</h1>
        <p className="text-text-secondary text-xs mt-1">Exported deterministic analysis summaries and incident command dossiers</p>
      </div>

      {/* Grid of Report Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reports && reports.length > 0 ? (
          reports.map((rep) => {
            const dateStr = new Date(rep.created_at).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
            const isExportingThis = exportingId === rep.id;
            return (
              <div key={rep.id} className="bg-surface border border-border rounded-md p-6 flex flex-col justify-between hover:border-accent transition-colors group">
                <div>
                  <div className="flex justify-between items-start mb-4">
                    <div className="w-10 h-10 bg-accent/10 border border-accent/20 flex items-center justify-center rounded">
                      <FileText className="text-accent w-5 h-5" />
                    </div>
                    <span className="font-mono text-[9px] text-text-secondary bg-base px-2 py-0.5 border border-border rounded uppercase">
                      {rep.status}
                    </span>
                  </div>
                  <h3 className="font-display text-sm font-bold text-text-primary group-hover:text-accent transition-colors uppercase tracking-wider line-clamp-2">{rep.title}</h3>
                  
                  <div className="mt-4 space-y-2 text-[11px] text-text-secondary font-mono">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{dateStr}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5" />
                      <span>By: {rep.profiles?.full_name || "System Operator"}</span>
                    </div>
                    {rep.storage_path && (
                      <div className="text-[9px] text-operational font-bold uppercase flex items-center gap-1 mt-1">
                        <PdfIcon className="w-3 h-3 text-operational" />
                        <span>PDF synced to storage</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2">
                  <button
                    onClick={() => handleDownloadPdf(rep)}
                    disabled={isExportingThis}
                    className="w-full bg-accent hover:bg-accent/80 text-base-bg font-semibold py-2 rounded text-center text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isExportingThis ? (
                      <RefreshCw className="w-4 h-4 animate-spin text-base-bg" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    <span>{isExportingThis ? "Generating..." : "Download PDF Report"}</span>
                  </button>

                  <button
                    onClick={() => handleDownloadJson(rep.content_snapshot, rep.title)}
                    className="w-full bg-base hover:bg-base/80 border border-border text-text-secondary hover:text-accent py-2 rounded text-center text-xs font-semibold uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download JSON Dossier</span>
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="col-span-full bg-surface border border-border rounded-md p-12 text-center text-text-secondary">
            No incident reports generated yet. Compile simulation output to save a formal safety dossier.
          </div>
        )}
      </div>
    </div>
  );
}
