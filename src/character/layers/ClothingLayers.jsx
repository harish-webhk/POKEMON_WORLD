import { resolveGarmentPalette } from './characterPalettes.js';

const STROKE_INK = '#0F172A';

export function PantsLayer({
  gender = 'male',
  pants = 'cargo_pants',
  pantsColor = 'obsidian',
  view = 'front',
}) {
  const pal = resolveGarmentPalette(pantsColor);
  const isFemale = gender === 'female';
  const hipL = isFemale ? 136 : 139;
  const hipR = isFemale ? 224 : 221;

  const renderShorts = () => (
    <g>
      <path
        d={`M ${hipL} 290 L ${hipR} 290 L 228 368 L 191 368 L 180 326 L 169 368 L 132 368 Z`}
        fill={pal.hex}
      />
      <rect x={hipL + 1} y="290" width={hipR - hipL - 2} height="9" rx="2" fill={pal.shadow} />
      <path d="M 132 362 L 169 362 M 191 362 L 228 362" stroke={pal.accent} strokeWidth="2.4" />
    </g>
  );

  const renderAceBottoms = () => (
    <g>
      {/* Leggings / Tights */}
      <path
        d={`M ${hipL + 4} 296 L 138 396 L 136 484 L 158 484 L 166 396 L 176 305 L 184 305 L 194 396 L 202 484 L 224 484 L 222 396 L ${hipR - 4} 296 Z`}
        fill="#1E293B"
      />
      {/* Pleated Overskirt / Arena Kilt */}
      <path
        d={`M ${hipL - 1} 290 L ${hipR + 1} 290 L 234 366 Q 180 374 126 366 Z`}
        fill={pal.hex}
      />
      <path d="M 152 299 L 146 367 M 180 299 L 180 370 M 208 299 L 214 367" stroke={pal.shadow} strokeWidth="1.8" />
      <path d="M 129 356 Q 180 364 231 356" fill="none" stroke={pal.accent} strokeWidth="2.4" />
    </g>
  );

  const renderFullPants = () => (
    <g>
      <path
        d={`M ${hipL} 290 L ${hipR} 290 L 226 396 L 227 480 L 199 480 L 193 396 L 180 326 L 167 396 L 161 480 L 133 480 L 134 396 Z`}
        fill={pal.hex}
      />
      {/* Waistband */}
      <rect x={hipL + 1} y="290" width={hipR - hipL - 2} height="9" rx="2" fill={pal.shadow} />
      {view === 'front' && (
        <>
          <line x1="180" y1="299" x2="180" y2="324" stroke={pal.shadow} strokeWidth="1.8" />
          <rect x="174" y="290" width="12" height="9" rx="1.5" fill="#FBBF24" stroke={STROKE_INK} strokeWidth="1.4" />
        </>
      )}
      {pants === 'sports_trousers' && (
        <>
          <line x1="137" y1="302" x2="135" y2="476" stroke={pal.accent} strokeWidth="3.2" />
          <line x1="223" y1="302" x2="225" y2="476" stroke={pal.accent} strokeWidth="3.2" />
        </>
      )}
      {pants === 'cargo_pants' && (
        <>
          <rect x="129" y="362" width="16" height="28" rx="3" fill={pal.shadow} />
          <rect x="215" y="362" width="16" height="28" rx="3" fill={pal.shadow} />
          <line x1="133" y1="452" x2="161" y2="452" stroke={pal.accent} strokeWidth="2.2" />
          <line x1="199" y1="452" x2="227" y2="452" stroke={pal.accent} strokeWidth="2.2" />
        </>
      )}
      {pants === 'jeans' && (
        <path
          d="M 142 394 Q 152 388 162 394 M 198 394 Q 208 388 218 394"
          fill="none"
          stroke={pal.shadow}
          strokeWidth="1.6"
        />
      )}
      {pants === 'casual_trousers' && (
        <>
          <line x1="150" y1="304" x2="147" y2="474" stroke={pal.shadow} strokeWidth="1.3" opacity="0.65" />
          <line x1="210" y1="304" x2="213" y2="474" stroke={pal.shadow} strokeWidth="1.3" opacity="0.65" />
        </>
      )}
    </g>
  );

  return (
    <g data-layer="pants" stroke={STROKE_INK} strokeWidth="2.1" strokeLinejoin="round">
      {pants === 'shorts'
        ? renderShorts()
        : pants === 'ace_bottoms'
          ? renderAceBottoms()
          : renderFullPants()}
    </g>
  );
}

export function ShoesLayer({
  shoes = 'cyber_hitops',
  shoesColor = 'crimson',
  view = 'front',
}) {
  const pal = resolveGarmentPalette(shoesColor);
  const topY = shoes === 'boots' ? 444 : shoes === 'cyber_hitops' ? 464 : 478;

  return (
    <g data-layer="shoes" stroke={STROKE_INK} strokeWidth="2.1" strokeLinejoin="round">
      {[
        { x: 127, dir: -1 },
        { x: 196, dir: 1 },
      ].map(({ x, dir }, idx) => {
        const toeLeft = dir < 0 ? x - 3 : x + 1;
        const width = 38;
        return (
          <g key={idx}>
            {/* Boot / Hi-top Upper Cuff */}
            <path
              d={`M ${x + 6} ${topY} L ${x + 33} ${topY} L ${x + 35} 495 L ${x + 3} 495 Z`}
              fill={shoes === 'casual_footwear' ? pal.shadow : pal.hex}
            />
            {/* Shoe Body */}
            <path
              d={`M ${toeLeft} 493 Q ${x + width / 2} 486 ${x + width + 1} 495 L ${x + width + 2} 513 L ${toeLeft - 1} 513 Z`}
              fill={pal.hex}
            />
            {/* White Midsole / Tread */}
            <rect
              x={toeLeft - 1}
              y="507"
              width={width + 3}
              height="8"
              rx="3"
              fill={shoes === 'boots' ? '#1E293B' : '#F8FAFC'}
            />
            {view === 'front' && (
              <>
                <line x1={x + 12} y1={topY + 8} x2={x + 26} y2={topY + 8} stroke="#F8FAFC" strokeWidth="2" />
                <line x1={x + 12} y1={topY + 15} x2={x + 26} y2={topY + 15} stroke="#F8FAFC" strokeWidth="2" />
                {(shoes === 'sports_shoes' || shoes === 'cyber_hitops') && (
                  <path
                    d={`M ${x + 6} 501 L ${x + 32} 496`}
                    stroke={pal.accent}
                    strokeWidth="2.6"
                  />
                )}
              </>
            )}
          </g>
        );
      })}
    </g>
  );
}

export function ShirtLayer({
  gender = 'male',
  shirt = 'mockneck',
  shirtColor = 'obsidian',
  view = 'front',
}) {
  const pal = resolveGarmentPalette(shirtColor);
  const isFemale = gender === 'female';
  const shoulderL = isFemale ? 131 : 124;
  const shoulderR = isFemale ? 229 : 236;
  const waistL = isFemale ? 148 : 142;
  const waistR = isFemale ? 212 : 218;
  const hipL = isFemale ? 137 : 139;
  const hipR = isFemale ? 223 : 221;
  const hemY = shirt === 'trainer_tunic' ? 314 : 295;
  const hasLongSleeves = shirt === 'hoodie' || shirt === 'mockneck';
  const isSleeveless = shirt === 'sleeveless';

  return (
    <g data-layer="shirt" stroke={STROKE_INK} strokeWidth="2.1" strokeLinejoin="round">
      {/* Sleeves */}
      {!isSleeveless &&
        (hasLongSleeves ? (
          <>
            <path
              d={`M ${shoulderL} 184 L 112 260 L 106 289 L 122 292 L 131 258 L ${shoulderL + 13} 198 Z`}
              fill={pal.hex}
            />
            <path
              d={`M ${shoulderR} 184 L 248 260 L 254 289 L 238 292 L 229 258 L ${shoulderR - 13} 198 Z`}
              fill={pal.hex}
            />
          </>
        ) : (
          <>
            <path
              d={`M ${shoulderL} 184 L ${shoulderL - 14} 226 L ${shoulderL + 2} 234 L ${shoulderL + 13} 200 Z`}
              fill={pal.hex}
            />
            <path
              d={`M ${shoulderR} 184 L ${shoulderR + 14} 226 L ${shoulderR - 2} 234 L ${shoulderR - 13} 200 Z`}
              fill={pal.hex}
            />
          </>
        ))}

      {/* Main Shirt Body */}
      <path
        d={`M ${shoulderL + 4} 183 Q 180 175 ${shoulderR - 4} 183 L ${waistR} 256 L ${hipR} ${hemY} L ${hipL} ${hemY} L ${waistL} 256 Z`}
        fill={pal.hex}
      />

      {/* Collar / Neckline Variations */}
      {shirt === 'mockneck' && (
        <path
          d="M 164 169 Q 180 176 196 169 L 198 184 Q 180 190 162 184 Z"
          fill={pal.shadow}
        />
      )}
      {shirt === 'casual_shirt' && view === 'front' && (
        <>
          <polygon points="164,179 180,196 171,197" fill="#FFFFFF" />
          <polygon points="196,179 180,196 189,197" fill="#FFFFFF" />
          <line x1="180" y1="196" x2="180" y2="293" stroke={pal.shadow} strokeWidth="1.6" />
        </>
      )}
      {shirt === 'hoodie' && (
        <>
          <path
            d="M 155 181 Q 180 196 205 181 Q 198 168 180 168 Q 162 168 155 181 Z"
            fill={pal.shadow}
          />
          {view === 'front' && (
            <>
              <line x1="173" y1="190" x2="173" y2="218" stroke="#FFFFFF" strokeWidth="2" />
              <line x1="187" y1="190" x2="187" y2="218" stroke="#FFFFFF" strokeWidth="2" />
              <path d="M 154 256 L 206 256 L 210 288 L 150 288 Z" fill={pal.shadow} opacity="0.5" />
            </>
          )}
        </>
      )}
      {shirt === 'sportswear' && (
        <>
          <path d={`M ${waistL + 6} 214 L ${waistR - 6} 214`} stroke={pal.accent} strokeWidth="5" />
          <path d="M 165 180 Q 180 194 195 180" fill="none" stroke={pal.accent} strokeWidth="2.5" />
        </>
      )}
      {shirt === 'trainer_tunic' && view === 'front' && (
        <>
          <path d="M 180 184 L 180 314" stroke={pal.accent} strokeWidth="2.2" />
          <circle cx="180" cy="222" r="9" fill="none" stroke={pal.accent} strokeWidth="2" />
          <path d="M 171 222 L 189 222" stroke={pal.accent} strokeWidth="2" />
        </>
      )}
    </g>
  );
}

export function OuterwearLayer({
  gender = 'male',
  outerwear = 'open_jacket',
  outerwearColor = 'crimson',
  view = 'front',
}) {
  if (!outerwear || outerwear === 'none') return null;

  const pal = resolveGarmentPalette(outerwearColor);
  const isFemale = gender === 'female';
  const shoulderL = isFemale ? 129 : 122;
  const shoulderR = isFemale ? 231 : 238;
  const hemY = outerwear === 'long_coat' ? 404 : outerwear === 'bomber_jacket' ? 278 : 299;
  const isVest = outerwear === 'field_vest';

  return (
    <g data-layer="outerwear" stroke={STROKE_INK} strokeWidth="2.1" strokeLinejoin="round">
      {/* Jacket Sleeves */}
      {!isVest && (
        <>
          <path
            d={`M ${shoulderL} 183 L 109 258 L 104 287 L 122 290 L 131 258 L ${shoulderL + 13} 198 Z`}
            fill={pal.hex}
          />
          <rect x="104" y="280" width="18" height="9" rx="2" fill={pal.shadow} />
          <path
            d={`M ${shoulderR} 183 L 251 258 L 256 287 L 238 290 L 229 258 L ${shoulderR - 13} 198 Z`}
            fill={pal.hex}
          />
          <rect x="238" y="280" width="18" height="9" rx="2" fill={pal.shadow} />
        </>
      )}

      {view === 'back' ? (
        <path
          d={`M ${shoulderL} 183 Q 180 174 ${shoulderR} 183 L ${isFemale ? 218 : 222} ${hemY} L ${isFemale ? 142 : 138} ${hemY} Z`}
          fill={pal.hex}
        />
      ) : (
        <>
          {/* Left Front Flap */}
          <path
            d={`M ${shoulderL} 183 L 166 181 L 169 298 L 164 ${hemY} L ${isFemale ? 136 : 137} ${hemY} L ${isFemale ? 145 : 140} 256 Z`}
            fill={pal.hex}
          />
          {/* Right Front Flap */}
          <path
            d={`M ${shoulderR} 183 L 194 181 L 191 298 L 196 ${hemY} L ${isFemale ? 224 : 223} ${hemY} L ${isFemale ? 215 : 220} 256 Z`}
            fill={pal.hex}
          />
          {/* Raised Stand Collar */}
          <path
            d="M 156 182 L 164 166 L 171 182 Z M 204 182 L 196 166 L 189 182 Z"
            fill={pal.shadow}
          />
          {/* Accent Trim & Pockets */}
          <line x1="166" y1="185" x2="165" y2={hemY - 4} stroke={pal.accent} strokeWidth="2.4" />
          <line x1="194" y1="185" x2="195" y2={hemY - 4} stroke={pal.accent} strokeWidth="2.4" />
          {outerwear === 'field_vest' && (
            <>
              <rect x="144" y="246" width="16" height="18" rx="2" fill={pal.shadow} />
              <rect x="200" y="246" width="16" height="18" rx="2" fill={pal.shadow} />
            </>
          )}
          {outerwear === 'windbreaker' && (
            <>
              <path d="M 139 224 L 165 224" stroke="#FFFFFF" strokeWidth="3.5" />
              <path d="M 195 224 L 221 224" stroke="#FFFFFF" strokeWidth="3.5" />
            </>
          )}
        </>
      )}
    </g>
  );
}
