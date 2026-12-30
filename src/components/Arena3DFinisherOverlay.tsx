import React from 'react';
import FinisherCinematicOverlay from './FinisherCinematicOverlay.tsx';
import type { KoFinisherPhase } from '../three/arena3d/Arena3DKoFinisher.ts';
import type { CinematicKoMode, UltraFinisherPhase } from '../lib/finisherCinematic.ts';

export interface Arena3DFinisherOverlayProps {
  phase: KoFinisherPhase | UltraFinisherPhase;
  cinematicMode?: CinematicKoMode;
  isMatchEnd: boolean;
  canSkip: boolean;
  isPaused?: boolean;
  reducedMotion?: boolean;
  winnerName: string;
  winnerPokemonId?: number;
  winnerBaseSpeciesId?: number | null;
  winnerArtworkUrl?: string | null;
  winnerHpPct?: number | null;
  loserName?: string;
  finishingMoveName?: string | null;
  finishingMoveType?: string | null;
  scoreLabel?: string | null;
  eyebrowLabel?: string | null;
  calloutTag?: string | null;
  impactFlashActive?: boolean;
  recallProgress?: number;
  exitFadeProgress?: number;
  isPlayerWinner: boolean;
  winnerSide?: 'A' | 'B';
  onSkip?: () => void;
}

/**
 * Arena 3D Finisher Overlay — thin wrapper delegating to the shared
 * `FinisherCinematicOverlay` (`mode="arena-3d"`) so `/arena-3d/battle` and
 * `/draft` + `/auction` Auto Battle share one unified anime-cinema presentation,
 * pooled type VFX canvas, adaptive callouts, and photosensitivity/reduced-motion guards.
 */
export default function Arena3DFinisherOverlay({
  phase = 'none',
  cinematicMode = 'full',
  isMatchEnd = false,
  canSkip = false,
  isPaused = false,
  reducedMotion = false,
  winnerName = 'Pokémon',
  winnerPokemonId,
  winnerBaseSpeciesId = null,
  winnerArtworkUrl = null,
  winnerHpPct = null,
  loserName = '',
  finishingMoveName = null,
  finishingMoveType = 'normal',
  scoreLabel = null,
  eyebrowLabel = null,
  calloutTag = null,
  impactFlashActive = false,
  recallProgress = 0,
  exitFadeProgress = 0,
  isPlayerWinner = true,
  winnerSide = 'A',
  onSkip,
}: Arena3DFinisherOverlayProps) {
  return (
    <FinisherCinematicOverlay
      mode="arena-3d"
      testId="arena-3d-finisher-overlay"
      cinematicMode={cinematicMode}
      phase={phase}
      isMatchEnd={isMatchEnd}
      canSkip={canSkip}
      isPaused={isPaused}
      reducedMotion={reducedMotion}
      winnerName={winnerName}
      winnerPokemonId={winnerPokemonId}
      winnerBaseSpeciesId={winnerBaseSpeciesId}
      winnerArtworkUrl={winnerArtworkUrl}
      winnerHpPct={winnerHpPct}
      loserName={loserName}
      finishingMoveName={finishingMoveName}
      finishingMoveType={finishingMoveType}
      scoreLabel={scoreLabel}
      eyebrowLabel={eyebrowLabel}
      calloutTag={calloutTag}
      impactFlashActive={impactFlashActive}
      recallProgress={recallProgress}
      exitFadeProgress={exitFadeProgress}
      isPlayerWinner={isPlayerWinner}
      winnerSide={winnerSide}
      winnerNormX={winnerSide === 'A' ? 0.32 : 0.68}
      winnerNormY={0.58}
      loserNormX={winnerSide === 'A' ? 0.68 : 0.32}
      loserNormY={0.58}
      onSkip={onSkip}
    />
  );
}
