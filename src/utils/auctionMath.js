export function computeRemainingSeconds(expiresAt, serverClockOffsetMs = 0, nowMs = Date.now()) {
  if (!expiresAt) return 0;
  const targetMs = new Date(expiresAt).getTime();
  if (!Number.isFinite(targetMs)) return 0;
  const adjustedServerNow = nowMs + serverClockOffsetMs;
  return Math.max(0, Math.ceil((targetMs - adjustedServerNow) / 1000));
}
