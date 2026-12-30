export const POKEDRAFT_HD_BG_URL = '/assets/pokedraft/pokedraft-ash-roster-bg.jpg';

/**
 * Strictly locked, static full-bleed HD Ash & Signature Pokémon Roster backdrop
 * for all PokéDraft routes (`/pokedraft`, `/matchup/:id`, `/draft-local`, `/draft/:id`,
 * `/comparison/:id`, and loading/hydration states).
 *
 * Intentionally has ZERO parallax, ZERO pointer/scroll listeners, ZERO zoom/scale transforms,
 * and matches the exact `center / cover / fixed` coordinates used in `index.html`,
 * `LoadingScreen.tsx`, and `App.jsx` so the background NEVER moves even 1px during loading,
 * hydration, scrolling, or mouse movement.
 */
export default function PokeDraftBackdrop({
  imageUrl = POKEDRAFT_HD_BG_URL,
}) {
  return (
    <>
      {/* z-0: Locked Full-Viewport Static PokéDraft Roster Background (zero movement) */}
      <div
        aria-hidden="true"
        data-testid="pokedraft-hd-backdrop"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
        style={{
          backgroundColor: '#070b14',
          backgroundImage: imageUrl ? `url('${imageUrl}')` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
          backgroundRepeat: 'no-repeat',
          backgroundAttachment: 'fixed',
          transform: 'none',
        }}
      />

      {/* z-[1]: Static Dark-Slate Readability Scrim (matches Frame-0 index.html & App.jsx) */}
      <div
        aria-hidden="true"
        data-testid="pokedraft-hd-scrim"
        className="fixed inset-0 z-[1] pointer-events-none select-none"
        style={{
          backgroundColor: 'rgba(10, 15, 28, 0.72)',
        }}
      />
    </>
  );
}
