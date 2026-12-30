import { useEffect, useState } from 'react';
import { fetchMultiplePokemonDetails } from '../services/pokemonService.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function useComparePokemonDetails(pokemonIds = []) {
  const [details, setDetails] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const idsKey = pokemonIds.join(',');

  useEffect(() => {
    if (!isSupabaseConfigured() || pokemonIds.length === 0) {
      setDetails([]);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchMultiplePokemonDetails(pokemonIds)
      .then((results) => {
        if (!cancelled) setDetails(results);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  return { details, loading, error };
}
