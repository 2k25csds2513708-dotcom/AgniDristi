import { createBrowserRouter, RouterProvider, Navigate } from "react-router-dom";
import { AuthProvider, ProtectedRoute } from "../lib/auth";
import { DashboardLayout } from "./DashboardLayout";

import LandingLoginPage from "../pages/LandingLoginPage";
import DashboardPage from "../pages/DashboardPage";
import FacilityExplorerPage from "../pages/FacilityExplorerPage";
import FacilityDetailsPage from "../pages/FacilityDetailsPage";
import AssetDetailsPage from "../pages/AssetDetailsPage";
import ScenarioBuilderPage from "../pages/ScenarioBuilderPage";
import SimulationProcessingPage from "../pages/SimulationProcessingPage";
import SimulationResultsPage from "../pages/SimulationResultsPage";
import EmergencyResponsePage from "../pages/EmergencyResponsePage";
import WhatIfSimulatorPage from "../pages/WhatIfSimulatorPage";
import ScenarioHistoryPage from "../pages/ScenarioHistoryPage";
import ReportsPage from "../pages/ReportsPage";
import SettingsProfilePage from "../pages/SettingsProfilePage";

const router = createBrowserRouter([
  {
    path: "/login",
    element: <LandingLoginPage />,
  },
  {
    path: "/",
    element: (
      <ProtectedRoute>
        <DashboardLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        path: "",
        element: <DashboardPage />,
      },
      {
        path: "facilities",
        element: <FacilityExplorerPage />,
      },
      {
        path: "facilities/:id",
        element: <FacilityDetailsPage />,
      },
      {
        path: "assets/:id",
        element: <AssetDetailsPage />,
      },
      {
        path: "scenarios/new",
        element: <ScenarioBuilderPage />,
      },
      {
        path: "scenarios/:id/processing",
        element: <SimulationProcessingPage />,
      },
      {
        path: "scenarios/:id/results",
        element: <SimulationResultsPage />,
      },
      {
        path: "emergency/:scenarioId",
        element: <EmergencyResponsePage />,
      },
      {
        path: "what-if",
        element: <WhatIfSimulatorPage />,
      },
      {
        path: "scenarios",
        element: <ScenarioHistoryPage />,
      },
      {
        path: "reports",
        element: <ReportsPage />,
      },
      {
        path: "settings",
        element: <SettingsProfilePage />,
      },
      {
        path: "*",
        element: <Navigate to="/" replace />,
      },
    ],
  },
]);

export function AppRouter() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
