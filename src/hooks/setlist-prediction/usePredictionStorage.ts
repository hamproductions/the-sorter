/**
 * Hook for managing prediction storage in localStorage
 */

import { useCallback, useEffect, useState, useMemo } from 'react';
import { STORAGE_KEYS, type SetlistPrediction } from '~/types/setlist-prediction';
import {
  PredictionStorage,
  ActivePredictionStorage,
  SaveSlotStorage
} from '~/utils/setlist-prediction/storage';

const CHANGED = 'setlist-predictions-changed';
const announceChange = () => window.dispatchEvent(new Event(CHANGED));

export function usePredictionStorage() {
  const [predictions, setPredictions] = useState<Record<string, SetlistPrediction>>({});
  const [activePredictionId, setActivePredictionId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Load predictions from localStorage on mount
  useEffect(() => {
    const loadedPredictions = PredictionStorage.getAll();
    setPredictions(loadedPredictions);

    const activeId = ActivePredictionStorage.get();
    setActivePredictionId(activeId);
    setReady(true);
  }, []);

  // Another list on this page, another tab or the account may change the predictions.
  // Without this, "Load" offers the version from when the page was opened.
  useEffect(() => {
    const reload = () => setPredictions(PredictionStorage.getAll());
    const reloadStored = (event: Event) => {
      const { detail } = event as CustomEvent<{ key?: string } | undefined>;
      if (detail?.key === STORAGE_KEYS.PREDICTIONS) reload();
    };
    window.addEventListener(CHANGED, reload);
    window.addEventListener('sorter-storage', reloadStored);
    return () => {
      window.removeEventListener(CHANGED, reload);
      window.removeEventListener('sorter-storage', reloadStored);
    };
  }, []);

  const savePrediction = useCallback((prediction: SetlistPrediction) => {
    PredictionStorage.save(prediction);
    if (prediction.performanceId) {
      SaveSlotStorage.addPrediction(prediction.performanceId, prediction.id);
    }

    announceChange();
  }, []);

  const getPrediction = useCallback(
    (id: string): SetlistPrediction | null => {
      console.log('Getting prediction with id:', predictions);
      return predictions[id] || null;
    },
    [predictions]
  );

  const getPredictionsForPerformance = useCallback(
    (performanceId: string): SetlistPrediction[] => {
      return Object.values(predictions).filter((p) => p.performanceId === performanceId);
    },
    [predictions]
  );

  const deletePrediction = useCallback(
    (id: string) => {
      PredictionStorage.delete(id);
      SaveSlotStorage.removePrediction(id);

      announceChange();

      if (activePredictionId === id) {
        setActivePredictionId(null);
        ActivePredictionStorage.clear();
      }
    },
    [activePredictionId]
  );

  const setActivePrediction = useCallback((id: string | null) => {
    if (id) {
      ActivePredictionStorage.set(id);
    } else {
      ActivePredictionStorage.clear();
    }
    setActivePredictionId(id);
  }, []);

  const clearAll = useCallback(() => {
    PredictionStorage.clear();
    SaveSlotStorage.clear();
    ActivePredictionStorage.clear();
    announceChange();
    setActivePredictionId(null);
  }, []);

  const predictionsArray = useMemo(() => Object.values(predictions), [predictions]);

  return {
    predictions: predictionsArray,
    predictionsById: predictions,
    ready,
    activePredictionId,
    activePrediction: activePredictionId ? predictions[activePredictionId] : null,
    savePrediction,
    getPrediction,
    getPredictionsForPerformance,
    deletePrediction,
    setActivePrediction,
    clearAll
  };
}
