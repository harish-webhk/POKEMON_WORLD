import { resolveEyePalette, resolveSkinPalette } from './characterPalettes.js';

/**
 * Original Pokémon Legends anime full-body base layer (Male & Female)
 * for Front and Back views on a canonical 360x560 canvas.
 */
export function BodyBaseLayer({ gender = 'male', skinTone = 'light', view = 'front' }) {
  const skin = resolveSkinPalette(skinTone);
  const isFemale = gender === 'female';
  const shoulderL = isFemale ? 131 : 124;
  const shoulderR = isFemale ? 229 : 236;
  const waistL = isFemale ? 150 : 144;
  const waistR = isFemale ? 210 : 216;
  const hipL = isFemale ? 137 : 140;
  const hipR = isFemale ? 223 : 220;
  const armW = isFemale ? 10 : 12;

  return (
    <g data-layer="body_base" stroke={skin.line} strokeWidth="2.1" strokeLinejoin="round" strokeLinecap="round">
      {/* Ground pedestal shadow */}
      <ellipse cx="180" cy="522" rx="68" ry="11" fill="rgba(4, 10, 22, 0.55)" stroke="none" />

      {/* Left & Right Arms + Hands */}
      <g>
        <path
          d={`M ${shoulderL} 188 Q ${shoulderL - 18} 225 ${112} 262 L ${106} 302 L ${106 + armW * 1.4} 305 L ${126} 264 Q ${shoulderL + 10} 230 ${shoulderL + 12} 196 Z`}
          fill={skin.hex}
        />
        <path
          d={`M ${shoulderL - 2} 195 Q ${116} 234 ${111} 264 L ${107} 298 L ${112} 298 L ${118} 264`}
          fill={skin.shadow}
          stroke="none"
          opacity="0.55"
        />
        {/* Left Hand */}
        <path
          d="M 105 301 Q 100 315 106 324 Q 114 328 119 321 L 121 304 Z"
          fill={skin.hex}
        />

        <path
          d={`M ${shoulderR} 188 Q ${shoulderR + 18} 225 248 262 L 254 302 L ${254 - armW * 1.4} 305 L 234 264 Q ${shoulderR - 10} 230 ${shoulderR - 12} 196 Z`}
          fill={skin.hex}
        />
        <path
          d={`M ${shoulderR + 2} 195 Q 244 234 249 264 L 253 298 L 248 298 L 242 264`}
          fill={skin.shadow}
          stroke="none"
          opacity="0.55"
        />
        {/* Right Hand */}
        <path
          d="M 255 301 Q 260 315 254 324 Q 246 328 241 321 L 239 304 Z"
          fill={skin.hex}
        />
      </g>

      {/* Legs (visible when wearing shorts / skirts, layered behind pants/shoes) */}
      <g>
        {/* Left Leg */}
        <path
          d={`M ${hipL + 5} 294 L 138 396 L 136 488 L 158 488 L 166 396 L 175 298 Z`}
          fill={skin.hex}
        />
        <path
          d="M 142 396 Q 152 392 162 396 L 156 486 L 149 486 Z"
          fill={skin.shadow}
          stroke="none"
          opacity="0.32"
        />
        {/* Right Leg */}
        <path
          d={`M ${hipR - 5} 294 L 222 396 L 224 488 L 202 488 L 194 396 L 185 298 Z`}
          fill={skin.hex}
        />
        <path
          d="M 218 396 Q 208 392 198 396 L 204 486 L 211 486 Z"
          fill={skin.shadow}
          stroke="none"
          opacity="0.32"
        />
      </g>

      {/* Torso Core */}
      <path
        d={`M ${shoulderL} 185 Q 180 176 ${shoulderR} 185 L ${waistR} 258 L ${hipR} 298 L ${hipL} 298 L ${waistL} 258 Z`}
        fill={skin.hex}
      />

      {/* Neck & Collarbone Shadow */}
      <path
        d={
          isFemale
            ? 'M 170 156 L 170 183 Q 180 190 190 183 L 190 156 Z'
            : 'M 167 156 L 167 183 Q 180 191 193 183 L 193 156 Z'
        }
        fill={skin.hex}
      />
      <path
        d={
          isFemale
            ? 'M 171 158 Q 180 168 189 158 L 189 170 Q 180 176 171 170 Z'
            : 'M 168 158 Q 180 169 192 158 L 192 172 Q 180 177 168 172 Z'
        }
        fill={skin.shadow}
        stroke="none"
        opacity="0.7"
      />
      {view === 'front' && (
        <path
          d="M 163 189 Q 173 193 177 190 M 197 189 Q 187 193 183 190"
          fill="none"
          stroke={skin.shadow}
          strokeWidth="1.6"
        />
      )}

      {/* Ears */}
      <path d="M 139 112 Q 129 114 131 128 Q 134 137 142 134 Z" fill={skin.hex} />
      <path d="M 221 112 Q 231 114 229 128 Q 226 137 218 134 Z" fill={skin.hex} />
      {view === 'front' && (
        <>
          <path d="M 136 118 Q 133 123 137 128" fill="none" stroke={skin.shadow} strokeWidth="1.6" />
          <path d="M 224 118 Q 227 123 223 128" fill="none" stroke={skin.shadow} strokeWidth="1.6" />
        </>
      )}

      {/* Anime Head Silhouette */}
      <path
        d={
          isFemale
            ? 'M 140 105 C 140 66, 220 66, 220 105 C 221 132, 208 152, 180 160 C 152 152, 139 132, 140 105 Z'
            : 'M 139 104 C 139 65, 221 65, 221 104 C 222 133, 207 154, 180 161 C 153 154, 138 133, 139 104 Z'
        }
        fill={skin.hex}
      />

      {/* Subtle Cheek Blush & Jaw Highlight */}
      {view === 'front' && (
        <>
          <ellipse cx="154" cy="133" rx="8.5" ry="4" fill="#F472B6" opacity="0.18" stroke="none" />
          <ellipse cx="206" cy="133" rx="8.5" ry="4" fill="#F472B6" opacity="0.18" stroke="none" />
        </>
      )}
    </g>
  );
}

/**
 * Facial Expression Layer (nose, mouth, brows) — Front view only.
 */
export function FaceExpressionLayer({
  gender = 'male',
  skinTone = 'light',
  expression = 'confident',
  facialDetail = 'none',
  view = 'front',
}) {
  if (view !== 'front') return null;
  const skin = resolveSkinPalette(skinTone);
  const isFemale = gender === 'female';

  const mouthPath = (() => {
    switch (expression) {
      case 'cheerful':
        return 'M 169 143 Q 180 153 191 143 Q 180 148 169 143 Z';
      case 'determined':
        return 'M 171 145 Q 180 142 189 145';
      case 'neutral':
        return 'M 173 145 L 187 145';
      case 'cool':
        return 'M 172 145 Q 182 146 189 142';
      case 'confident':
      default:
        return 'M 171 144 Q 181 150 190 143';
    }
  })();

  const browL = (() => {
    switch (expression) {
      case 'determined':
        return 'M 148 103 L 169 108';
      case 'cheerful':
        return 'M 148 103 Q 158 98 168 103';
      case 'cool':
        return 'M 148 105 Q 158 103 169 105';
      default:
        return 'M 148 105 Q 158 100 169 104';
    }
  })();

  const browR = (() => {
    switch (expression) {
      case 'determined':
        return 'M 212 103 L 191 108';
      case 'cheerful':
        return 'M 212 103 Q 202 98 192 103';
      case 'cool':
        return 'M 212 105 Q 202 103 191 105';
      default:
        return 'M 212 105 Q 202 100 191 104';
    }
  })();

  return (
    <g data-layer="face">
      {/* Subtle Anime Nose */}
      <path
        d="M 180 128 L 178.5 135 L 181.5 136"
        fill="none"
        stroke={skin.line}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Mouth */}
      <path
        d={mouthPath}
        fill={expression === 'cheerful' ? '#E11D48' : 'none'}
        stroke={skin.line}
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {expression === 'cheerful' && (
        <path d="M 172 144 Q 180 147 188 144" fill="#FFFFFF" stroke="none" />
      )}

      {/* Eyebrows */}
      <path
        d={browL}
        fill="none"
        stroke="#1E293B"
        strokeWidth={isFemale ? '2.1' : '2.6'}
        strokeLinecap="round"
      />
      <path
        d={browR}
        fill="none"
        stroke="#1E293B"
        strokeWidth={isFemale ? '2.1' : '2.6'}
        strokeLinecap="round"
      />

      {/* Optional Facial Details */}
      {facialDetail === 'freckles' && (
        <g fill={skin.shadow} opacity="0.85">
          <circle cx="151" cy="132" r="1.1" />
          <circle cx="156" cy="134" r="1.1" />
          <circle cx="153" cy="137" r="1" />
          <circle cx="209" cy="132" r="1.1" />
          <circle cx="204" cy="134" r="1.1" />
          <circle cx="207" cy="137" r="1" />
        </g>
      )}

      {facialDetail === 'cheek_bandaid' && (
        <g transform="translate(196, 130) rotate(-14)">
          <rect x="0" y="0" width="16" height="7" rx="3" fill="#FDE68A" stroke="#92400E" strokeWidth="1.2" />
          <line x1="5" y1="1.5" x2="5" y2="5.5" stroke="#D97706" strokeWidth="1" />
          <line x1="11" y1="1.5" x2="11" y2="5.5" stroke="#D97706" strokeWidth="1" />
        </g>
      )}

      {facialDetail === 'crimson_mark' && (
        <path
          d="M 150 130 L 158 134 L 152 137"
          fill="none"
          stroke="#EF4444"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </g>
  );
}

/**
 * Anime Eyes Layer — 5 eye styles x 7 eye colours — Front view only.
 */
export function EyesLayer({
  gender = 'male',
  eyeStyle = 'sharp',
  eyeColor = 'blue',
  view = 'front',
}) {
  if (view !== 'front') return null;
  const palette = resolveEyePalette(eyeColor);
  const isFemale = gender === 'female';

  const rx = eyeStyle === 'round' || eyeStyle === 'sparkle' ? 8.2 : 7.5;
  const ry = eyeStyle === 'calm' || eyeStyle === 'intense' ? 6.8 : eyeStyle === 'round' || eyeStyle === 'sparkle' ? 9.2 : 8.2;
  const lidTilt = eyeStyle === 'intense' ? -2 : eyeStyle === 'calm' ? 1.2 : 0;

  return (
    <g data-layer="eyes">
      {[159, 201].map((cx, idx) => {
        const isLeft = idx === 0;
        const lashTilt = isLeft ? lidTilt : -lidTilt;
        return (
          <g key={cx}>
            {/* Sclera */}
            <ellipse
              cx={cx}
              cy="118"
              rx={rx + 2.4}
              ry={ry + 0.5}
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="0.9"
            />
            {/* Colored Iris */}
            <ellipse cx={cx} cy="118.5" rx={rx - 1} ry={ry - 0.8} fill={palette.hex} />
            {/* Lower Iris Specular Ring */}
            <ellipse
              cx={cx}
              cy={118.5 + ry * 0.35}
              rx={rx * 0.55}
              ry={ry * 0.28}
              fill={palette.glow}
              opacity="0.7"
            />
            {/* Pupil */}
            <ellipse cx={cx} cy="118.5" rx={rx * 0.42} ry={ry * 0.46} fill="#090D16" />
            {/* Dual Anime Eye Highlights */}
            <circle cx={cx - 2.6} cy={115.2} r={eyeStyle === 'sparkle' ? 2.8 : 2.2} fill="#FFFFFF" />
            <circle cx={cx + 2.6} cy={121.6} r={eyeStyle === 'sparkle' ? 1.6 : 1.1} fill="#FFFFFF" opacity="0.9" />
            {eyeStyle === 'sparkle' && (
              <circle cx={cx + 0.5} cy={114.2} r="1" fill="#FDE047" />
            )}

            {/* Upper Lash Line */}
            <path
              d={`M ${cx - rx - 3} ${113 + lashTilt} Q ${cx} ${107 - (eyeStyle === 'round' ? 2 : 0)} ${cx + rx + 3} ${113 - lashTilt}`}
              fill="none"
              stroke="#0F172A"
              strokeWidth={isFemale ? '3.3' : '2.8'}
              strokeLinecap="round"
            />
            {isFemale && (
              <path
                d={
                  isLeft
                    ? `M ${cx - rx - 2.5} ${112.5 + lashTilt} L ${cx - rx - 5.5} ${109.5 + lashTilt}`
                    : `M ${cx + rx + 2.5} ${112.5 - lashTilt} L ${cx + rx + 5.5} ${109.5 - lashTilt}`
                }
                stroke="#0F172A"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
            )}
            {/* Subtle Lower Lid */}
            <path
              d={`M ${cx - rx * 0.7} 126.5 Q ${cx} 128 ${cx + rx * 0.7} 126.5`}
              fill="none"
              stroke="#475569"
              strokeWidth="1.1"
              opacity="0.65"
            />
          </g>
        );
      })}
    </g>
  );
}
