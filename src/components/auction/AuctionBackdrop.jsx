export const AUCTION_LEGENDARY_GRID_BG_URL =
  '/assets/auction/auction-legendary-grid-bg.jpg';

/**
 * Permanent, non-swapping 23-panel Legendary Pokémon grid background locked
 * exclusively across all Pokémon Auction routes (`/pokemonauction`, `/auction/*`,
 * `/auction-local`, lobbies, loading skeletons, and active bid/battle stages).
 */
export default function AuctionBackdrop({
  imageUrl = AUCTION_LEGENDARY_GRID_BG_URL,
}) {
  return (
    <>
      <div
        aria-hidden="true"
        data-testid="auction-legendary-backdrop"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 0,
          pointerEvents: 'none',
          backgroundColor: '#070b14',
          backgroundImage: `url('${imageUrl}')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
        }}
      />
      <div
        aria-hidden="true"
        data-testid="auction-legendary-scrim"
        className="fixed inset-0 z-10 pointer-events-none select-none"
        style={{
          background: [
            'linear-gradient(180deg, rgba(10, 15, 28, 0.78) 0%, rgba(10, 15, 28, 0.68) 42%, rgba(10, 15, 28, 0.72) 72%, rgba(10, 15, 28, 0.84) 100%)',
            'radial-gradient(ellipse 84% 72% at 50% 45%, rgba(10, 15, 28, 0.14) 0%, rgba(10, 15, 28, 0.44) 100%)',
          ].join(', '),
        }}
      />
    </>
  );
}
