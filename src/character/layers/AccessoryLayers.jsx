const INK = '#0F172A';

export function BackpackBehindLayer({ back = 'none', view = 'front' }) {
  if (!back || back === 'none' || view === 'back') return null;

  return (
    <g data-layer="back_accessory_behind" stroke={INK} strokeWidth="2.1" strokeLinejoin="round">
      {back === 'field_backpack' && (
        <rect x="122" y="182" width="116" height="92" rx="18" fill="#1E3A5F" />
      )}
      {back === 'champion_pack' && (
        <path d="M 118 186 L 242 186 L 234 276 L 126 276 Z" fill="#1E293B" />
      )}
      {back === 'compact_sling' && (
        <circle cx="228" cy="264" r="17" fill="#DC2626" />
      )}
    </g>
  );
}

export function BackpackFrontLayer({ back = 'none', view = 'front' }) {
  if (!back || back === 'none') return null;

  if (view === 'back') {
    return (
      <g data-layer="back_accessory_front" stroke={INK} strokeWidth="2.1" strokeLinejoin="round">
        {back === 'compact_sling' ? (
          <>
            <line x1="142" y1="184" x2="220" y2="270" stroke="#334155" strokeWidth="9" strokeLinecap="round" />
            <rect x="164" y="218" width="52" height="58" rx="14" fill="#DC2626" />
            <line x1="166" y1="247" x2="214" y2="247" stroke="#F8FAFC" strokeWidth="3" />
            <circle cx="190" cy="247" r="6" fill="#F8FAFC" />
          </>
        ) : (
          <>
            <rect
              x="140"
              y="186"
              width="80"
              height="94"
              rx="18"
              fill={back === 'champion_pack' ? '#1E293B' : '#1D4ED8'}
            />
            <rect
              x="150"
              y="224"
              width="60"
              height="44"
              rx="10"
              fill={back === 'champion_pack' ? '#334155' : '#1E40AF'}
            />
            <line
              x1="150"
              y1="208"
              x2="210"
              y2="208"
              stroke={back === 'champion_pack' ? '#20E6F0' : '#FBBF24'}
              strokeWidth="3"
            />
          </>
        )}
      </g>
    );
  }

  // Front view shoulder straps aligned cleanly over torso
  return (
    <g data-layer="back_accessory_front" stroke={INK} strokeWidth="1.9" strokeLinecap="round">
      {back === 'compact_sling' ? (
        <path d="M 148 181 L 219 282" fill="none" stroke="#334155" strokeWidth="7" />
      ) : (
        <>
          <path d="M 147 180 Q 151 224 143 262" fill="none" stroke="#1E293B" strokeWidth="7.5" />
          <path d="M 213 180 Q 209 224 217 262" fill="none" stroke="#1E293B" strokeWidth="7.5" />
        </>
      )}
    </g>
  );
}

export function NeckAccessoryLayer({ neck = 'none', view = 'front' }) {
  if (!neck || neck === 'none') return null;

  return (
    <g data-layer="neck_accessory" stroke={INK} strokeWidth="2" strokeLinejoin="round">
      {neck === 'crimson_scarf' && (
        <g>
          <path d="M 157 170 Q 180 188 203 170 L 207 188 Q 180 202 153 188 Z" fill="#DC2626" />
          {view === 'front' && (
            <path d="M 183 188 L 198 238 L 178 242 L 171 190 Z" fill="#B91C1C" />
          )}
        </g>
      )}

      {neck === 'neckerchief' && view === 'front' && (
        <g>
          <path d="M 164 176 L 180 191 L 196 176 L 192 188 L 180 204 L 168 188 Z" fill="#F97316" />
          <polygon points="175,193 185,193 183,222 177,222" fill="#EA580C" />
        </g>
      )}

      {neck === 'headphones' && (
        <g>
          <path d="M 134 118 Q 134 55 180 55 Q 226 55 226 118" fill="none" stroke="#334155" strokeWidth="6" />
          <rect x="125" y="106" width="12" height="28" rx="6" fill="#0F172A" />
          <rect x="223" y="106" width="12" height="28" rx="6" fill="#0F172A" />
          <circle cx="131" cy="120" r="3" fill="#20E6F0" stroke="none" />
          <circle cx="229" cy="120" r="3" fill="#20E6F0" stroke="none" />
        </g>
      )}

      {neck === 'pendant' && view === 'front' && (
        <g>
          <path d="M 165 178 Q 180 198 195 178" fill="none" stroke="#94A3B8" strokeWidth="2.2" />
          <polygon points="180,192 186,200 180,208 174,200" fill="#20E6F0" />
        </g>
      )}
    </g>
  );
}

export function WristAccessoryLayer({ wrist = 'none' }) {
  if (!wrist || wrist === 'none') return null;

  return (
    <g data-layer="wrist_accessory" stroke={INK} strokeWidth="1.8" strokeLinejoin="round">
      {wrist === 'power_wristband' && (
        <rect x="103" y="287" width="17" height="9" rx="3" fill="#EF4444" />
      )}
      {wrist === 'mega_bracelet' && (
        <g>
          <rect x="103" y="286" width="17" height="10" rx="3" fill="#1E293B" />
          <circle cx="111.5" cy="291" r="3.8" fill="#20E6F0" />
        </g>
      )}
      {wrist === 'dual_gauntlet' && (
        <>
          <rect x="103" y="280" width="18" height="17" rx="3" fill="#334155" />
          <rect x="239" y="280" width="18" height="17" rx="3" fill="#334155" />
        </>
      )}
    </g>
  );
}

export function EyewearLayer({ eyewear = 'none', view = 'front' }) {
  if (!eyewear || eyewear === 'none' || view !== 'front') return null;

  if (eyewear === 'arena_goggles') {
    return (
      <g data-layer="eyewear" stroke={INK} strokeWidth="2" strokeLinejoin="round">
        <path d="M 137 91 Q 180 83 223 91" fill="none" stroke="#334155" strokeWidth="6" />
        <rect x="148" y="80" width="28" height="18" rx="6" fill="#0F172A" />
        <rect x="184" y="80" width="28" height="18" rx="6" fill="#0F172A" />
        <rect x="152" y="83" width="20" height="12" rx="4" fill="#38BDF8" opacity="0.85" stroke="none" />
        <rect x="188" y="83" width="20" height="12" rx="4" fill="#38BDF8" opacity="0.85" stroke="none" />
      </g>
    );
  }

  return (
    <g data-layer="eyewear" stroke={INK} strokeWidth="2" strokeLinejoin="round">
      {/* Temple Bridge */}
      <line x1="171" y1="117" x2="189" y2="117" stroke="#E2E8F0" strokeWidth="2.2" />
      {eyewear === 'round_glasses' && (
        <>
          <circle cx="159" cy="118" r="12" fill="rgba(186, 230, 253, 0.2)" stroke="#CBD5E1" strokeWidth="2.4" />
          <circle cx="201" cy="118" r="12" fill="rgba(186, 230, 253, 0.2)" stroke="#CBD5E1" strokeWidth="2.4" />
        </>
      )}
      {eyewear === 'tactical_glasses' && (
        <>
          <rect x="145" y="110" width="27" height="14" rx="3" fill="rgba(32, 230, 240, 0.16)" stroke="#20E6F0" strokeWidth="2.2" />
          <rect x="188" y="110" width="27" height="14" rx="3" fill="rgba(32, 230, 240, 0.16)" stroke="#20E6F0" strokeWidth="2.2" />
        </>
      )}
      {eyewear === 'sport_sunglasses' && (
        <>
          <path d="M 142 110 L 174 112 L 171 126 Q 156 129 144 123 Z" fill="#090D16" />
          <path d="M 218 110 L 186 112 L 189 126 Q 204 129 216 123 Z" fill="#090D16" />
          <line x1="148" y1="115" x2="164" y2="122" stroke="#38BDF8" strokeWidth="2" opacity="0.7" />
          <line x1="192" y1="115" x2="208" y2="122" stroke="#38BDF8" strokeWidth="2" opacity="0.7" />
        </>
      )}
    </g>
  );
}

export function HeadwearLayer({ headwear = 'none', view = 'front' }) {
  if (!headwear || headwear === 'none') return null;

  return (
    <g data-layer="headwear" stroke={INK} strokeWidth="2.1" strokeLinejoin="round">
      {headwear === 'trainer_cap' && (
        <g>
          {/* Crown */}
          <path d="M 134 86 C 134 45, 226 45, 226 86 Z" fill="#DC2626" />
          {/* White Front Emblem Panel */}
          {view === 'front' ? (
            <>
              <path d="M 152 84 C 154 54, 206 54, 208 84 Z" fill="#F8FAFC" />
              {/* Original Legends Crest Arc */}
              <path d="M 167 74 Q 180 62 193 74" fill="none" stroke="#0F172A" strokeWidth="2.4" />
              <circle cx="180" cy="74" r="3" fill="#20E6F0" stroke="none" />
              {/* Cap Brim */}
              <path d="M 132 86 Q 180 77 228 86 Q 232 95 180 94 Q 128 95 132 86 Z" fill="#991B1B" />
            </>
          ) : (
            <path d="M 164 82 Q 180 76 196 82 L 194 88 L 166 88 Z" fill="#1E293B" />
          )}
        </g>
      )}

      {headwear === 'explorer_hat' && (
        <g>
          <path d="M 140 82 C 142 48, 218 48, 220 82 Z" fill="#1D4ED8" />
          <ellipse cx="180" cy="84" rx="64" ry="12" fill="#1E40AF" />
          <path d="M 141 78 Q 180 84 219 78" fill="none" stroke="#FBBF24" strokeWidth="3.5" />
        </g>
      )}

      {headwear === 'knit_beanie' && (
        <g>
          <path d="M 135 90 C 135 45, 225 45, 225 90 Z" fill="#334155" />
          <rect x="133" y="78" width="94" height="15" rx="6" fill="#475569" />
          <line x1="154" y1="79" x2="154" y2="92" stroke="#1E293B" strokeWidth="1.6" />
          <line x1="180" y1="79" x2="180" y2="92" stroke="#1E293B" strokeWidth="1.6" />
          <line x1="206" y1="79" x2="206" y2="92" stroke="#1E293B" strokeWidth="1.6" />
        </g>
      )}

      {headwear === 'sport_visor' && (
        <g>
          <rect x="134" y="74" width="92" height="14" rx="5" fill="#0F172A" />
          <path d="M 136 81 L 224 81" stroke="#20E6F0" strokeWidth="2.5" />
          {view === 'front' && (
            <path d="M 134 86 Q 180 79 226 86 Q 226 95 180 94 Q 134 95 134 86 Z" fill="#0E7490" />
          )}
        </g>
      )}
    </g>
  );
}
