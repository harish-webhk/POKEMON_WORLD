import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Check,
  Filter,
  Loader2,
  Plus,
  Save,
  Search,
  Shield,
  Shuffle,
  Sparkles,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { ARENA_2D_ENVIRONMENTS } from '../../arena2d/arena2dEnvironments.js';
import {
  getStarterPokemonRoster,
  loadSavedArenaTeams,
  saveArenaTeamSlot,
} from '../../arena2d/arena2dProgression.js';
import { MOVE_KEY_LABELS } from '../../arena2d/arena2dBattleEngine.js';
import {
  parseMoveMechanics,
  selectCompetitiveMoveset,
} from '../../battle/battleDamageCalculator.js';
import { CPU_DIFFICULTIES } from '../../battle/cpuDecisionEngine.js';
import { ALL_TYPES } from '../../data/pokemonMeta.js';
import { fetchPokemonCatalogue, fetchPokemonDetail } from '../../services/pokemonService.js';
import { playSound } from '../../services/soundManager.js';
import { playSfx } from '../../lib/audioEngine.ts';
import { isSupabaseConfigured } from '../../services/supabaseClient.js';
import { usePokemonStorage } from '../../hooks/usePokemonStorage.jsx';
import { caughtToArena2DSlot } from '../../squad/squadBattleEngine.js';
import ArenaBackButton from './ArenaBackButton.jsx';
import ArenaContinueButton from './ArenaContinueButton.jsx';
import PokemonImage from '../PokemonImage.jsx';
import PokemonTypes, { TypeBadge } from '../PokemonTypes.jsx';

const CPU_DIFFICULTY_META = {
  easy: { label: 'Easy', hint: 'Relaxed pacing · Basic spacing' },
  normal: { label: 'Normal', hint: 'Balanced AI · Strafes & attacks' },
  hard: { label: 'Hard', hint: 'Tactical AI · Dodges projectiles' },
  expert: { label: 'Expert', hint: 'Peak AI · Dodges & timed Protect' },
};

function buildMemberEntry(pokemon, detail = null) {
  const full = detail || pokemon;
  const defaultMoves = selectCompetitiveMoveset(full).slice(0, 4);
  const firstAbility = full?.pokemon_abilities?.[0]?.abilities?.name || null;
  return {
    id: `${full.id}-${Math.random().toString(36).slice(2, 7)}`,
    pokemon_id: full.id,
    pokemon: full,
    customMoves: defaultMoves,
    selectedAbilityName: firstAbility,
  };
}

export default function Arena2DTeamBuilder({
  mode = 'quick',
  initialTeam = null,
  initialArenaKey = 'grass',
  initialCpuDifficulty = 'normal',
  initialAllowDuplicates = false,
  initialEnvEffects = true,
  backLabel = 'Back',
  onBack,
  onContinue = null,
  onStartMatch,
  onTeamSaved = null,
  saveOnly = false,
  initialShowDifficultyModal = false,
}) {
  const { activeSquad, squadPower } = usePokemonStorage();
  const [savedTeams, setSavedTeams] = useState(() => loadSavedArenaTeams());
  const [activePresetIdx, setActivePresetIdx] = useState(0);
  const [teamName, setTeamName] = useState(initialTeam?.name || savedTeams[0]?.name || 'Squad Alpha');
  const [teamSize, setTeamSize] = useState(initialTeam?.teamSize || 3);
  const [allowDuplicates, setAllowDuplicates] = useState(Boolean(initialAllowDuplicates));
  const [envEffects, setEnvEffects] = useState(Boolean(initialEnvEffects));
  const [arenaKey, setArenaKey] = useState(initialArenaKey || 'grass');
  const [cpuDifficulty, setCpuDifficulty] = useState(initialCpuDifficulty || 'normal');
  const [showDifficultyModal, setShowDifficultyModal] = useState(Boolean(initialShowDifficultyModal));

  const [team, setTeam] = useState(() => {
    const seedRoster = initialTeam?.roster || savedTeams[0]?.roster || getStarterPokemonRoster().slice(0, 3);
    return seedRoster.slice(0, teamSize).map((item) => {
      if (item?.pokemon && Array.isArray(item.customMoves) && item.customMoves.length > 0) {
        return {
          ...buildMemberEntry(item.pokemon),
          customMoves: item.customMoves,
          selectedAbilityName:
            item.selectedAbilityName || item.pokemon?.pokemon_abilities?.[0]?.abilities?.name || null,
        };
      }
      const p = item?.pokemon || item;
      return buildMemberEntry(p);
    });
  });

  // Catalogue search / filters
  const [search, setSearch] = useState('');
  const [primaryType, setPrimaryType] = useState('all');
  const [generation, setGeneration] = useState('all');
  const [specialFilter, setSpecialFilter] = useState('all'); // 'all' | 'mega' | 'legendary' | 'mythical' | 'regional'
  const [sortBy, setSortBy] = useState('dex');
  const [page, setPage] = useState(1);

  const [catalogueItems, setCatalogueItems] = useState(() => getStarterPokemonRoster());
  const [totalCount, setTotalCount] = useState(10);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingGrid, setLoadingGrid] = useState(false);

  // Inspected Pokémon & Move Picker
  const [inspectedTeamIdx, setInspectedTeamIdx] = useState(0);
  const [inspectedPreview, setInspectedPreview] = useState(() => team[0]?.pokemon || getStarterPokemonRoster()[0]);
  const [loadingMovesForId, setLoadingMovesForId] = useState(null);
  const [editingMoveSlotIdx, setEditingMoveSlotIdx] = useState(null);
  const [moveSearch, setMoveSearch] = useState('');
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Load real Pokédex catalogue when Supabase is configured
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      const starters = getStarterPokemonRoster();
      const filtered = starters.filter((m) => {
        if (search && !m.display_name.toLowerCase().includes(search.toLowerCase()) && String(m.id) !== search.replace('#', '')) {
          return false;
        }
        if (primaryType !== 'all' && m.primary_type !== primaryType && m.secondary_type !== primaryType) return false;
        if (specialFilter === 'legendary' && !m.is_legendary) return false;
        if (specialFilter === 'mythical' && !m.is_mythical) return false;
        if (specialFilter === 'mega' && m.form_classification !== 'mega') return false;
        return true;
      });
      setCatalogueItems(filtered);
      setTotalCount(filtered.length);
      setTotalPages(1);
      return;
    }

    let cancelled = false;
    setLoadingGrid(true);
    const timer = setTimeout(() => {
      fetchPokemonCatalogue({
        page,
        pageSize: 20,
        search,
        primaryType,
        generation,
        legendaryStatus: specialFilter === 'legendary' ? 'legendary' : 'all',
        mythicalStatus: specialFilter === 'mythical' ? 'mythical' : 'all',
        formClassification:
          specialFilter === 'mega' || specialFilter === 'regional' ? specialFilter : 'all',
        sortBy,
        sortDirection: sortBy === 'dex' ? 'asc' : 'desc',
      })
        .then((res) => {
          if (cancelled) return;
          if (res?.items?.length > 0 || search || primaryType !== 'all') {
            setCatalogueItems(res.items || []);
            setTotalCount(res.totalCount ?? 0);
            setTotalPages(res.totalPages ?? 1);
          }
        })
        .catch(() => {
          // Graceful fallback to starter roster if offline
        })
        .finally(() => {
          if (!cancelled) setLoadingGrid(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [page, search, primaryType, generation, specialFilter, sortBy]);

  const hydrateMemberDetail = async (pokemonId, teamIndex = null) => {
    if (!isSupabaseConfigured()) return null;
    setLoadingMovesForId(pokemonId);
    try {
      const detail = await fetchPokemonDetail(pokemonId);
      if (detail?.id) {
        setInspectedPreview(detail);
        if (teamIndex !== null) {
          setTeam((prev) =>
            prev.map((m, idx) => {
              if (idx !== teamIndex || m.pokemon_id !== pokemonId) return m;
              const hasLearned = Array.isArray(m.pokemon?.pokemon_moves) && m.pokemon.pokemon_moves.length > 0;
              return {
                ...m,
                pokemon: detail,
                customMoves: hasLearned && m.customMoves?.length ? m.customMoves : selectCompetitiveMoveset(detail).slice(0, 4),
                selectedAbilityName:
                  m.selectedAbilityName || detail?.pokemon_abilities?.[0]?.abilities?.name || null,
              };
            })
          );
        }
      }
      return detail;
    } catch {
      return null;
    } finally {
      setLoadingMovesForId(null);
    }
  };

  // Hydrate currently inspected team slot on selection
  useEffect(() => {
    const member = team[inspectedTeamIdx];
    if (!member) return;
    setInspectedPreview(member.pokemon);
    if (!member.pokemon?.pokemon_moves?.length) {
      hydrateMemberDetail(member.pokemon_id, inspectedTeamIdx);
    }
  }, [inspectedTeamIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleImportActiveSquad = () => {
    if (!activeSquad || activeSquad.length === 0) {
      setErrorMsg('No Pokémon in your Active Squad yet. Catch Pokémon in 3D Catch or add them in My Squad!');
      return;
    }
    playSound('click', { forceGesture: true });
    const nextSize = Math.min(6, Math.max(1, activeSquad.length));
    const entries = activeSquad.slice(0, nextSize).map((m) => caughtToArena2DSlot(m));
    setTeamSize(nextSize);
    setTeamName('My Active Squad');
    setTeam(entries);
    setInspectedTeamIdx(0);
    setEditingMoveSlotIdx(null);
    setErrorMsg(null);
    setStatusMessage(
      `Imported ${entries.length} Active Squad Pokémon (CP ${squadPower.toLocaleString()}) with CP-scaled stats!`
    );
    entries.forEach((entry, idx) => {
      hydrateMemberDetail(entry.pokemon_id, idx);
    });
  };

  const handleLoadPreset = (presetIdx) => {
    const preset = savedTeams[presetIdx];
    if (!preset) return;
    playSound('click', { forceGesture: true });
    setActivePresetIdx(presetIdx);
    setTeamName(preset.name);
    setArenaKey(preset.arenaKey || 'grass');
    const size = Math.min(6, Math.max(1, preset.teamSize || preset.roster?.length || 3));
    setTeamSize(size);
    const entries = (preset.roster || []).slice(0, size).map((item) => buildMemberEntry(item?.pokemon || item));
    setTeam(entries);
    setInspectedTeamIdx(0);
    setEditingMoveSlotIdx(null);
    setErrorMsg(null);
  };

  const handleSelectOrAddPokemon = async (mon) => {
    setErrorMsg(null);
    setStatusMessage(null);
    playSfx('sfx-char-pick', { forceGesture: true });
    setInspectedPreview(mon);

    if (!allowDuplicates && team.some((m) => Number(m.pokemon_id) === Number(mon.id))) {
      const existingIdx = team.findIndex((m) => Number(m.pokemon_id) === Number(mon.id));
      setInspectedTeamIdx(existingIdx);
      setStatusMessage(`${mon.display_name} is already on your team (duplicates disabled by rules).`);
      return;
    }

    if (team.length >= teamSize) {
      // Replace currently focused slot or inform
      setErrorMsg(`Team is full (${teamSize}/${teamSize}). Remove a Pokémon or increase team size.`);
      return;
    }

    const entry = buildMemberEntry(mon);
    const nextIdx = team.length;
    setTeam((prev) => [...prev, entry]);
    setInspectedTeamIdx(nextIdx);
    setEditingMoveSlotIdx(null);
    hydrateMemberDetail(mon.id, nextIdx);
  };

  const handleRemoveSlot = (idx) => {
    playSound('click', { forceGesture: true });
    setTeam((prev) => prev.filter((_, i) => i !== idx));
    setInspectedTeamIdx((prevIdx) => Math.max(0, Math.min(prevIdx, team.length - 2)));
    setEditingMoveSlotIdx(null);
    setErrorMsg(null);
  };

  const handleRandomTeam = async () => {
    playSound('turnChange', { forceGesture: true });
    setErrorMsg(null);
    const pool = catalogueItems.length >= teamSize ? catalogueItems : getStarterPokemonRoster();
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    const picks = [];
    const usedIds = new Set();
    for (const mon of shuffled) {
      if (!allowDuplicates && usedIds.has(mon.id)) continue;
      usedIds.add(mon.id);
      picks.push(buildMemberEntry(mon));
      if (picks.length >= teamSize) break;
    }
    setTeam(picks);
    setInspectedTeamIdx(0);
    if (picks[0]) hydrateMemberDetail(picks[0].pokemon_id, 0);
  };

  const handleSaveTeam = () => {
    if (team.length === 0) {
      setErrorMsg('Add at least 1 Pokémon before saving this team.');
      return;
    }
    playSound('auctionWin', { forceGesture: true });
    const nextSaved = saveArenaTeamSlot({
      id: savedTeams[activePresetIdx]?.id || `team-${Date.now()}`,
      name: teamName,
      teamSize,
      arenaKey,
      roster: team,
    });
    setSavedTeams(nextSaved);
    setStatusMessage(`Saved "${teamName}" (${team.length} Pokémon)!`);
    onTeamSaved?.(nextSaved);
  };

  const inspectedMember = team[inspectedTeamIdx] || null;
  const inspectedMon = inspectedMember?.pokemon || inspectedPreview;
  const learnedMoves = useMemo(() => {
    const raw = Array.isArray(inspectedMon?.pokemon_moves) ? inspectedMon.pokemon_moves : [];
    const seen = new Set();
    const list = [];
    for (const row of raw) {
      const parsed = parseMoveMechanics(row);
      if (parsed.name && !seen.has(parsed.name)) {
        seen.add(parsed.name);
        list.push(parsed);
      }
    }
    return list.sort((a, b) => (b.power || 0) - (a.power || 0));
  }, [inspectedMon]);

  const filteredLearnedMoves = useMemo(() => {
    if (!moveSearch.trim()) return learnedMoves.slice(0, 40);
    const q = moveSearch.trim().toLowerCase();
    return learnedMoves.filter(
      (m) => m.display_name.toLowerCase().includes(q) || m.type_name.toLowerCase().includes(q)
    );
  }, [learnedMoves, moveSearch]);

  const handleAssignMove = (moveObj) => {
    if (!inspectedMember || editingMoveSlotIdx === null) return;
    playSound('click', { forceGesture: true });
    setTeam((prev) =>
      prev.map((m, idx) => {
        if (idx !== inspectedTeamIdx) return m;
        const current = [...(m.customMoves || [])];
        current[editingMoveSlotIdx] = moveObj;
        return { ...m, customMoves: current };
      })
    );
    setEditingMoveSlotIdx(null);
  };

  const buildCurrentConfig = () => ({
    team,
    teamName,
    teamSize,
    arenaKey,
    environmentEffectsEnabled: envEffects,
    allowDuplicates,
    cpuDifficulty,
  });

  const handleContinueToPrep = () => {
    if (team.length === 0) {
      setErrorMsg('Select at least 1 Pokémon to continue!');
      return;
    }
    if (typeof onContinue === 'function') {
      onContinue(buildCurrentConfig());
      return;
    }
    handleLaunchFight();
  };

  const handleLaunchFight = () => {
    if (team.length === 0) {
      setErrorMsg('Select at least 1 Pokémon to enter the 3D Arena!');
      return;
    }
    if (mode === 'cpu' && !showDifficultyModal) {
      setShowDifficultyModal(true);
      return;
    }
    playSound('battleStart', { forceGesture: true });
    onStartMatch(buildCurrentConfig());
  };

  const stats = inspectedMon?.pokemon_stats || {};

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 pt-2 md:py-4 pb-6 space-y-3 md:space-y-4">
      {/* TOP BAR: Back + Team Presets + Active Slots + Rules */}
      <div className="rounded-2xl bg-[#0D1422]/95 border border-slate-800 p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full md:w-auto">
            <div className="hidden md:inline-flex">
              <ArenaBackButton
                label={backLabel}
                fallbackRoute="arena-3d"
                fallbackParam={null}
                onClick={onBack}
              />
            </div>
            <div className="flex items-center gap-1 bg-slate-950/90 p-1 rounded-xl border border-slate-800 overflow-x-auto max-w-full no-scrollbar">
              {savedTeams.slice(0, 4).map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleLoadPreset(idx)}
                  className={`shrink-0 px-2.5 sm:px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider cursor-pointer transition-colors ${
                    activePresetIdx === idx
                      ? 'bg-amber-400 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
            {activeSquad.length > 0 && (
              <button
                type="button"
                data-testid="builder-import-active-squad-btn"
                onClick={handleImportActiveSquad}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-fuchsia-500/20 hover:from-cyan-500/30 hover:to-fuchsia-500/30 border border-cyan-400/55 text-[11px] font-black uppercase tracking-wider text-cyan-200 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                Active Squad ({activeSquad.length}/6)
              </button>
            )}
            <input
              type="text"
              maxLength={28}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              aria-label="Team name"
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-base md:text-xs font-bold text-amber-300 flex-1 min-w-[110px] md:flex-initial md:w-36 focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Rules Strip */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-800 rounded-lg p-0.5">
              {[1, 3, 6].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => {
                    setTeamSize(sz);
                    setTeam((prev) => prev.slice(0, sz));
                  }}
                  className={`px-2 py-1 rounded-md cursor-pointer ${
                    teamSize === sz ? 'bg-emerald-400 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {sz}v{sz}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAllowDuplicates((d) => !d)}
              className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                allowDuplicates
                  ? 'bg-amber-400/15 border-amber-400/50 text-amber-300'
                  : 'bg-slate-950 border-slate-800 text-slate-300'
              }`}
            >
              Duplicates: {allowDuplicates ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => setEnvEffects((e) => !e)}
              className={`px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                envEffects
                  ? 'bg-emerald-400/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400'
              }`}
            >
              Arena FX/Weather: {envEffects ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {/* Selected Team Slots Bar */}
        <div className="grid grid-cols-3 md:flex md:flex-wrap items-center gap-1.5 md:gap-2">
          {Array.from({ length: teamSize }).map((_, slotIdx) => {
            const m = team[slotIdx];
            const isActive = m && inspectedTeamIdx === slotIdx;
            if (!m) {
              return (
                <div
                  key={`empty-${slotIdx}`}
                  className="h-12 md:h-14 md:min-w-[148px] px-2 md:px-3 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 flex items-center justify-center text-[10px] md:text-[11px] font-bold text-slate-500"
                >
                  <Plus className="w-3 h-3 md:w-3.5 md:h-3.5 mr-1 shrink-0" /> #{slotIdx + 1}
                </div>
              );
            }
            return (
              <div
                key={m.id}
                onClick={() => {
                  setInspectedTeamIdx(slotIdx);
                  setEditingMoveSlotIdx(null);
                }}
                className={`h-12 md:h-14 md:min-w-[175px] px-1.5 md:px-2.5 rounded-xl border flex items-center justify-between gap-1 md:gap-2 cursor-pointer transition-all min-w-0 ${
                  isActive
                    ? 'bg-[#17253d] border-amber-400 ring-2 ring-amber-400/25'
                    : 'bg-slate-950/90 border-slate-800 hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                  <PokemonImage
                    officialArtworkUrl={m.pokemon.official_artwork_url}
                    frontSpriteUrl={m.pokemon.front_default_sprite}
                    alt={m.pokemon.display_name}
                    className="w-8 h-8 md:w-10 md:h-10 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] md:text-xs font-extrabold text-white truncate">{m.pokemon.display_name}</div>
                    <div className="text-[9px] md:text-[10px] uppercase text-amber-300 font-bold truncate">
                      {m.pokemon.primary_type}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveSlot(slotIdx);
                  }}
                  aria-label={`Remove ${m.pokemon.display_name}`}
                  className="p-1 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/30 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3 md:w-3.5 md:h-3.5" />
                </button>
              </div>
            );
          })}
          <span className="col-span-3 md:col-span-1 text-right md:ml-auto font-mono-num text-[11px] md:text-xs font-black text-emerald-300">
            {team.length}/{teamSize} Ready
          </span>
        </div>
      </div>

      {/* MAIN BUILDER BODY: LEFT POKÉDEX GRID + RIGHT MOVE/STAT INSPECTOR */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT / CENTRE: Searchable Pokédex Grid */}
        <div className="lg:col-span-7 xl:col-span-8 rounded-2xl bg-[#0D1422]/95 border border-slate-800 p-4 space-y-3 shadow-2xl">
          {/* Filters Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            <div className="lg:col-span-2 relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name or #Dex..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-base md:text-xs text-white focus:outline-none focus:border-emerald-400"
              />
            </div>

            <select
              aria-label="Filter by type"
              value={primaryType}
              onChange={(e) => {
                setPrimaryType(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-bold"
            >
              <option value="all">All Types</option>
              {ALL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.toUpperCase()}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={specialFilter}
              onChange={(e) => {
                setSpecialFilter(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-bold"
            >
              <option value="all">All Forms</option>
              <option value="mega">Mega Evolution</option>
              <option value="legendary">Legendary</option>
              <option value="mythical">Mythical</option>
              <option value="regional">Regional Form</option>
            </select>

            <div className="flex gap-1.5">
              <select
                aria-label="Generation filter"
                value={generation}
                onChange={(e) => {
                  setGeneration(e.target.value);
                  setPage(1);
                }}
                className="flex-1 px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200 font-bold"
              >
                <option value="all">All Gen</option>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => (
                  <option key={g} value={String(g)}>
                    Gen {g}
                  </option>
                ))}
              </select>
              <select
                aria-label="Sort by stat"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setPage(1);
                }}
                className="flex-1 px-2 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-amber-300 font-bold"
              >
                <option value="dex">#Dex</option>
                <option value="bst">BST</option>
                <option value="hp">HP</option>
                <option value="attack">ATK</option>
                <option value="special_attack">SPA</option>
                <option value="speed">SPE</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Filter className="w-3 h-3 text-emerald-400" />
              {loadingGrid ? 'Searching Pokédex...' : `${totalCount} Pokémon Available`}
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="font-mono-num">
                  {page}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Grid (3-col crisp on mobile, 4-5 col on desktop) */}
          <div className="grid grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2 md:gap-2.5 max-h-[340px] md:max-h-[430px] overflow-y-auto pr-1">
            {catalogueItems.map((mon) => {
              const onTeam = team.some((t) => Number(t.pokemon_id) === Number(mon.id));
              return (
                <button
                  key={mon.id}
                  type="button"
                  onClick={() => handleSelectOrAddPokemon(mon)}
                  className={`rounded-xl p-2.5 border text-center flex flex-col items-center gap-1 transition-all cursor-pointer relative ${
                    onTeam
                      ? 'bg-emerald-500/15 border-emerald-400 ring-1 ring-emerald-400/40'
                      : 'bg-slate-950/90 border-slate-800 hover:border-amber-400/60'
                  }`}
                >
                  {onTeam && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                  {mon.form_classification === 'mega' && (
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-400/20 text-[8px] font-black text-amber-300">
                      MEGA
                    </span>
                  )}
                  <PokemonImage
                    officialArtworkUrl={mon.official_artwork_url}
                    frontSpriteUrl={mon.front_default_sprite}
                    alt={mon.display_name}
                    className="w-16 h-16"
                  />
                  <div className="text-[11px] font-extrabold text-white truncate w-full">
                    {mon.display_name}
                  </div>
                  <PokemonTypes
                    primaryType={mon.primary_type}
                    secondaryType={mon.secondary_type}
                    size="xs"
                    className="justify-center"
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANEL: Inspected Pokémon + Moves Customization */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-2xl bg-[#0D1422]/95 border border-slate-800 p-4 space-y-3 shadow-2xl">
          {inspectedMon ? (
            <>
              <div className="flex items-center gap-3 pb-3 border-b border-slate-800">
                <PokemonImage
                  officialArtworkUrl={inspectedMon.official_artwork_url}
                  frontSpriteUrl={inspectedMon.front_default_sprite}
                  alt={inspectedMon.display_name}
                  className="w-20 h-20 shrink-0"
                  eager
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-display text-xl font-black text-white truncate">
                    {inspectedMon.display_name}
                  </div>
                  <PokemonTypes
                    primaryType={inspectedMon.primary_type}
                    secondaryType={inspectedMon.secondary_type}
                    size="sm"
                  />
                  <div className="grid grid-cols-6 gap-1 pt-1 text-[10px] font-mono-num text-center">
                    {[
                      ['HP', stats.hp],
                      ['ATK', stats.attack],
                      ['DEF', stats.defense],
                      ['SPA', stats.special_attack],
                      ['SPD', stats.special_defense],
                      ['SPE', stats.speed],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded bg-slate-950 px-1 py-0.5">
                        <div className="text-[8px] text-slate-500">{k}</div>
                        <div className="font-bold text-slate-200">{v ?? '-'}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Ability Picker */}
              {inspectedMember && Array.isArray(inspectedMon.pokemon_abilities) && inspectedMon.pokemon_abilities.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Active Ability
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedMon.pokemon_abilities.map((abRow) => {
                      const abName = abRow?.abilities?.name;
                      const label = abRow?.abilities?.display_name || abName;
                      const active = inspectedMember.selectedAbilityName === abName;
                      return (
                        <button
                          key={abName}
                          type="button"
                          onClick={() =>
                            setTeam((prev) =>
                              prev.map((m, i) =>
                                i === inspectedTeamIdx ? { ...m, selectedAbilityName: abName } : m
                              )
                            )
                          }
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                            active
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-slate-950 border-slate-800 text-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Utility + 4 Tap-to-Customize Move Slots (matching reference video!) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-amber-300">
                  <span>Tap a Move to Change It</span>
                  {loadingMovesForId === inspectedMon.id && (
                    <span className="inline-flex items-center gap-1 text-cyan-300">
                      <Loader2 className="w-3 h-3 animate-spin" /> Loading moves
                    </span>
                  )}
                </div>

                {/* Built-in Spacebar Protect (Desktop keyboard hint) */}
                <div className="hidden md:flex rounded-xl bg-slate-950/80 border border-cyan-500/30 px-3 py-2 items-center justify-between text-xs">
                  <span className="font-bold text-cyan-300 inline-flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    [SPACE] PROTECT
                  </span>
                  <span className="text-[10px] text-slate-400">Defends incoming hits</span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-1 gap-1.5 md:gap-2">
                  {(inspectedMember?.customMoves || selectCompetitiveMoveset(inspectedMon)).slice(0, 4).map((mv, mIdx) => (
                    <button
                      key={`${mv.id}-${mIdx}`}
                      type="button"
                      disabled={!inspectedMember}
                      onClick={() => setEditingMoveSlotIdx(editingMoveSlotIdx === mIdx ? null : mIdx)}
                      className={`w-full rounded-xl px-2.5 py-2 md:px-3 border text-left transition-all cursor-pointer ${
                        editingMoveSlotIdx === mIdx
                          ? 'bg-[#192842] border-amber-400 ring-1 ring-amber-400/40'
                          : 'bg-slate-950/90 border-slate-800 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-1 md:gap-2">
                        <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
                          <span className="hidden md:inline px-1.5 py-0.5 rounded bg-slate-800 font-mono-num text-[10px] font-black text-amber-300">
                            {MOVE_KEY_LABELS[mIdx]}
                          </span>
                          <span className="text-xs font-extrabold text-white truncate">
                            {mv.display_name}
                          </span>
                        </div>
                        <div className="flex items-center justify-between md:justify-end gap-1.5 shrink-0">
                          <TypeBadge type={mv.type_name} size="xs" />
                          <span className="text-[10px] font-mono-num text-slate-300">
                            {mv.power ? `${mv.power}P` : mv.damage_class?.toUpperCase()}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Legal Learned Moves Picker Drawer */}
              {editingMoveSlotIdx !== null && (
                <div className="rounded-xl bg-slate-950 border border-amber-400/50 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase text-amber-300">
                      Select Legal Move for Slot [{MOVE_KEY_LABELS[editingMoveSlotIdx]}]
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditingMoveSlotIdx(null)}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Filter moves or type..."
                    value={moveSearch}
                    onChange={(e) => setMoveSearch(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-white"
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                    {filteredLearnedMoves.map((cand) => (
                      <button
                        key={cand.name}
                        type="button"
                        onClick={() => handleAssignMove(cand)}
                        className="w-full rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 p-2 text-left space-y-0.5 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-white">{cand.display_name}</span>
                          <div className="flex items-center gap-1.5">
                            <TypeBadge type={cand.type_name} size="xs" />
                            <span className="font-mono-num text-[10px] text-amber-300">
                              {cand.power || '-'} P / {cand.accuracy ?? 100}% / {cand.pp} PP
                            </span>
                          </div>
                        </div>
                        {cand.short_effect && (
                          <p className="text-[10px] text-slate-400 line-clamp-1">{cand.short_effect}</p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* BOTTOM BAR: 7 ARENA ENVIRONMENTS + RANDOM / SAVE / CLEAR / FIGHT (Sticky on mobile) */}
      <div className="sticky bottom-0 md:static z-30 rounded-2xl bg-[#0b0f19]/96 md:bg-[#0D1422]/95 backdrop-blur-md border border-white/15 md:border-slate-800 p-3 sm:p-4 space-y-2.5 sm:space-y-3 shadow-[0_-12px_32px_rgba(0,0,0,0.6)] md:shadow-2xl">
        <div className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 md:pb-0 md:flex-wrap no-scrollbar">
            {ARENA_2D_ENVIRONMENTS.map((env) => {
              const active = arenaKey === env.key;
              return (
                <button
                  key={env.key}
                  type="button"
                  onClick={() => {
                    playSound('click', { forceGesture: true });
                    setArenaKey(env.key);
                  }}
                  className={`shrink-0 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-400 text-slate-950 border-emerald-300 shadow-lg'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {env.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col md:flex-row md:flex-wrap items-stretch md:items-center gap-2">
            <div className="grid grid-cols-3 md:flex items-center gap-1.5 md:gap-2">
              <button
                type="button"
                onClick={handleRandomTeam}
                className="h-11 px-2.5 sm:px-3.5 rounded-xl bg-slate-900 border border-slate-700 text-[11px] sm:text-xs font-bold text-cyan-300 hover:border-cyan-400 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" />
                <span>Random</span>
              </button>
              <button
                type="button"
                onClick={handleSaveTeam}
                className="h-11 px-2.5 sm:px-3.5 rounded-xl bg-slate-900 border border-amber-400/45 text-[11px] sm:text-xs font-bold text-amber-300 hover:bg-amber-400/15 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTeam([]);
                  setEditingMoveSlotIdx(null);
                }}
                className="h-11 px-2.5 sm:px-3.5 rounded-xl bg-slate-900 border border-slate-800 text-[11px] sm:text-xs font-bold text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                Clear
              </button>
            </div>

            {!saveOnly ? (
              <div className="grid grid-cols-2 md:flex items-center gap-2">
                <ArenaContinueButton
                  label="Prep"
                  ariaLabel="Continue to Battle Preparation"
                  onClick={handleContinueToPrep}
                  className="w-full md:w-auto !h-11 !min-h-0 !py-0 inline-flex items-center justify-center"
                />
                <button
                  type="button"
                  onClick={handleLaunchFight}
                  className="w-full md:w-auto h-11 px-5 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white font-black text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 shadow-xl cursor-pointer"
                >
                  <Swords className="w-4 h-4 shrink-0" />
                  FIGHT!
                </button>
              </div>
            ) : (
              <ArenaContinueButton
                label="Continue"
                ariaLabel="Save team and continue"
                onClick={() => {
                  handleSaveTeam();
                }}
                className="w-full md:w-auto !h-11 !min-h-0 !py-0 inline-flex items-center justify-center"
              />
            )}
          </div>
        </div>

        {statusMessage && (
          <div className="rounded-xl bg-emerald-500/12 border border-emerald-400/45 px-3 py-2 text-xs text-emerald-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> {statusMessage}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="rounded-xl bg-rose-500/12 border border-rose-500/45 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </div>

      {/* CPU DIFFICULTY MODAL (matching video 00:25-00:27) */}
      {showDifficultyModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0E1626] border-2 border-amber-400/60 p-6 space-y-4 shadow-2xl text-center">
            <div className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-widest text-amber-300">
              <Bot className="w-4 h-4" />
              Select CPU Difficulty
            </div>
            <div className="space-y-2">
              {CPU_DIFFICULTIES.map((diff) => {
                const meta = CPU_DIFFICULTY_META[diff] || {
                  label: diff,
                  hint: 'Solo Arena AI',
                };
                const isActive = cpuDifficulty === diff;
                return (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => {
                      setCpuDifficulty(diff);
                      setShowDifficultyModal(false);
                      playSound('battleStart', { forceGesture: true });
                      onStartMatch({
                        team,
                        teamName,
                        teamSize,
                        arenaKey,
                        environmentEffectsEnabled: envEffects,
                        allowDuplicates,
                        cpuDifficulty: diff,
                      });
                    }}
                    className={`w-full px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-all cursor-pointer ${
                      isActive
                        ? 'bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.28)]'
                        : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-amber-400/60 hover:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Bot
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-slate-950' : 'text-amber-300'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-black uppercase tracking-wider leading-tight">
                          {meta.label}
                        </div>
                        <div
                          className={`text-[11px] mt-0.5 truncate ${
                            isActive ? 'text-slate-900 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {meta.hint}
                        </div>
                      </div>
                    </div>
                    <Swords
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isActive ? 'text-slate-950' : 'text-slate-500'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setShowDifficultyModal(false)}
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
