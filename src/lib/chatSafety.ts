/**
 * Friends Chat Safety, XSS/Link Guard, Profanity Filter & Moderation Constants.
 */

export const CHAT_MIN_LENGTH = 1;
export const CHAT_MAX_LENGTH = 300;
export const CHAT_COOLDOWN_MS = 2000;

export const REPORT_REASONS = [
  'Spam',
  'Harassment',
  'Cheating/Exploit',
  'Other',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export const COMMUNITY_RULES: readonly string[] = Object.freeze([
  'Be respectful — zero harassment, hate speech, slurs, or message spam.',
  'Play fair — no cheating, exploits, scripting, or impersonation.',
  'Stay safe — never share passwords, personal details, or suspicious links.',
]);

const PROFANITY_PATTERNS: RegExp[] = [
  /\b(fuck(?:ing|ed|er|s)?|shit(?:ty|s)?|bitch(?:es|ing)?|asshole(?:s)?|bastard(?:s)?|dick(?:head|s)?|cunt(?:s)?|slut(?:s)?|whore(?:s)?|faggot(?:s)?|nigger(?:s)?|nigga(?:s)?|retard(?:ed|s)?|kys)\b/gi,
];

/**
 * Strips HTML/script tags, neutralizes dangerous URI schemes (`javascript:`, `data:`),
 * masks common slurs/profanity with `***`, and trims to `CHAT_MAX_LENGTH` (300 chars).
 */
export function sanitizeChatMessage(raw: string): string {
  let text = String(raw || '');
  // 1. Strip full script/style blocks and any raw HTML tags so XSS is impossible
  text = text.replace(/<\s*(script|style)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  text = text.replace(/<[^>]*>/g, '');
  // 2. Neutralize executable URI schemes
  text = text.replace(/\b(?:javascript|vbscript|data)\s*:/gi, '[blocked-link]:');
  // 3. Mask profanity / slurs with ***
  for (const rx of PROFANITY_PATTERNS) {
    text = text.replace(rx, '***');
  }
  // 4. Trim & clamp length
  text = text.replace(/\r\n/g, '\n').trim();
  if (text.length > CHAT_MAX_LENGTH) {
    text = text.slice(0, CHAT_MAX_LENGTH);
  }
  return text;
}

export function validateChatMessage(raw: string): {
  ok: boolean;
  sanitized: string;
  error: string | null;
} {
  const trimmedOriginal = String(raw || '').trim();
  if (trimmedOriginal.length < CHAT_MIN_LENGTH) {
    return { ok: false, sanitized: '', error: 'Message cannot be empty.' };
  }
  if (trimmedOriginal.length > CHAT_MAX_LENGTH) {
    return {
      ok: false,
      sanitized: sanitizeChatMessage(trimmedOriginal),
      error: `Messages must be ${CHAT_MAX_LENGTH} characters or fewer.`,
    };
  }
  const sanitized = sanitizeChatMessage(trimmedOriginal);
  if (sanitized.length < CHAT_MIN_LENGTH) {
    return { ok: false, sanitized: '', error: 'Message cannot be empty.' };
  }
  return { ok: true, sanitized, error: null };
}
