import React, { useEffect, useRef } from 'react';
import { Check, Heart, Star } from 'lucide-react';
import { DONATE_MAX_INR, DONATE_MIN_INR } from '../../config/donations.js';
import '../../styles/upgrade.css';

/** Set to false to keep only the two Pokémon that hang on the box. */
export const SHOW_EXTRA_POKEMON = true;

const ART = '/assets/upgrade';

export const DONATE_AMOUNTS = [20, 30, 40, 50, 100, 150];
export const POPULAR_AMOUNT = 50;

const FEATURES = [
  'All 12+ Game Modes',
  'PokéDraft & PokéAuction',
  'Trainer Profile & Levels',
  'Community Hub & Global Chat',
  'Online Matches with Friends',
  'Arena 3D & Gauntlet',
];

// Hearts beside the panel, in design pixels from its top-left corner
const FLOATERS = [
  { x: 1, y: -45, size: 27, color: '#f2666f', delay: '0s' },
  { x: 32, y: -54, size: 14, color: '#a673dd', delay: '-1.1s' },
  { x: -161, y: 105, size: 22, color: '#f2666f', delay: '-2s' },
];

/** Feeds the pointer position (-1 to 1) to the scene's CSS as --px / --py. */
export function useSceneParallax<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
      return undefined;
    }
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        ref.current?.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        ref.current?.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}

/** Night stadium picture with light shafts and drifting dust. */
export function SceneBackdrop() {
  return (
    <div className="upg-bg" aria-hidden="true">
      <div
        className="upg-bg-img"
        style={{
          backgroundImage: `url('${ART}/night-stadium-bg${SHOW_EXTRA_POKEMON ? '-extras' : ''}.webp')`,
        }}
      />
      <div className="upg-rays" />
      <div className="upg-rays upg-rays-2" />
      <div className="upg-beams" />
      {Array.from({ length: 16 }, (_, i) => (
        <i
          key={i}
          className="upg-mote"
          style={{
            left: `${(i * 37 + 9) % 100}%`,
            top: `${(i * 53 + 20) % 90}%`,
            width: 2 + (i % 3),
            height: 2 + (i % 3),
            animationDelay: `${-i * 1.3}s`,
            animationDuration: `${9 + (i % 5) * 2}s`,
          }}
        />
      ))}
    </div>
  );
}

/** The glass box and the Pokémon hanging on it. Goes first inside .upg-panel. */
export function PanelArt() {
  return (
    <div className="upg-3d" aria-hidden="true">
      <div className="upg-glass" />
      <img className="upg-hang upg-hang-left" src={`${ART}/hang-left.webp`} alt="" />
      <img className="upg-hang upg-hang-right" src={`${ART}/hang-right.webp`} alt="" />
      {SHOW_EXTRA_POKEMON && (
        <img className="upg-hang upg-hang-eevee" src={`${ART}/extra-eevee.webp`} alt="" />
      )}
      {FLOATERS.map((f) => (
        <Heart
          key={`${f.x}:${f.y}`}
          className="upg-float"
          style={{
            left: `calc(var(--u) * var(--hang) * ${f.x})`,
            top: `calc(var(--u) * var(--hang) * ${f.y})`,
            width: `calc(var(--u) * var(--hang) * ${f.size})`,
            height: `calc(var(--u) * var(--hang) * ${f.size})`,
            color: f.color,
            animationDelay: f.delay,
          }}
        />
      ))}
    </div>
  );
}

export function SceneHeading({ id }: { id?: string }) {
  return (
    <section className="upg-head">
      <h1 id={id}>CHOOSE YOUR TRAINER EDITION</h1>
      <span className="upg-licence">
        <Star />
        TRAINER LICENSING
      </span>
      <p>Select your contribution to help keep the game alive, or enjoy everything completely free!</p>
    </section>
  );
}

export function FreePitch() {
  return (
    <>
      <span className="upg-pill">
        <Heart />
        SUPPORT &amp; DONATE • PAY WHAT YOU WANT
      </span>
      <h2>
        EVERYTHING IS <span>100% FREE</span>
      </h2>
      <p className="upg-lead">
        PokéDraft, PokéAuction, Trainer Profile, Community Hub &amp; Online Matches with Friends are
        all unlocked for everyone. Donate if you love the game!
      </p>
      <ul className="upg-feats">
        {FEATURES.map((f) => (
          <li key={f}>
            <Check />
            {f}
          </li>
        ))}
      </ul>
    </>
  );
}

export function AmountButtons({ amount, onPick }: { amount: number; onPick: (a: number) => void }) {
  return (
    <>
      <div className="upg-label" id="upg-amount-label">
        SELECT DONATION AMOUNT
      </div>
      <div className="upg-amounts" role="group" aria-labelledby="upg-amount-label">
        {DONATE_AMOUNTS.map((a) => (
          <button
            key={a}
            type="button"
            data-testid={`upgrade-amount-${a}`}
            aria-pressed={amount === a}
            onClick={() => onPick(a)}
          >
            <span>
              {a === POPULAR_AMOUNT && <Star />}₹{a}
            </span>
            {a === POPULAR_AMOUNT && <small>POPULAR</small>}
          </button>
        ))}
      </div>
    </>
  );
}

export function CustomAmount({
  value,
  valid,
  onChange,
}: {
  value: string;
  valid: boolean;
  onChange: (digits: string) => void;
}) {
  return (
    <>
      <label htmlFor="upg-custom">Custom Amount (min ₹{DONATE_MIN_INR})</label>
      <div className="upg-input">
        <span aria-hidden="true">₹</span>
        <input
          id="upg-custom"
          data-testid="donate-custom-amount"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          placeholder={`Enter Amount (min ₹${DONATE_MIN_INR})`}
          aria-invalid={!valid}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        />
      </div>
      {!valid && (
        <p className="upg-hint" role="alert">
          Enter an amount from ₹{DONATE_MIN_INR} to ₹{DONATE_MAX_INR.toLocaleString('en-IN')}.
        </p>
      )}
    </>
  );
}

export function UpiAppTiles() {
  return (
    <span className="upg-apps" aria-hidden="true">
      <i style={{ color: '#1a73e8' }}>GPay</i>
      <i style={{ color: '#5f259f' }}>PhPe</i>
      <i style={{ color: '#0086c3' }}>Paytm</i>
      <i style={{ color: '#c9570c' }}>BHIM</i>
    </span>
  );
}
