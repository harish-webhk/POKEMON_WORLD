import { useCallback, useEffect, useState } from 'react';
import { createDefaultCharacterConfig } from '../character/characterValidation.js';
import { loadTrainerCharacter, saveTrainerCharacter } from '../services/characterService.js';
import { useAuth } from './useAuth.jsx';

export function useTrainerCharacter() {
  const { user, isRegistered, guestSession } = useAuth();
  const userId = user?.id || null;
  const guestId = guestSession?.id || null;

  const [characterState, setCharacterState] = useState({
    exists: false,
    source: 'default',
    config: createDefaultCharacterConfig('male'),
    customPresets: [],
    activePresetId: null,
    migrationPending: false,
    updatedAt: null,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadTrainerCharacter({ isRegistered, userId, guestId });
      setCharacterState(data);
      return data;
    } finally {
      setLoading(false);
    }
  }, [isRegistered, userId, guestId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadTrainerCharacter({ isRegistered, userId, guestId })
      .then((data) => {
        if (active) setCharacterState(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isRegistered, userId, guestId]);

  const save = useCallback(
    async ({ config, customPresets, activePresetId = null }) => {
      setSaving(true);
      try {
        const saved = await saveTrainerCharacter({
          config,
          customPresets,
          activePresetId,
          isRegistered,
          userId,
          guestId,
        });
        setCharacterState(saved);
        return saved;
      } finally {
        setSaving(false);
      }
    },
    [isRegistered, userId, guestId]
  );

  return {
    ...characterState,
    loading,
    saving,
    reload,
    save,
  };
}
