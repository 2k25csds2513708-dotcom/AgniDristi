import { create } from "zustand";

interface FacilityStore {
  activeFacilityId: string | null;
  setActiveFacilityId: (id: string) => void;
}

const STORAGE_KEY = "agnidristi_active_facility_id";

export const useFacilityStore = create<FacilityStore>((set) => ({
  activeFacilityId: localStorage.getItem(STORAGE_KEY) || null,
  setActiveFacilityId: (id: string) => {
    localStorage.setItem(STORAGE_KEY, id);
    set({ activeFacilityId: id });
  },
}));
