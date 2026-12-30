import { resolveHairPalette } from './characterPalettes.js';

/**
 * Back Hair Layer (rendered behind body/torso/head in Front view,
 * and as primary full back silhouette in Back view).
 */
export function HairBackLayer({
  hairStyle = 'spiky',
  hairColor = 'black',
  view = 'front',
}) {
  const hair = resolveHairPalette(hairColor);

  const renderBackSilhouette = () => {
    switch (hairStyle) {
      case 'long':
        return (
          <path
            d="M 132 95 C 122 145, 118 205, 126 248 Q 152 260 180 256 Q 208 260 234 248 C 242 205, 238 145, 228 95 C 222 52, 138 52, 132 95 Z"
            fill={hair.shadow}
          />
        );
      case 'ponytail':
        return (
          <g>
            {/* High Tail */}
            <path
              d="M 180 74 C 216 62, 236 96, 232 148 C 228 178, 214 198, 200 208 C 204 178, 206 138, 194 96 Z"
              fill={hair.hex}
            />
            {view === 'back' && (
              <path
                d="M 135 98 C 132 58, 228 58, 225 98 C 224 134, 208 152, 180 156 C 152 152, 136 134, 135 98 Z"
                fill={hair.hex}
              />
            )}
            <ellipse cx="191" cy="79" rx="7" ry="5" fill="#F59E0B" />
          </g>
        );
      case 'curly':
        return (
          <path
            d="M 129 98 Q 116 112 124 130 Q 116 150 128 166 Q 146 176 180 174 Q 214 176 232 166 Q 244 150 236 130 Q 244 112 231 98 C 222 50, 138 50, 129 98 Z"
            fill={hair.shadow}
          />
        );
      case 'layered':
        return (
          <path
            d="M 131 95 L 122 148 L 136 174 L 128 192 L 154 180 L 180 192 L 206 180 L 232 192 L 224 174 L 238 148 L 229 95 C 220 52, 140 52, 131 95 Z"
            fill={hair.shadow}
          />
        );
      case 'medium':
        return (
          <path
            d="M 132 95 C 127 132, 130 162, 144 174 Q 180 182 216 174 C 230 162, 233 132, 228 95 C 220 52, 140 52, 132 95 Z"
            fill={hair.shadow}
          />
        );
      case 'side_swept':
        return (
          <path
            d="M 134 94 C 128 135, 132 168, 150 178 Q 182 174 220 162 C 231 140, 231 112, 226 94 C 218 52, 142 52, 134 94 Z"
            fill={hair.shadow}
          />
        );
      case 'spiky':
        return (
          <path
            d="M 132 104 L 116 90 L 136 74 L 130 50 L 160 58 L 180 38 L 200 58 L 230 50 L 224 74 L 244 90 L 228 104 C 225 138, 206 154, 180 156 C 154 154, 135 138, 132 104 Z"
            fill={hair.shadow}
          />
        );
      case 'short':
      default:
        return (
          <path
            d="M 135 98 C 134 55, 226 55, 225 98 C 225 132, 208 148, 180 150 C 152 148, 135 132, 135 98 Z"
            fill={hair.shadow}
          />
        );
    }
  };

  return (
    <g
      data-layer="hair_back"
      stroke={hair.shadow}
      strokeWidth="2.1"
      strokeLinejoin="round"
    >
      {renderBackSilhouette()}
      {view === 'back' && (
        <path
          d="M 148 84 Q 180 72 212 84"
          fill="none"
          stroke={hair.highlight}
          strokeWidth="3.2"
          strokeLinecap="round"
          opacity="0.7"
        />
      )}
    </g>
  );
}

/**
 * Front Hair & Anime Bangs Layer (rendered above face/eyes, beneath headwear).
 */
export function HairFrontLayer({
  hairStyle = 'spiky',
  hairColor = 'black',
  view = 'front',
}) {
  if (view === 'back') return null;
  const hair = resolveHairPalette(hairColor);

  const bangsPath = (() => {
    switch (hairStyle) {
      case 'short':
        return 'M 136 106 C 136 60, 224 60, 224 106 L 218 96 L 206 108 L 196 90 L 184 108 L 172 92 L 158 107 L 146 94 Z';
      case 'medium':
        return 'M 133 114 C 133 58, 227 58, 227 114 L 222 140 L 214 104 L 202 115 L 188 94 L 176 116 L 164 95 L 150 112 L 142 138 Z';
      case 'long':
        return 'M 132 118 C 132 56, 228 56, 228 118 L 224 168 L 214 110 L 202 118 L 185 95 L 172 118 L 154 102 L 144 114 L 136 168 Z';
      case 'spiky':
        return 'M 132 108 L 118 92 L 138 78 L 134 52 L 160 64 L 180 42 L 200 64 L 226 52 L 222 78 L 242 92 L 228 108 L 216 95 L 204 115 L 190 92 L 178 117 L 165 92 L 152 114 L 142 95 Z';
      case 'curly':
        return 'M 132 108 Q 124 88 138 72 Q 152 54 180 56 Q 208 54 222 72 Q 236 88 228 108 Q 214 96 202 108 Q 188 92 178 108 Q 164 92 152 108 Q 140 96 132 108 Z';
      case 'layered':
        return 'M 132 116 C 133 56, 227 56, 228 116 L 220 156 L 212 104 L 198 118 L 184 92 L 170 118 L 156 100 L 144 152 Z';
      case 'ponytail':
        return 'M 136 106 C 136 60, 224 60, 224 106 L 214 94 L 200 107 L 182 88 L 164 107 L 148 94 Z';
      case 'side_swept':
        return 'M 134 112 C 134 56, 226 56, 226 112 L 220 144 L 208 104 Q 184 90 152 114 L 140 132 Z';
      default:
        return 'M 136 106 C 136 60, 224 60, 224 106 Z';
    }
  })();

  return (
    <g
      data-layer="hair_front"
      stroke={hair.shadow}
      strokeWidth="2.1"
      strokeLinejoin="round"
    >
      <path d={bangsPath} fill={hair.hex} />
      {/* Anime Specular Hair Ribbon */}
      <path
        d="M 150 82 Q 165 73 177 80 M 190 78 Q 203 73 213 82"
        fill="none"
        stroke={hair.highlight}
        strokeWidth="3.1"
        strokeLinecap="round"
        opacity="0.72"
      />
    </g>
  );
}
