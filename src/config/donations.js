import { PAYEE_NAME, QR_IMAGE_PATH, UPI_ID } from './proPass.ts';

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
 * Central donations configuration powered by Vite env vars, falling back only
 * to the verified UPI / Razorpay assets already registered in this repo.
 */
export function getDonationConfig() {
  const kofiUrl = sanitizeHttpUrl(readEnv('VITE_KOFI_URL'));
  const itchUrl = sanitizeHttpUrl(readEnv('VITE_ITCH_URL'));
  const razorpayUrl = sanitizeHttpUrl(readEnv('VITE_RAZORPAY_URL'));
  const razorpayKeyId = readEnv('VITE_RAZORPAY_KEY_ID');

  // Reuse existing repo UPI ID & local QR image if configured or present in proPass.ts
  const envUpi = readEnv('VITE_UPI_ID');
  const upiId = envUpi || (UPI_ID ? String(UPI_ID).trim() : null);

  const envQr = readEnv('VITE_GPAY_QR_SRC');
  const gpayQrSrc = envQr || (QR_IMAGE_PATH ? String(QR_IMAGE_PATH).trim() : null);

  return {
    payeeName: readEnv('VITE_PAYEE_NAME') || PAYEE_NAME || 'PokéDropIn',
    kofiUrl,
    itchUrl,
    razorpayUrl,
    razorpayCheckoutReady: Boolean(razorpayKeyId),
    upiId,
    gpayQrSrc,
  };
}

export function buildUpiDeepLink({ upiId, payeeName = 'PokéDropIn', amountInr = 50 } = {}) {
  if (!upiId) return null;
  const safeAmt = Number.isFinite(Number(amountInr)) && Number(amountInr) >= 20
    ? Math.round(Number(amountInr))
    : 50;
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
    payeeName
  )}&am=${safeAmt}&cu=INR&tn=${encodeURIComponent('PokeDropIn Voluntary Support')}`;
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
