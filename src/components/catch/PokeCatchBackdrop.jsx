export const POKECATCH_STARTERS_BG_URL = '/assets/backgrounds/catch-starters-bg.jpg';
export const POKECATCH_FOREST_BG_URL = POKECATCH_STARTERS_BG_URL;

/**
 * Locked full-bleed Starter Mega-Evolution backdrop for PokéCatch World (`/catch`).
 * Strictly fixed at z-0 with zero parallax/scroll shift and a balanced dark-slate
 * scrim at z-[1] (`rgba(8, 12, 22, 0.56)` -> `0.78`) so cards and HUD remain razor sharp.
 */
export default function PokeCatchBackdrop({
  imageUrl = POKECATCH_STARTERS_BG_URL,
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="pokecatch-hd-backdrop"
        className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
        style={{
          backgroundColor: '#080c16',
          backgroundImage: imageUrl ? `url('${imageUrl}')` : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center center',
          backgroundRepeat: 'no-repeat',
          backgroundAttachment: 'fixed',
          transform: 'none',
        }}
      />

      <div
        aria-hidden="true"
        data-testid="pokecatch-hd-scrim"
        className="fixed inset-0 z-[1] pointer-events-none select-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(8, 12, 22, 0.62) 0%, rgba(8, 12, 22, 0.56) 45%, rgba(8, 12, 22, 0.78) 100%)',
        }}
      />
    </>
  );
}
