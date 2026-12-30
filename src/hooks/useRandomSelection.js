import { useCallback, useEffect, useRef, useState } from 'react';
import {
  drawNextRandomPokemon,
  fetchMatchSelectionState,
  initializeMatchSelection,
  subscribeToRandomSelection,
} from '../services/randomSelectionService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function useRandomSelection(roomId) {
  const [state, setState] = useState({
    session: null,
    draws: [],
    currentDraw: null,
    currentPokemon: null,
  });
  const [loading, setLoading] = useState(Boolean(roomId));
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState(null);
  const [realtimeStatus, setRealtimeStatus] = useState('CONNECTING');
  const drawInFlightRef = useRef(false);

  const refresh = useCallback(
    async ({ silent = false } = {}) => {
      if (!roomId || !isSupabaseConfigured()) return;
      if (!silent) setLoading(true);
      try {
        const next = await fetchMatchSelectionState(roomId);
        setState(next);
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) {
      setState({
        session: null,
        draws: [],
        currentDraw: null,
        currentPokemon: null,
      });
      setLoading(false);
      return undefined;
    }

    refresh();

    const unsubscribe = subscribeToRandomSelection({
      roomId,
      onSessionEvent: () => refresh({ silent: true }),
      onDrawEvent: () => refresh({ silent: true }),
      onStatusChange: (status) => {
        setRealtimeStatus((prev) => {
          if (status === 'SUBSCRIBED' && prev !== 'SUBSCRIBED') {
            refresh({ silent: true });
          }
          return status;
        });
      },
    });

    return () => {
      unsubscribe?.();
    };
  }, [roomId, refresh]);

  // Polling fallback when Realtime disconnects
  useEffect(() => {
    if (!roomId || !isSupabaseConfigured()) return undefined;
    if (realtimeStatus === 'SUBSCRIBED') return undefined;

    const timer = setInterval(() => {
      refresh({ silent: true });
    }, 3000);

    return () => clearInterval(timer);
  }, [roomId, realtimeStatus, refresh]);

  const drawNext = useCallback(async () => {
    if (!roomId || drawInFlightRef.current) return null;
    drawInFlightRef.current = true;
    setDrawing(true);
    setError(null);

    try {
      const result = await drawNextRandomPokemon(roomId);
      await refresh({ silent: true });
      return result;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      drawInFlightRef.current = false;
      setDrawing(false);
    }
  }, [roomId, refresh]);

  const ensureInitialized = useCallback(async () => {
    if (!roomId) return null;
    setDrawing(true);
    setError(null);
    try {
      const session = await initializeMatchSelection(roomId);
      await refresh({ silent: true });
      return session;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setDrawing(false);
    }
  }, [roomId, refresh]);

  return {
    ...state,
    loading,
    drawing,
    error,
    clearError: () => setError(null),
    realtimeStatus,
    refresh,
    drawNext,
    ensureInitialized,
  };
}
