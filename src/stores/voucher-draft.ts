import { create } from "zustand";
import { persist } from "zustand/middleware";

type DraftState = {
  payload: unknown | null;
  savedAt: number | null;
  setDraft: (payload: unknown) => void;
  clearDraft: () => void;
};

export const useVoucherDraft = create<DraftState>()(
  persist(
    (set) => ({
      payload: null,
      savedAt: null,
      setDraft: (payload) => set({ payload, savedAt: Date.now() }),
      clearDraft: () => set({ payload: null, savedAt: null }),
    }),
    { name: "vms-voucher-draft" },
  ),
);
