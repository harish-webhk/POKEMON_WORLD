let channelSequence = 0;

/**
 * Create a Supabase Realtime channel without colliding with an already-subscribed
 * channel of the same base topic (Supabase JS v2 throws if `.on(...)` is added to an
 * already-subscribed channel returned by `client.channel(existingTopic)`).
 */
export function createRealtimeChannel(client, baseTopic) {
  const existing = typeof client?.getChannels === 'function' ? client.getChannels() : [];
  const hasTopicCollision =
    Array.isArray(existing) &&
    existing.some((ch) => ch?.topic === baseTopic || ch?.topic === `realtime:${baseTopic}`);
  const topic = hasTopicCollision ? `${baseTopic}:${++channelSequence}` : baseTopic;
  return client.channel(topic);
}
