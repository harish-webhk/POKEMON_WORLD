// ---------------------------------------------------------------------------
// Donate modal settings — the Ko-fi link is still a placeholder, swap it for your own
// (or set VITE_UPI_ID / VITE_KOFI_URL in .env, which take priority).
// The UPI QR code is generated from the UPI ID, so it updates automatically.
// ---------------------------------------------------------------------------
export const DONATE_UPI_ID = 'harishnarayanan626@okicici';
export const DONATE_KOFI_URL = 'https://ko-fi.com/yourhandle';
export const SERVER_GOAL_INR = 3000;

export const DONATE_MIN_INR = 20; // matches the donations table CHECK constraint
export const DONATE_MAX_INR = 100000;

const PLACEHOLDER_UPI_ID = 'yourupi@okaxis';
const PLACEHOLDER_KOFI_URL = 'https://ko-fi.com/yourhandle';

function readEnv(key) {
  try {
    const val =
      typeof import.meta !== 'undefined' && import.meta.env
        ? import.meta.env[key]
        : typeof process !== 'undefined' && process.env
          ? process.env[key]
          : '';
    const trimmed = String(val || '').trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

function sanitizeHttpUrl(raw) {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Central donate modal configuration: Vite env vars first, then the constants above.
 */
export function getDonationConfig() {
  const upiId = readEnv('VITE_UPI_ID') || DONATE_UPI_ID;
  const kofiUrl = sanitizeHttpUrl(readEnv('VITE_KOFI_URL')) || sanitizeHttpUrl(DONATE_KOFI_URL);

  return {
    payeeName: readEnv('VITE_PAYEE_NAME') || 'Harish Narayanan',
    kofiUrl,
    kofiIsPlaceholder: kofiUrl === PLACEHOLDER_KOFI_URL,
    itchUrl: sanitizeHttpUrl(readEnv('VITE_ITCH_URL')),
    razorpayUrl: sanitizeHttpUrl(readEnv('VITE_RAZORPAY_URL')),
    razorpayCheckoutReady: Boolean(readEnv('VITE_RAZORPAY_KEY_ID')),
    upiId,
    upiIsPlaceholder: upiId === PLACEHOLDER_UPI_ID,
    // Optional: a static QR image to show instead of the generated one
    gpayQrSrc: readEnv('VITE_GPAY_QR_SRC'),
  };
}

export function isValidDonationAmount(amountInr) {
  const n = Number(amountInr);
  return Number.isInteger(n) && n >= DONATE_MIN_INR && n <= DONATE_MAX_INR;
}

/** Leaves the amount out of the link when it is not valid, so the payer types it. */
export function buildUpiDeepLink({ upiId, payeeName = 'PokéDropIn', amountInr } = {}) {
  if (!upiId) return null;
  const am = isValidDonationAmount(amountInr) ? `&am=${Number(amountInr)}` : '';
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    payeeName
  )}${am}&cu=INR&tn=${encodeURIComponent('PokeDropIn Voluntary Support')}`;
}

export function hasIndiaDonationMethods(cfg) {
  return Boolean(cfg?.upiId || cfg?.razorpayUrl || cfg?.razorpayCheckoutReady);
}

export function hasInternationalDonationMethods(cfg) {
  return Boolean(cfg?.kofiUrl || cfg?.itchUrl);
}

export function hasAnyDonationMethod(cfg) {
  return hasIndiaDonationMethods(cfg) || hasInternationalDonationMethods(cfg);
}
