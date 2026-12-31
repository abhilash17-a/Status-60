import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { formatMoneyValue } from '../utils/format';

const STORAGE_KEY_DOLLAR = 'status60_show_dollar';
const STORAGE_KEY_UNIT = 'status60_value_unit';

function readStoredDollar() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_DOLLAR);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return true;
}

function readStoredUnit() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_UNIT);
    if (raw === 'ABS' || raw === 'K') return raw;
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return 'K';
}

const DisplayContext = createContext(null);

export function DisplayProvider({ children }) {
  const [showDollarSymbol, setShowDollarState] = useState(readStoredDollar);
  const [valueUnit, setValueUnitState] = useState(readStoredUnit);

  const setShowDollarSymbol = useCallback((next) => {
    setShowDollarState((prev) => {
      const resolved = typeof next === 'function' ? next(prev) : Boolean(next);
      try {
        window.localStorage.setItem(STORAGE_KEY_DOLLAR, String(resolved));
      } catch {
        // Ignore storage errors
      }
      return resolved;
    });
  }, []);

  const toggleDollarSymbol = useCallback(() => {
    setShowDollarSymbol((prev) => !prev);
  }, [setShowDollarSymbol]);

  const setValueUnit = useCallback((next) => {
    setValueUnitState((prev) => {
      const candidate = typeof next === 'function' ? next(prev) : next;
      const resolved = candidate === 'ABS' ? 'ABS' : 'K';
      try {
        window.localStorage.setItem(STORAGE_KEY_UNIT, resolved);
      } catch {
        // Ignore storage errors
      }
      return resolved;
    });
  }, []);

  const toggleValueUnit = useCallback(() => {
    setValueUnit((prev) => (prev === 'K' ? 'ABS' : 'K'));
  }, [setValueUnit]);

  const value = useMemo(() => {
    const formatMoney = (val) =>
      formatMoneyValue(val, { showDollar: showDollarSymbol, unit: valueUnit });

    const formatMoneyDelta = (val) =>
      formatMoneyValue(val, {
        showDollar: showDollarSymbol,
        unit: valueUnit,
        includePlus: true,
      });

    const formatMoneyAxis = (val) =>
      formatMoneyValue(val, {
        showDollar: showDollarSymbol,
        unit: valueUnit,
        axis: true,
      });

    const unitLabel = showDollarSymbol
      ? valueUnit === 'K'
        ? 'USD (K)'
        : 'USD'
      : valueUnit === 'K'
      ? 'K'
      : 'Abs';

    return {
      showDollarSymbol,
      setShowDollarSymbol,
      toggleDollarSymbol,
      valueUnit,
      setValueUnit,
      toggleValueUnit,
      formatMoney,
      formatMoneyDelta,
      formatMoneyAxis,
      unitLabel,
    };
  }, [showDollarSymbol, setShowDollarSymbol, toggleDollarSymbol, valueUnit, setValueUnit, toggleValueUnit]);

  return <DisplayContext.Provider value={value}>{children}</DisplayContext.Provider>;
}

export function useDisplay() {
  const ctx = useContext(DisplayContext);
  if (!ctx) {
    throw new Error('useDisplay must be used within a DisplayProvider');
  }
  return ctx;
}
