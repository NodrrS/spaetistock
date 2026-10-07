import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createId } from './ids';
import type { OrderUnitMode } from './types';

/**
 * Einstellungen dieses einen Geräts, die nicht zum Laden gehören und nicht abgeglichen
 * werden: eine Geräte-ID (damit eigene Änderungen keine Einblendung auslösen) und die
 * Mengenangabe in der Bestellung.
 */
type DevicePrefs = {
  deviceId: string;
  orderUnitMode: OrderUnitMode;
  setOrderUnitMode: (mode: OrderUnitMode) => void;
};

export const useDevicePrefs = create<DevicePrefs>()(
  persist(
    (set) => ({
      deviceId: createId('d'),
      orderUnitMode: 'gebinde',
      setOrderUnitMode: (mode) => set({ orderUnitMode: mode }),
    }),
    {
      name: 'spaeti-geraet',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ deviceId: state.deviceId, orderUnitMode: state.orderUnitMode }),
    },
  ),
);
