/**
 * Centralized Pokémon Legends Sound Registry.
 * Priorities:
 *  - 1: Critical cinematic reveals, victories, level-ups, legendary/shiny pulls (ducks BGM)
 *  - 2: Active gameplay SFX (battles, captures, trades, pack flips, rewards)
 *  - 3: Subtle UI & navigation feedback (cooldown-throttled, preemptable)
 */

const tone = (freq, dur, { endFreq = null, delay = 0, type = 'triangle', gain = 0.25 } = {}) => ({
  kind: 'tone',
  freq,
  endFreq,
  dur,
  delay,
  type,
  gain,
});

const noise = (dur, { delay = 0, filterType = 'bandpass', freq = 1200, q = 1.4, gain = 0.2 } = {}) => ({
  kind: 'noise',
  dur,
  delay,
  filterType,
  freq,
  q,
  gain,
});

export const SOUND_REGISTRY = {
  // === A. NAVIGATION & UI (Priority 3) ===
  'ui.click': {
    priority: 3,
    cooldownMs: 45,
    layers: [tone(540, 0.038, { endFreq: 420, type: 'triangle', gain: 0.22 })],
  },
  'ui.confirm': {
    priority: 3,
    cooldownMs: 60,
    layers: [
      tone(523.25, 0.06, { type: 'triangle', gain: 0.24 }),
      tone(783.99, 0.1, { delay: 0.05, type: 'sine', gain: 0.28 }),
    ],
  },
  'ui.navigate': {
    priority: 3,
    cooldownMs: 90,
    layers: [
      tone(420, 0.07, { endFreq: 620, type: 'sine', gain: 0.18 }),
      tone(660, 0.06, { delay: 0.04, type: 'triangle', gain: 0.14 }),
    ],
  },
  'ui.sidebar.select': {
    priority: 3,
    cooldownMs: 80,
    layers: [
      tone(480, 0.05, { endFreq: 720, type: 'sine', gain: 0.18 }),
      tone(960, 0.055, { delay: 0.035, type: 'triangle', gain: 0.12 }),
    ],
  },
  'ui.modal.open': {
    priority: 3,
    cooldownMs: 100,
    layers: [
      tone(340, 0.08, { endFreq: 560, type: 'sine', gain: 0.18 }),
      tone(680, 0.09, { delay: 0.04, type: 'triangle', gain: 0.15 }),
    ],
  },
  'ui.modal.close': {
    priority: 3,
    cooldownMs: 100,
    layers: [tone(520, 0.08, { endFreq: 310, type: 'sine', gain: 0.16 })],
  },
  'ui.tab.switch': {
    priority: 3,
    cooldownMs: 70,
    layers: [tone(610, 0.045, { endFreq: 740, type: 'triangle', gain: 0.16 })],
  },
  'ui.toggle': {
    priority: 3,
    cooldownMs: 60,
    layers: [tone(580, 0.035, { endFreq: 820, type: 'sine', gain: 0.17 })],
  },
  'ui.dropdown': {
    priority: 3,
    cooldownMs: 60,
    layers: [tone(460, 0.04, { endFreq: 540, type: 'sine', gain: 0.14 })],
  },
  'ui.search.results': {
    priority: 3,
    cooldownMs: 180,
    layers: [tone(720, 0.045, { endFreq: 860, type: 'sine', gain: 0.12 })],
  },
  'ui.success': {
    priority: 2,
    cooldownMs: 120,
    layers: [
      tone(523.25, 0.075, { type: 'triangle', gain: 0.24 }),
      tone(659.25, 0.08, { delay: 0.06, type: 'triangle', gain: 0.25 }),
      tone(1046.5, 0.15, { delay: 0.12, type: 'sine', gain: 0.28 }),
    ],
  },
  'ui.error': {
    priority: 2,
    cooldownMs: 150,
    layers: [
      tone(220, 0.09, { endFreq: 175, type: 'sawtooth', gain: 0.18 }),
      tone(165, 0.14, { delay: 0.09, endFreq: 125, type: 'sawtooth', gain: 0.18 }),
    ],
  },
  'ui.warning': {
    priority: 2,
    cooldownMs: 150,
    layers: [
      tone(466.16, 0.07, { type: 'triangle', gain: 0.2 }),
      tone(392, 0.1, { delay: 0.075, type: 'triangle', gain: 0.2 }),
    ],
  },
  'ui.notification': {
    priority: 2,
    cooldownMs: 220,
    layers: [
      tone(659.25, 0.07, { type: 'sine', gain: 0.22 }),
      tone(987.77, 0.13, { delay: 0.065, type: 'triangle', gain: 0.24 }),
    ],
  },

  // === B. POKÉMON INTERACTIONS ===
  'pokemon.select': {
    priority: 3,
    cooldownMs: 70,
    layers: [
      tone(587.33, 0.05, { type: 'triangle', gain: 0.22 }),
      tone(880, 0.07, { delay: 0.04, type: 'sine', gain: 0.24 }),
    ],
  },
  'pokemon.inspect': {
    priority: 3,
    cooldownMs: 120,
    layers: [
      tone(440, 0.065, { endFreq: 554.37, type: 'sine', gain: 0.18 }),
      tone(659.25, 0.11, { delay: 0.055, type: 'triangle', gain: 0.2 }),
    ],
  },
  'pokemon.form.switch': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      tone(392, 0.1, { endFreq: 784, type: 'triangle', gain: 0.22 }),
      tone(1046.5, 0.13, { delay: 0.08, type: 'sine', gain: 0.24 }),
    ],
  },
  'pokemon.squad.add': {
    priority: 2,
    cooldownMs: 100,
    layers: [
      tone(523.25, 0.065, { type: 'triangle', gain: 0.24 }),
      tone(659.25, 0.07, { delay: 0.055, type: 'triangle', gain: 0.26 }),
      tone(783.99, 0.13, { delay: 0.11, type: 'sine', gain: 0.3 }),
    ],
  },
  'pokemon.squad.remove': {
    priority: 3,
    cooldownMs: 100,
    layers: [
      tone(520, 0.06, { endFreq: 350, type: 'triangle', gain: 0.2 }),
      tone(330, 0.09, { delay: 0.05, endFreq: 250, type: 'sine', gain: 0.18 }),
    ],
  },
  'pokemon.favorite': {
    priority: 3,
    cooldownMs: 100,
    layers: [
      tone(880, 0.055, { type: 'sine', gain: 0.2 }),
      tone(1318.5, 0.11, { delay: 0.05, type: 'sine', gain: 0.24 }),
    ],
  },
  'pokemon.unlock': {
    priority: 2,
    cooldownMs: 250,
    layers: [
      tone(523.25, 0.08, { type: 'triangle', gain: 0.26 }),
      tone(659.25, 0.08, { delay: 0.07, type: 'triangle', gain: 0.26 }),
      tone(783.99, 0.09, { delay: 0.14, type: 'triangle', gain: 0.28 }),
      tone(1046.5, 0.22, { delay: 0.21, type: 'sine', gain: 0.32 }),
    ],
  },
  'pokemon.shiny.reveal': {
    priority: 1,
    cooldownMs: 350,
    duckMusic: true,
    layers: [
      tone(1174.66, 0.07, { type: 'sine', gain: 0.26 }),
      tone(1567.98, 0.08, { delay: 0.06, type: 'sine', gain: 0.28 }),
      tone(2093, 0.09, { delay: 0.12, type: 'sine', gain: 0.3 }),
      tone(2637, 0.26, { delay: 0.18, type: 'triangle', gain: 0.32 }),
      noise(0.16, { delay: 0.1, filterType: 'highpass', freq: 3800, gain: 0.1 }),
    ],
  },
  'pokemon.legendary.reveal': {
    priority: 1,
    cooldownMs: 450,
    duckMusic: true,
    layers: [
      tone(130.81, 0.38, { endFreq: 196, type: 'sawtooth', gain: 0.22 }),
      tone(392, 0.12, { delay: 0.08, type: 'triangle', gain: 0.26 }),
      tone(587.33, 0.14, { delay: 0.17, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.16, { delay: 0.27, type: 'sine', gain: 0.32 }),
      tone(1174.66, 0.36, { delay: 0.38, type: 'sine', gain: 0.36 }),
    ],
  },

  // === C. POKÉPACKS ===
  'pack.select': {
    priority: 3,
    cooldownMs: 80,
    layers: [tone(520, 0.06, { endFreq: 680, type: 'triangle', gain: 0.22 })],
  },
  'pack.open': {
    priority: 2,
    cooldownMs: 240,
    layers: [
      noise(0.18, { filterType: 'bandpass', freq: 1800, q: 1.2, gain: 0.24 }),
      tone(240, 0.24, { delay: 0.04, endFreq: 760, type: 'triangle', gain: 0.26 }),
      tone(880, 0.16, { delay: 0.2, type: 'sine', gain: 0.28 }),
    ],
  },
  'pack.card.flip': {
    priority: 2,
    cooldownMs: 65,
    layers: [
      noise(0.05, { filterType: 'highpass', freq: 2400, gain: 0.14 }),
      tone(660, 0.075, { endFreq: 920, type: 'triangle', gain: 0.22 }),
    ],
  },
  'pack.rare.reveal': {
    priority: 2,
    cooldownMs: 180,
    layers: [
      tone(659.25, 0.08, { type: 'triangle', gain: 0.26 }),
      tone(880, 0.09, { delay: 0.07, type: 'triangle', gain: 0.28 }),
      tone(1318.5, 0.2, { delay: 0.14, type: 'sine', gain: 0.32 }),
    ],
  },
  'pack.legendary.reveal': {
    priority: 1,
    cooldownMs: 380,
    duckMusic: true,
    layers: [
      tone(146.83, 0.35, { endFreq: 220, type: 'sawtooth', gain: 0.22 }),
      tone(587.33, 0.1, { delay: 0.07, type: 'triangle', gain: 0.28 }),
      tone(880, 0.12, { delay: 0.15, type: 'triangle', gain: 0.3 }),
      tone(1174.66, 0.14, { delay: 0.24, type: 'sine', gain: 0.34 }),
      tone(1760, 0.35, { delay: 0.34, type: 'sine', gain: 0.36 }),
    ],
  },
  'pack.shiny.reveal': {
    priority: 1,
    cooldownMs: 380,
    duckMusic: true,
    layers: [
      tone(1046.5, 0.07, { type: 'sine', gain: 0.28 }),
      tone(1318.5, 0.07, { delay: 0.055, type: 'sine', gain: 0.28 }),
      tone(1567.98, 0.08, { delay: 0.11, type: 'sine', gain: 0.3 }),
      tone(2093, 0.28, { delay: 0.17, type: 'triangle', gain: 0.34 }),
      noise(0.18, { delay: 0.08, filterType: 'highpass', freq: 4200, gain: 0.11 }),
    ],
  },
  'pack.summary': {
    priority: 2,
    cooldownMs: 250,
    layers: [
      tone(523.25, 0.08, { type: 'triangle', gain: 0.24 }),
      tone(783.99, 0.1, { delay: 0.08, type: 'triangle', gain: 0.26 }),
      tone(1046.5, 0.2, { delay: 0.16, type: 'sine', gain: 0.3 }),
    ],
  },

  // === D. POKÉMON CATCH ===
  'catch.ball.throw': {
    priority: 2,
    cooldownMs: 120,
    layers: [
      noise(0.12, { filterType: 'bandpass', freq: 1100, q: 1.5, gain: 0.16 }),
      tone(320, 0.16, { endFreq: 740, type: 'sine', gain: 0.22 }),
    ],
  },
  'catch.ball.impact': {
    priority: 2,
    cooldownMs: 100,
    layers: [
      tone(240, 0.09, { endFreq: 110, type: 'triangle', gain: 0.3 }),
      noise(0.06, { filterType: 'lowpass', freq: 900, gain: 0.22 }),
    ],
  },
  'catch.ball.shake': {
    priority: 2,
    cooldownMs: 180,
    layers: [
      tone(310, 0.065, { endFreq: 390, type: 'sine', gain: 0.2 }),
      tone(290, 0.065, { delay: 0.075, endFreq: 240, type: 'sine', gain: 0.16 }),
    ],
  },
  'catch.success': {
    priority: 1,
    cooldownMs: 350,
    duckMusic: true,
    layers: [
      tone(523.25, 0.08, { type: 'triangle', gain: 0.28 }),
      tone(659.25, 0.08, { delay: 0.08, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.09, { delay: 0.16, type: 'triangle', gain: 0.3 }),
      tone(1046.5, 0.28, { delay: 0.24, type: 'sine', gain: 0.36 }),
    ],
  },
  'catch.critical': {
    priority: 1,
    cooldownMs: 350,
    duckMusic: true,
    layers: [
      tone(880, 0.07, { endFreq: 1320, type: 'sine', gain: 0.28 }),
      tone(1320, 0.09, { delay: 0.07, endFreq: 1760, type: 'triangle', gain: 0.32 }),
      tone(2093, 0.28, { delay: 0.16, type: 'sine', gain: 0.34 }),
    ],
  },
  'catch.escape': {
    priority: 2,
    cooldownMs: 200,
    layers: [
      noise(0.1, { filterType: 'bandpass', freq: 1400, gain: 0.2 }),
      tone(420, 0.14, { endFreq: 160, type: 'sawtooth', gain: 0.22 }),
    ],
  },

  // === E. BATTLES, ARENAS & ELEMENTAL MOVE TYPES ===
  'battle.start': {
    priority: 1,
    cooldownMs: 350,
    duckMusic: true,
    layers: [
      tone(146.83, 0.16, { endFreq: 110, type: 'sawtooth', gain: 0.24 }),
      tone(293.66, 0.09, { delay: 0.06, type: 'triangle', gain: 0.28 }),
      tone(440, 0.1, { delay: 0.14, type: 'triangle', gain: 0.3 }),
      tone(587.33, 0.22, { delay: 0.22, type: 'sine', gain: 0.34 }),
    ],
  },
  'battle.pokemon.enter': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      tone(340, 0.12, { endFreq: 680, type: 'triangle', gain: 0.24 }),
      tone(780, 0.1, { delay: 0.08, type: 'sine', gain: 0.22 }),
    ],
  },
  'battle.move.select': {
    priority: 3,
    cooldownMs: 60,
    layers: [tone(640, 0.05, { endFreq: 820, type: 'triangle', gain: 0.2 })],
  },
  'battle.impact': {
    priority: 2,
    cooldownMs: 80,
    layers: [
      tone(145, 0.16, { endFreq: 52, type: 'sawtooth', gain: 0.32 }),
      noise(0.11, { filterType: 'lowpass', freq: 700, gain: 0.26 }),
    ],
  },
  'battle.super_effective': {
    priority: 2,
    cooldownMs: 120,
    layers: [
      tone(180, 0.16, { endFreq: 64, type: 'sawtooth', gain: 0.32 }),
      tone(740, 0.08, { delay: 0.04, endFreq: 1180, type: 'square', gain: 0.22 }),
      noise(0.14, { delay: 0.02, filterType: 'bandpass', freq: 1200, gain: 0.24 }),
    ],
  },
  'battle.resisted': {
    priority: 2,
    cooldownMs: 120,
    layers: [tone(210, 0.12, { endFreq: 140, type: 'triangle', gain: 0.18 })],
  },
  'battle.critical': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      tone(220, 0.14, { endFreq: 75, type: 'sawtooth', gain: 0.34 }),
      tone(1046.5, 0.12, { delay: 0.03, endFreq: 1567.98, type: 'triangle', gain: 0.28 }),
    ],
  },
  'battle.protect': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      tone(520, 0.12, { endFreq: 880, type: 'sine', gain: 0.24 }),
      tone(1040, 0.16, { delay: 0.06, type: 'sine', gain: 0.2 }),
    ],
  },
  'battle.faint': {
    priority: 2,
    cooldownMs: 220,
    layers: [
      tone(420, 0.16, { endFreq: 210, type: 'triangle', gain: 0.26 }),
      tone(200, 0.26, { delay: 0.14, endFreq: 82, type: 'sawtooth', gain: 0.24 }),
    ],
  },
  'battle.victory': {
    priority: 1,
    cooldownMs: 400,
    duckMusic: true,
    layers: [
      tone(523.25, 0.09, { type: 'triangle', gain: 0.28 }),
      tone(659.25, 0.09, { delay: 0.08, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.09, { delay: 0.16, type: 'triangle', gain: 0.3 }),
      tone(1046.5, 0.14, { delay: 0.24, type: 'sine', gain: 0.34 }),
      tone(1318.51, 0.32, { delay: 0.36, type: 'sine', gain: 0.36 }),
    ],
  },
  'battle.defeat': {
    priority: 1,
    cooldownMs: 400,
    duckMusic: true,
    layers: [
      tone(392, 0.16, { endFreq: 349.23, type: 'triangle', gain: 0.24 }),
      tone(329.63, 0.18, { delay: 0.16, endFreq: 261.63, type: 'triangle', gain: 0.24 }),
      tone(220, 0.32, { delay: 0.34, endFreq: 164.81, type: 'sine', gain: 0.24 }),
    ],
  },

  // Elemental Type-Specific Attack SFX
  'battle.type.fire': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      noise(0.24, { filterType: 'bandpass', freq: 820, q: 0.9, gain: 0.28 }),
      tone(260, 0.22, { endFreq: 120, type: 'sawtooth', gain: 0.22 }),
    ],
  },
  'battle.type.water': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      noise(0.22, { filterType: 'bandpass', freq: 1550, q: 1.4, gain: 0.24 }),
      tone(480, 0.18, { endFreq: 260, type: 'sine', gain: 0.22 }),
    ],
  },
  'battle.type.electric': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      tone(1280, 0.06, { endFreq: 420, type: 'square', gain: 0.2 }),
      tone(1680, 0.09, { delay: 0.045, endFreq: 680, type: 'sawtooth', gain: 0.22 }),
      noise(0.14, { filterType: 'highpass', freq: 2800, gain: 0.2 }),
    ],
  },
  'battle.type.ice': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      tone(1568, 0.12, { endFreq: 2093, type: 'sine', gain: 0.22 }),
      tone(1975, 0.14, { delay: 0.05, endFreq: 1318, type: 'triangle', gain: 0.2 }),
      noise(0.1, { filterType: 'highpass', freq: 4000, gain: 0.12 }),
    ],
  },
  'battle.type.psychic': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      tone(520, 0.22, { endFreq: 1040, type: 'sine', gain: 0.24 }),
      tone(780, 0.22, { delay: 0.05, endFreq: 420, type: 'sine', gain: 0.2 }),
    ],
  },
  'battle.type.ground': {
    priority: 2,
    cooldownMs: 100,
    layers: [
      tone(98, 0.28, { endFreq: 42, type: 'sawtooth', gain: 0.34 }),
      noise(0.24, { filterType: 'lowpass', freq: 420, gain: 0.3 }),
    ],
  },
  'battle.type.dragon': {
    priority: 2,
    cooldownMs: 100,
    layers: [
      tone(196, 0.26, { endFreq: 88, type: 'sawtooth', gain: 0.28 }),
      tone(392, 0.2, { delay: 0.05, endFreq: 587, type: 'triangle', gain: 0.24 }),
      noise(0.18, { filterType: 'bandpass', freq: 950, gain: 0.2 }),
    ],
  },
  'battle.type.grass': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      noise(0.14, { filterType: 'bandpass', freq: 2200, gain: 0.18 }),
      tone(587.33, 0.14, { endFreq: 880, type: 'triangle', gain: 0.22 }),
    ],
  },
  'battle.type.ghost': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      tone(440, 0.22, { endFreq: 280, type: 'sine', gain: 0.22 }),
      tone(311, 0.24, { delay: 0.06, endFreq: 520, type: 'triangle', gain: 0.18 }),
    ],
  },
  'battle.type.fighting': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      tone(175, 0.12, { endFreq: 68, type: 'square', gain: 0.28 }),
      noise(0.09, { filterType: 'lowpass', freq: 900, gain: 0.26 }),
    ],
  },

  // === F. DRAFT & AUCTION ===
  'draft.turn': {
    priority: 2,
    cooldownMs: 220,
    layers: [
      tone(493.88, 0.08, { type: 'sine', gain: 0.22 }),
      tone(659.25, 0.12, { delay: 0.07, type: 'triangle', gain: 0.25 }),
    ],
  },
  'draft.complete': {
    priority: 1,
    cooldownMs: 350,
    duckMusic: true,
    layers: [
      tone(523.25, 0.08, { type: 'triangle', gain: 0.26 }),
      tone(659.25, 0.08, { delay: 0.075, type: 'triangle', gain: 0.26 }),
      tone(783.99, 0.09, { delay: 0.15, type: 'triangle', gain: 0.28 }),
      tone(1046.5, 0.24, { delay: 0.23, type: 'sine', gain: 0.34 }),
    ],
  },
  'auction.bid': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      tone(330, 0.055, { type: 'triangle', gain: 0.24 }),
      tone(660, 0.095, { delay: 0.045, type: 'sine', gain: 0.28 }),
    ],
  },
  'auction.outbid': {
    priority: 2,
    cooldownMs: 150,
    layers: [
      tone(587.33, 0.07, { type: 'triangle', gain: 0.24 }),
      tone(440, 0.12, { delay: 0.07, type: 'sawtooth', gain: 0.2 }),
    ],
  },
  'auction.countdown': {
    priority: 2,
    cooldownMs: 260,
    layers: [tone(740, 0.045, { type: 'square', gain: 0.13 })],
  },
  'auction.win': {
    priority: 1,
    cooldownMs: 300,
    duckMusic: true,
    layers: [
      tone(783.99, 0.07, { type: 'triangle', gain: 0.26 }),
      tone(987.77, 0.08, { delay: 0.065, type: 'triangle', gain: 0.28 }),
      tone(1174.66, 0.09, { delay: 0.13, type: 'sine', gain: 0.3 }),
      tone(1567.98, 0.22, { delay: 0.2, type: 'sine', gain: 0.34 }),
    ],
  },

  // === G. POKÉEXCHANGE ===
  'trade.listing.created': {
    priority: 2,
    cooldownMs: 180,
    layers: [
      tone(523.25, 0.07, { type: 'sine', gain: 0.22 }),
      tone(783.99, 0.12, { delay: 0.06, type: 'triangle', gain: 0.26 }),
    ],
  },
  'trade.completed': {
    priority: 1,
    cooldownMs: 400,
    duckMusic: true,
    layers: [
      tone(523.25, 0.08, { type: 'triangle', gain: 0.26 }),
      tone(659.25, 0.08, { delay: 0.07, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.09, { delay: 0.14, type: 'sine', gain: 0.3 }),
      tone(1046.5, 0.12, { delay: 0.22, type: 'sine', gain: 0.32 }),
      tone(1567.98, 0.26, { delay: 0.32, type: 'sine', gain: 0.35 }),
    ],
  },
  'trade.evolution': {
    priority: 1,
    cooldownMs: 450,
    duckMusic: true,
    layers: [
      tone(392, 0.09, { type: 'triangle', gain: 0.24 }),
      tone(523.25, 0.09, { delay: 0.08, type: 'triangle', gain: 0.26 }),
      tone(659.25, 0.1, { delay: 0.16, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.11, { delay: 0.25, type: 'sine', gain: 0.3 }),
      tone(1046.5, 0.14, { delay: 0.35, type: 'sine', gain: 0.34 }),
      tone(1567.98, 0.32, { delay: 0.46, type: 'sine', gain: 0.36 }),
    ],
  },

  // === H. POKÉGRID ===
  'grid.correct': {
    priority: 2,
    cooldownMs: 100,
    layers: [
      tone(587.33, 0.07, { type: 'triangle', gain: 0.24 }),
      tone(880, 0.13, { delay: 0.06, type: 'sine', gain: 0.28 }),
    ],
  },
  'grid.incorrect': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      tone(240, 0.1, { endFreq: 170, type: 'sawtooth', gain: 0.18 }),
      tone(175, 0.12, { delay: 0.09, endFreq: 130, type: 'sawtooth', gain: 0.18 }),
    ],
  },
  'grid.rare': {
    priority: 1,
    cooldownMs: 250,
    duckMusic: true,
    layers: [
      tone(783.99, 0.08, { type: 'sine', gain: 0.26 }),
      tone(1174.66, 0.09, { delay: 0.07, type: 'triangle', gain: 0.28 }),
      tone(1567.98, 0.22, { delay: 0.14, type: 'sine', gain: 0.32 }),
    ],
  },
  'grid.immaculate': {
    priority: 1,
    cooldownMs: 400,
    duckMusic: true,
    layers: [
      tone(523.25, 0.08, { type: 'triangle', gain: 0.28 }),
      tone(659.25, 0.08, { delay: 0.07, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.09, { delay: 0.14, type: 'triangle', gain: 0.3 }),
      tone(1046.5, 0.14, { delay: 0.22, type: 'sine', gain: 0.34 }),
      tone(1567.98, 0.3, { delay: 0.34, type: 'sine', gain: 0.36 }),
    ],
  },
  // === I. PROGRESSION & REWARDS ===
  'reward.xp': {
    priority: 2,
    cooldownMs: 180,
    layers: [
      tone(659.25, 0.06, { type: 'sine', gain: 0.2 }),
      tone(987.77, 0.11, { delay: 0.055, type: 'triangle', gain: 0.24 }),
    ],
  },
  'reward.coins': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      tone(1046.5, 0.06, { type: 'sine', gain: 0.22 }),
      tone(1567.98, 0.14, { delay: 0.055, type: 'sine', gain: 0.26 }),
    ],
  },
  'reward.level_up': {
    priority: 1,
    cooldownMs: 500,
    duckMusic: true,
    layers: [
      tone(523.25, 0.09, { type: 'triangle', gain: 0.28 }),
      tone(659.25, 0.09, { delay: 0.08, type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.09, { delay: 0.16, type: 'triangle', gain: 0.3 }),
      tone(1046.5, 0.12, { delay: 0.24, type: 'sine', gain: 0.34 }),
      tone(1318.5, 0.14, { delay: 0.34, type: 'sine', gain: 0.35 }),
      tone(1567.98, 0.34, { delay: 0.45, type: 'sine', gain: 0.38 }),
    ],
  },
  'achievement.unlocked': {
    priority: 1,
    cooldownMs: 450,
    duckMusic: true,
    layers: [
      tone(659.25, 0.08, { type: 'triangle', gain: 0.28 }),
      tone(783.99, 0.08, { delay: 0.07, type: 'triangle', gain: 0.28 }),
      tone(1046.5, 0.1, { delay: 0.14, type: 'sine', gain: 0.32 }),
      tone(1567.98, 0.28, { delay: 0.23, type: 'sine', gain: 0.35 }),
    ],
  },

  // === J. COMMUNITY & MULTIPLAYER ===
  'social.friend_request': {
    priority: 2,
    cooldownMs: 400,
    layers: [
      tone(587.33, 0.075, { type: 'sine', gain: 0.22 }),
      tone(880, 0.13, { delay: 0.07, type: 'triangle', gain: 0.24 }),
    ],
  },
  'social.invite': {
    priority: 2,
    cooldownMs: 400,
    layers: [
      tone(523.25, 0.07, { type: 'triangle', gain: 0.24 }),
      tone(783.99, 0.08, { delay: 0.065, type: 'triangle', gain: 0.26 }),
      tone(1046.5, 0.14, { delay: 0.13, type: 'sine', gain: 0.28 }),
    ],
  },
  'social.room.join': {
    priority: 2,
    cooldownMs: 300,
    layers: [
      tone(440, 0.07, { type: 'sine', gain: 0.2 }),
      tone(659.25, 0.12, { delay: 0.06, type: 'triangle', gain: 0.24 }),
    ],
  },

  // Legacy card-clash cinematic cues preserved verbatim
  'clash.powerup': {
    priority: 2,
    cooldownMs: 120,
    layers: [
      tone(220, 0.22, { endFreq: 523.25, type: 'triangle', gain: 0.24 }),
      tone(330, 0.24, { delay: 0.08, endFreq: 783.99, type: 'sine', gain: 0.2 }),
    ],
  },
  'clash.swoosh': {
    priority: 2,
    cooldownMs: 90,
    layers: [tone(680, 0.14, { endFreq: 210, type: 'sine', gain: 0.22 })],
  },
  'clash.crack': {
    priority: 2,
    cooldownMs: 90,
    layers: [
      noise(0.08, { filterType: 'highpass', freq: 2400, gain: 0.24 }),
      tone(1120, 0.055, { endFreq: 480, type: 'square', gain: 0.22 }),
    ],
  },
  'clash.shatter': {
    priority: 2,
    cooldownMs: 140,
    layers: [
      noise(0.18, { filterType: 'bandpass', freq: 2600, gain: 0.26 }),
      tone(1520, 0.08, { endFreq: 680, type: 'triangle', gain: 0.22 }),
      tone(980, 0.12, { delay: 0.05, endFreq: 340, type: 'sine', gain: 0.2 }),
    ],
  },
};

export const LEGACY_SOUND_ALIASES = {
  click: 'ui.click',
  confirm: 'ui.confirm',
  navigate: 'ui.navigate',
  hover: 'ui.dropdown',
  select: 'pokemon.select',
  teamAdd: 'pokemon.squad.add',
  success: 'ui.success',
  error: 'ui.error',
  warning: 'ui.warning',
  countdown: 'auction.countdown',
  turnChange: 'draft.turn',
  handoff: 'draft.turn',
  draftComplete: 'draft.complete',
  bidSubmit: 'auction.bid',
  auctionWin: 'auction.win',
  battleStart: 'battle.start',
  roundVictory: 'battle.super_effective',
  matchVictory: 'battle.victory',
  victory: 'battle.victory',
  defeat: 'battle.defeat',
  matchComplete: 'ui.success',
  clashPowerUp: 'clash.powerup',
  clashSwoosh: 'clash.swoosh',
  clashImpact: 'battle.impact',
  clashCrack: 'clash.crack',
  clashShatter: 'clash.shatter',
  levelUp: 'reward.level_up',
  badge: 'achievement.unlocked',
};

const TYPE_SOUND_MAP = {
  fire: 'battle.type.fire',
  water: 'battle.type.water',
  electric: 'battle.type.electric',
  ice: 'battle.type.ice',
  psychic: 'battle.type.psychic',
  ground: 'battle.type.ground',
  rock: 'battle.type.ground',
  steel: 'battle.type.fighting',
  dragon: 'battle.type.dragon',
  grass: 'battle.type.grass',
  bug: 'battle.type.grass',
  poison: 'battle.type.ghost',
  ghost: 'battle.type.ghost',
  dark: 'battle.type.ghost',
  fairy: 'battle.type.psychic',
  flying: 'clash.swoosh',
  fighting: 'battle.type.fighting',
  normal: 'battle.impact',
};

export function resolveSoundId(rawId) {
  const key = String(rawId || '').trim();
  if (!key) return 'ui.click';
  if (SOUND_REGISTRY[key]) return key;
  if (LEGACY_SOUND_ALIASES[key]) return LEGACY_SOUND_ALIASES[key];
  return 'ui.click';
}

export function getBattleTypeSoundId(typeName) {
  const clean = String(typeName || 'normal').toLowerCase().trim();
  return TYPE_SOUND_MAP[clean] || 'battle.impact';
}

export const ALL_CANONICAL_SOUND_IDS = Object.freeze(Object.keys(SOUND_REGISTRY));
