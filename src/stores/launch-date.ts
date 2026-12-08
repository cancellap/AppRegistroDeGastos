import { create } from 'zustand';

import { localDateString } from '../domain/date';

type LaunchDateState = {
  date: string;
  observedToday: string;
  setDate: (date: string) => void;
  refreshToday: (today?: string) => void;
};

const initialDate = localDateString();

export const useLaunchDateStore = create<LaunchDateState>((set, get) => ({
  date: initialDate,
  observedToday: initialDate,
  setDate: (date) => set({ date }),
  refreshToday: (today = localDateString()) => {
    if (get().observedToday !== today) {
      set({ date: today, observedToday: today });
    }
  },
}));
