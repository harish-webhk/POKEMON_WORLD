import { handleGeminiFusionGeneration } from '../server/geminiFusionHandler.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const result = await handleGeminiFusionGeneration({
      prompt: body.prompt,
      headId: body.headId,
      bodyId: body.bodyId,
      headArtworkUrl: body.headArtworkUrl,
      bodyArtworkUrl: body.bodyArtworkUrl,
    });
    res.status(result.status).json(result.body);
  } catch (err) {
    res.status(500).json({ error: err?.message || 'Fusion artwork generation failed.' });
  }
}
