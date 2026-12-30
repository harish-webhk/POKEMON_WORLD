export const PAYEE_NAME = 'Harish Builds';
export const UPI_ID = 'harishnarayanan626@okicici';
export const PRO_PASS_PRICE_INR = 49;
export const QR_IMAGE_PATH = '/images/upi-qr-harish.jpeg';
export const UPI_DEEP_LINK =
  'upi://pay?pa=harishnarayanan626@okicici&pn=Harish%20Builds&am=49&cu=INR&tn=PokeLegends%20Voluntary%20Support%20Donation';

export function normalizeUtrNumber(raw: string): string {
  return String(raw || '').replace(/[^0-9]/g, '').slice(0, 12);
}

export function isValidUtrNumber(raw: string): boolean {
  const digits = String(raw || '').replace(/[\s-]/g, '');
  return /^\d{12}$/.test(digits);
}

export function isDevProBypassEnabled(): boolean {
  try {
    const envVal =
      typeof import.meta !== 'undefined' ? (import.meta as any).env?.VITE_DEV_PRO_UNLOCK : undefined;
    if (String(envVal || '').toLowerCase() !== 'true') {
      return false;
    }
    if (typeof window === 'undefined') {
      return true;
    }
    const host = window.location?.hostname || '';
    return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
  } catch {
    return false;
  }
}
