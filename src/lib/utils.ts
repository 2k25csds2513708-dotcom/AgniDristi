import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(val: number | undefined | null, decimals = 2): string {
  if (val === undefined || val === null || isNaN(val)) return "N/A";
  return val.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDistance(meters: number | undefined | null): string {
  if (meters === undefined || meters === null) return "N/A";
  if (meters >= 1000) {
    return `${formatNumber(meters / 1000, 2)} km`;
  }
  return `${formatNumber(meters, 1)} m`;
}

export function formatPressure(kpa: number | undefined | null): string {
  if (kpa === undefined || kpa === null) return "N/A";
  return `${formatNumber(kpa, 1)} kPa`;
}

export function formatTemperature(celsius: number | undefined | null): string {
  if (celsius === undefined || celsius === null) return "N/A";
  return `${formatNumber(celsius, 1)} °C`;
}

export function formatSpeed(ms: number | undefined | null): string {
  if (ms === undefined || ms === null) return "N/A";
  return `${formatNumber(ms, 1)} m/s`;
}

export function formatMass(kg: number | undefined | null): string {
  if (kg === undefined || kg === null) return "N/A";
  if (kg >= 1000) {
    return `${formatNumber(kg / 1000, 1)} tonnes`;
  }
  return `${formatNumber(kg, 0)} kg`;
}

export function formatCoordinates(lat: number, lng: number): string {
  return `${lat.toFixed(6)}° N, ${lng.toFixed(6)}° E`;
}
