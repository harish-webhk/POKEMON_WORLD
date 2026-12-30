import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bookmark, Dna, Zap } from 'lucide-react';
import BackButton from '../components/BackButton.jsx';
import HowItWorksButton from '../components/tutorials/HowItWorksButton.jsx';
import PokeLabBackdrop from '../components/lab/PokeLabBackdrop.tsx';
import FusionBreakdownBar from '../components/fusion/FusionBreakdownBar';
import FusionChamberStage from '../components/fusion/FusionChamberStage';
import MasterBlueprintsMatrix from '../components/fusion/MasterBlueprintsMatrix';
import {
  FusionArenaModal,
  FusionSquadVaultModal,
  GeneticTreeModal,
} from '../components/fusion/FusionModals';
import SpecimenSlotCard from '../components/fusion/SpecimenSlotCard';
import {
  buildFusedPokemon,
  deleteFusionFromVault,
  fetchFusionSpecimen,
  loadFusionVault,
  saveFusionToVault,
} from '../fusion/fusionEngine.js';
import { usePokemonStorage } from '../hooks/usePokemonStorage.jsx';
import { useProgression } from '../hooks/useProgression.jsx';
import type { FusionArtworkResult } from '../services/fusionArtworkService';
import { playSound } from '../services/soundManager.js';

interface PokeFusionLabProps {
  typeMatrix?: any;
  onNavigate?: (route: string, param?: any) => void;
}

type FusionPhase = 'idle' | 'partial' | 'loaded' | 'splicing' | 'completed';

const CRYSTALS_STORAGE_KEY = 'pda_fusion_dna_crystals_v1';

function loadDnaCrystals(): number {
  if (typeof window === 'undefined') return 1420;
  try {
    const raw = window.localStorage.getItem(CRYSTALS_STORAGE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1420;
  } catch {
    return 1420;
  }
}

export default function PokeFusionLab({ typeMatrix, onNavigate }: PokeFusionLabProps) {
  const { submitMatchResult } = useProgression();
  const {
    pendingFusionHeadId,
    setPendingFusionHeadId,
    addFusedPokemonToStorage,
    setPendingArenaDeployPokemon,
  } = usePokemonStorage();

  // Step 1 starts cleanly in Idle Chamber (before selecting Pokémon)
  const [headPokemon, setHeadPokemon] = useState<any | null>(null);
  const [bodyPokemon, setBodyPokemon] = useState<any | null>(null);
  const [loadingHead, setLoadingHead] = useState(false);
  const [loadingBody, setLoadingBody] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Operational Phase: 'idle' | 'loaded' | 'splicing' | 'completed'
  const [phase, setPhase] = useState<FusionPhase>('idle');
  const [isGeneratingArt, setIsGeneratingArt] = useState(false);
  const [generatedArtworkUrl, setGeneratedArtworkUrl] = useState<string | null>(null);
  const [regenerateNonce, setRegenerateNonce] = useState(0);

  // Header Lab Resource Counters
  const [dnaCrystals, setDnaCrystals] = useState<number>(() => loadDnaCrystals());
  const [syncPower] = useState<number>(100);

  // Squad Vault & Modals
  const [vault, setVault] = useState<any[]>(() => loadFusionVault());
  const [arenaOpen, setArenaOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [savedJustNow, setSavedJustNow] = useState(false);
  const [savedInCollection, setSavedInCollection] = useState(false);
  const [savedEntryRecord, setSavedEntryRecord] = useState<any | null>(null);
  const [sharedJustNow, setSharedJustNow] = useState(false);

  // Derived fused specimen whenever both Head and Body are selected
  const fusion = useMemo(() => {
    if (!headPokemon || !bodyPokemon) return null;
    const built = buildFusedPokemon(headPokemon, bodyPokemon, {
      mode: 'balanced',
      typeMatrix,
    });
    if (!built) return null;
    return {
      ...built,
      generatedArtworkUrl: generatedArtworkUrl || null,
    };
  }, [headPokemon, bodyPokemon, generatedArtworkUrl, typeMatrix]);

  // Keep phase synchronized automatically across idle (0), partial (1), and loaded (2)
  useEffect(() => {
    const count = (headPokemon ? 1 : 0) + (bodyPokemon ? 1 : 0);
    if (count === 0) {
      if (phase !== 'idle') setPhase('idle');
      setIsGeneratingArt(false);
      setGeneratedArtworkUrl(null);
    } else if (count === 1) {
      if (phase !== 'partial') setPhase('partial');
      setIsGeneratingArt(false);
      setGeneratedArtworkUrl(null);
    } else if (phase === 'idle' || phase === 'partial') {
      setPhase('loaded');
    }
  }, [headPokemon, bodyPokemon, phase]);

  const handleSelectHead = useCallback(async (idOrName: number | string) => {
    setLoadError(null);
    setLoadingHead(true);
    playSound('click', { forceGesture: true });
    try {
      const specimen = await fetchFusionSpecimen(idOrName);
      setHeadPokemon(specimen);
      setGeneratedArtworkUrl(null);
      setSavedInCollection(false);
      setSavedEntryRecord(null);
      setIsGeneratingArt(false);
      setPhase((prev) => (prev === 'completed' || prev === 'splicing' ? 'loaded' : prev));
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load primary Pokémon genome.');
    } finally {
      setLoadingHead(false);
    }
  }, []);

  const handleSelectBody = useCallback(async (idOrName: number | string) => {
    setLoadError(null);
    setLoadingBody(true);
    playSound('click', { forceGesture: true });
    try {
      const specimen = await fetchFusionSpecimen(idOrName);
      setBodyPokemon(specimen);
      setGeneratedArtworkUrl(null);
      setSavedInCollection(false);
      setSavedEntryRecord(null);
      setIsGeneratingArt(false);
      setPhase((prev) => (prev === 'completed' || prev === 'splicing' ? 'loaded' : prev));
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load secondary Pokémon genome.');
    } finally {
      setLoadingBody(false);
    }
  }, []);

  // Auto-load specimen handed off from Pokémon Catch ([R] Send to Lab) or My Squad ([Select for Fusion])
  useEffect(() => {
    if (!pendingFusionHeadId) return;
    const idToLoad = pendingFusionHeadId;
    setPendingFusionHeadId(null);
    handleSelectHead(idToLoad);
  }, [pendingFusionHeadId, setPendingFusionHeadId, handleSelectHead]);

  const handleRandomizeHead = useCallback(() => {
    const randomId = Math.floor(Math.random() * 1025) + 1;
    handleSelectHead(randomId);
  }, [handleSelectHead]);

  const handleRandomizeBody = useCallback(() => {
    let randomId = Math.floor(Math.random() * 1025) + 1;
    if (headPokemon && randomId === headPokemon.id) {
      randomId = (randomId % 1025) + 1;
    }
    handleSelectBody(randomId);
  }, [handleSelectBody, headPokemon]);

  const handleSwapHeadAndBody = () => {
    if (!headPokemon || !bodyPokemon || phase === 'splicing') return;
    playSound('navigate', { forceGesture: true });
    const prevHead = headPokemon;
    const prevBody = bodyPokemon;
    setHeadPokemon(prevBody);
    setBodyPokemon(prevHead);
    setGeneratedArtworkUrl(null);
    if (phase === 'completed') setPhase('loaded');
  };

  const handleLoadBlueprint = useCallback(async (headId: number, bodyId: number) => {
    setLoadError(null);
    setLoadingHead(true);
    setLoadingBody(true);
    setGeneratedArtworkUrl(null);
    setIsGeneratingArt(false);
    playSound('click', { forceGesture: true });
    try {
      const [h, b] = await Promise.all([
        fetchFusionSpecimen(headId),
        fetchFusionSpecimen(bodyId),
      ]);
      setHeadPokemon(h);
      setBodyPokemon(b);
      setPhase('loaded');
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load Master Blueprint specimens.');
    } finally {
      setLoadingHead(false);
      setLoadingBody(false);
    }
  }, []);

  // STEP 2 -> STEP 3: Trigger real-time Gemini artwork synthesis inside FusionChamberRenderer
  const handleFuseGenomes = () => {
    if (!fusion || phase === 'splicing') return;
    playSound('navigate', { forceGesture: true });
    setIsGeneratingArt(true);
    setPhase('splicing');
  };

  const handleRequestRegenerate = () => {
    if (!fusion || phase === 'splicing') return;
    playSound('navigate', { forceGesture: true });
    setRegenerateNonce((n) => n + 1);
    setIsGeneratingArt(true);
    setPhase('splicing');
  };

  const handleFusionArtComplete = useCallback(
    (artworkUrl: string | null, _meta?: FusionArtworkResult) => {
      if (artworkUrl) {
        setGeneratedArtworkUrl(artworkUrl);
      }
      setIsGeneratingArt(false);
      setPhase('completed');
      setDnaCrystals((prev) => {
        const next = prev + 25;
        try {
          window.localStorage.setItem(CRYSTALS_STORAGE_KEY, String(next));
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
      playSound('victory', { forceGesture: true });
    },
    []
  );

  const handleSnapshotCaptured = useCallback((dataUrl: string) => {
    if (dataUrl) setGeneratedArtworkUrl(dataUrl);
  }, []);

  const handleSaveToSquad = async () => {
    if (!fusion || savedInCollection) return;
    playSound('click', { forceGesture: true });
    const nextVault = saveFusionToVault(fusion);
    setVault(nextVault);
    const saved = await addFusedPokemonToStorage(
      fusion,
      generatedArtworkUrl || fusion.generatedArtworkUrl || null
    ).catch(() => null);
    if (saved) setSavedEntryRecord(saved);
    setSavedInCollection(true);
    setSavedJustNow(true);
    window.setTimeout(() => setSavedJustNow(false), 1800);
  };

  const handleTestInBattleArena = async () => {
    if (!fusion) return;
    playSound('navigate', { forceGesture: true });
    let deployEntry = savedEntryRecord;
    if (!deployEntry) {
      const art = generatedArtworkUrl || fusion.generatedArtworkUrl || fusion.alpha?.artworkUrl;
      const headId = Number(fusion.alpha?.species_id || fusion.alpha?.id || 150);
      deployEntry = {
        id: `fusion_${headId}_${Number(fusion.beta?.species_id || fusion.beta?.id || 94)}_${Date.now()}`,
        pokemon_id: headId,
        species_id: headId,
        name: String(fusion.name || 'hybrid').toLowerCase(),
        display_name: fusion.name || 'Hybrid Pokémon',
        primary_type: String(fusion.types?.[0] || 'psychic').toLowerCase(),
        secondary_type: fusion.types?.[1] ? String(fusion.types[1]).toLowerCase() : null,
        cp: Math.round(Number(fusion.synergy?.combatPower || 12000) / 5),
        level: 50,
        is_fusion: true,
        artwork_url: art,
      };
    }
    if (onNavigate && typeof setPendingArenaDeployPokemon === 'function') {
      setPendingArenaDeployPokemon(deployEntry);
      onNavigate('arena-3d');
      return;
    }
    setArenaOpen(true);
  };

  const handleFuseAnother = () => {
    playSound('click', { forceGesture: true });
    setHeadPokemon(null);
    setBodyPokemon(null);
    setGeneratedArtworkUrl(null);
    setSavedInCollection(false);
    setSavedEntryRecord(null);
    setIsGeneratingArt(false);
    setPhase('idle');
    setLoadError(null);
  };

  const handleShareHybrid = async () => {
    if (!fusion) return;
    playSound('click', { forceGesture: true });
    const summary = `🧬 PokéFusion Lab — ${fusion.name} (${fusion.dexPair}) | ${fusion.types.map((t: string) => t.toUpperCase()).join(' / ')} | BST ${fusion.stats.base_stat_total} (${fusion.synergy.rankLabel}) | Ability: ${fusion.splicedAbility.display_name} | Signature Move: ${fusion.signatureMove.display_name}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(summary);
      }
    } catch {
      // Non-blocking clipboard error
    }
    setSharedJustNow(true);
    window.setTimeout(() => setSharedJustNow(false), 2000);
  };

  const handleLoadVaultItem = async (item: any) => {
    if (!item?.alpha?.id || !item?.beta?.id) return;
    setLoadingHead(true);
    setLoadingBody(true);
    try {
      const [a, b] = await Promise.all([
        fetchFusionSpecimen(item.alpha.id),
        fetchFusionSpecimen(item.beta.id),
      ]);
      setHeadPokemon(a);
      setBodyPokemon(b);
      setGeneratedArtworkUrl(item.generatedArtworkUrl || null);
      setPhase('completed');
    } finally {
      setLoadingHead(false);
      setLoadingBody(false);
    }
  };

  const handleVictoryXp = async (fusionName: string, uid: string) => {
    try {
      const res = await submitMatchResult?.({
        matchId: `fusion-arena-${uid}-${Date.now()}`,
        mode: 'fusion_lab',
        result: 'win',
        opponentType: 'cpu',
        difficulty: 'normal',
        winnerName: fusionName,
      });
      return Number(res?.xpAwarded || res?.totalXpAwarded || 0);
    } catch {
      return 0;
    }
  };

  return (
    <main
      className="relative isolate min-h-dvh bg-transparent text-slate-100 pl-mobile-nav-clearance overflow-x-hidden"
      data-generating-art={isGeneratingArt ? 'true' : 'false'}
      data-lab-phase={phase}
    >
      <PokeLabBackdrop />
      <div className="relative z-10 max-w-[1400px] mx-auto px-4 sm:px-6 pt-4 space-y-4">
        {/* TOP HEADER BAR */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <BackButton onNavigate={onNavigate} fallbackRoute="home" />
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white leading-none">
                PokéFusion Lab
              </h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <p className="text-[11px] text-slate-400 font-medium">
                  GENE SPLICER • Fuse any two Pokémon into custom hybrid fighters
                </p>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/45 text-[9px] font-black uppercase tracking-wider text-amber-300">
                  <Zap className="w-2.5 h-2.5 fill-amber-300" />
                  EXPERIMENTAL MODE
                </span>
              </div>
            </div>
          </div>

          {/* Top-Right Lab Counters & Squad Vault Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-950/75 border border-purple-500/45 text-xs font-bold text-purple-200 shadow-[0_0_16px_rgba(168,85,247,0.18)]">
              <Dna className="w-3.5 h-3.5 text-fuchsia-300" />
              <span>DNA Crystals:</span>
              <span className="font-mono-num font-black text-white">
                {dnaCrystals.toLocaleString()}
              </span>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-950/55 border border-amber-500/45 text-xs font-bold text-amber-200 shadow-[0_0_16px_rgba(245,158,11,0.15)]">
              <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
              <span>Sync Power:</span>
              <span className="font-mono-num font-black text-white">{syncPower}%</span>
            </div>

            <HowItWorksButton modeId="fusion" onNavigate={onNavigate} />

            <button
              type="button"
              onClick={() => setVaultOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 hover:border-purple-400/60 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5 text-purple-300" />
              <span>Squad ({vault.length})</span>
            </button>
          </div>
        </header>

        {loadError && (
          <div className="rounded-xl border border-rose-500/45 bg-rose-950/70 px-3.5 py-2 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {/* MAIN 3-COLUMN LAB WORKSPACE: DOCK A (PURPLE) | REACTOR CORE V4.2 | DOCK B (CYAN) */}
        <div className="grid grid-cols-1 xl:grid-cols-[316px_minmax(0,1fr)_316px] gap-4 xl:gap-3 items-stretch">
          <SpecimenSlotCard
            role="head"
            pokemon={headPokemon}
            loading={loadingHead}
            phase={phase}
            onSelectPokemonId={handleSelectHead}
            onRandomize={handleRandomizeHead}
            onClear={() => setHeadPokemon(null)}
          />

          <FusionChamberStage
            phase={phase}
            headPokemon={headPokemon}
            bodyPokemon={bodyPokemon}
            fusion={fusion}
            regenerateNonce={regenerateNonce}
            onFusionArtComplete={handleFusionArtComplete}
            onSnapshotCaptured={handleSnapshotCaptured}
            onFuse={handleFuseGenomes}
            onSwap={handleSwapHeadAndBody}
            onOpenArena={handleTestInBattleArena}
            onSaveToSquad={handleSaveToSquad}
            onOpenGeneticTree={() => setTreeOpen(true)}
            onFuseAnother={handleFuseAnother}
            onShareHybrid={handleShareHybrid}
            onRequestAiEnhance={handleRequestRegenerate}
            onViewInSquad={() => onNavigate?.('squad')}
            savedJustNow={savedJustNow}
            savedInCollection={savedInCollection}
            sharedJustNow={sharedJustNow}
          />

          <SpecimenSlotCard
            role="body"
            pokemon={bodyPokemon}
            loading={loadingBody}
            phase={phase}
            onSelectPokemonId={handleSelectBody}
            onRandomize={handleRandomizeBody}
            onClear={() => setBodyPokemon(null)}
          />
        </div>

        {/* BOTTOM FULL-WIDTH FUSION BREAKDOWN & COMBAT PROFILE */}
        <FusionBreakdownBar phase={phase} fusion={fusion} />

        {/* REFERENCE FUSION MATRIX — 16 VALIDATED MASTER BLUEPRINTS */}
        <MasterBlueprintsMatrix
          activeHeadId={headPokemon?.species_id || headPokemon?.id || null}
          activeBodyId={bodyPokemon?.species_id || bodyPokemon?.id || null}
          disabled={phase === 'splicing' || loadingHead || loadingBody}
          onLoadBlueprint={handleLoadBlueprint}
        />
      </div>

      {/* INTERACTIVE LAB MODALS */}
      <FusionArenaModal
        open={arenaOpen}
        onClose={() => setArenaOpen(false)}
        fusion={fusion}
        typeMatrix={typeMatrix}
        vault={vault}
        onVictoryXp={handleVictoryXp}
      />
      <GeneticTreeModal
        open={treeOpen}
        onClose={() => setTreeOpen(false)}
        fusion={fusion}
      />
      <FusionSquadVaultModal
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        vault={vault}
        onLoadVaultItem={handleLoadVaultItem}
        onDeleteVaultItem={(id) => setVault(deleteFusionFromVault(id))}
      />
    </main>
  );
}
