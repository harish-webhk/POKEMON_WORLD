function buildOfficialArtworkUrl(pokemonId) {
  const id = Number(pokemonId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${id}.png`;
}

async function fetchArtworkAsInlinePart(url) {
  if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
    if (!contentType.startsWith('image/')) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 6 * 1024 * 1024) return null;
    return {
      inlineData: {
        mimeType: contentType,
        data: buf.toString('base64'),
      },
    };
  } catch {
    return null;
  }
}

async function tryGeminiGenerateContent(model, prompt, apiKey, referenceImageParts = []) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const parts = [
    ...referenceImageParts,
    {
      text:
        referenceImageParts.length === 2
          ? `Use the two attached official Pokémon reference artworks (Image 1 = Primary Parent, Image 2 = Secondary Parent) and organically fuse them into ONE cohesive, official Ken Sugimori anime-style hybrid Pokémon creature.\n\n${prompt}`
          : prompt,
    },
  ];

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts }],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      error: `${model} (${res.status}): ${errText.slice(0, 220)}`,
    };
  }

  const data = await res.json();
  const candidates = Array.isArray(data?.candidates) ? data.candidates : [];
  for (const cand of candidates) {
    const outParts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
    for (const part of outParts) {
      const inline = part?.inlineData || part?.inline_data;
      if (inline?.data) {
        const mime = inline.mimeType || inline.mime_type || 'image/png';
        return {
          ok: true,
          imageUrl: `data:${mime};base64,${inline.data}`,
          model,
          source: 'gemini',
        };
      }
    }
  }

  return { ok: false, status: 502, error: `${model}: No inline image data returned.` };
}

async function tryVertexImagen3(prompt, apiKey, projectId) {
  const cleanProject = String(projectId || '').replace(/^projects\//, '').trim();
  const endpoints = [
    `https://aiplatform.googleapis.com/v1/publishers/google/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`,
    ...(cleanProject
      ? [
          `https://us-central1-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(cleanProject)}/locations/us-central1/publishers/google/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(apiKey)}`,
        ]
      : []),
  ];

  let lastErr = '';
  for (const url of endpoints) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instances: [{ prompt }],
        parameters: {
          sampleCount: 1,
          aspectRatio: '1:1',
          safetySetting: 'block_only_high',
        },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const pred = data?.predictions?.[0];
      if (pred?.bytesBase64Encoded) {
        const mime = pred.mimeType || 'image/png';
        return {
          ok: true,
          imageUrl: `data:${mime};base64,${pred.bytesBase64Encoded}`,
          model: 'imagen-3.0-generate-002',
          source: 'gemini-imagen3',
        };
      }
    } else {
      const errText = await res.text().catch(() => '');
      lastErr = `imagen-3 (${res.status}): ${errText.slice(0, 220)}`;
    }
  }

  return { ok: false, status: 502, error: lastErr || 'Imagen 3 unavailable.' };
}

async function tryOpenAiImage(prompt, openAiKey) {
  if (!openAiKey) return { ok: false, status: 0, error: 'OPENAI_API_KEY not set' };
  const models = ['gpt-image-1', 'dall-e-3'];
  let lastErr = '';
  for (const model of models) {
    try {
      const body =
        model === 'gpt-image-1'
          ? { model, prompt, size: '1024x1024', quality: 'medium' }
          : { model, prompt, size: '1024x1024', response_format: 'b64_json' };
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        const b64 = data?.data?.[0]?.b64_json;
        const url = data?.data?.[0]?.url;
        if (b64) {
          return { ok: true, imageUrl: `data:image/png;base64,${b64}`, model, source: 'openai' };
        }
        if (url) {
          return { ok: true, imageUrl: url, model, source: 'openai' };
        }
      } else {
        const txt = await res.text().catch(() => '');
        lastErr = `openai/${model} (${res.status}): ${txt.slice(0, 200)}`;
      }
    } catch (err) {
      lastErr = `openai/${model}: ${err?.message || 'failed'}`;
    }
  }
  return { ok: false, status: 502, error: lastErr || 'OpenAI image generation failed.' };
}

async function tryHuggingFaceFlux(prompt, hfToken) {
  if (!hfToken) return { ok: false, status: 0, error: 'HF_API_TOKEN not set' };
  const model = 'black-forest-labs/FLUX.1-schnell';
  try {
    const res = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hfToken}`,
        Accept: 'image/png',
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: { width: 768, height: 768 },
      }),
    });
    if (res.ok) {
      const contentType = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
      if (contentType.startsWith('image/')) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 0) {
          return {
            ok: true,
            imageUrl: `data:${contentType};base64,${buf.toString('base64')}`,
            model,
            source: 'huggingface',
          };
        }
      }
    }
    const txt = await res.text().catch(() => '');
    return { ok: false, status: res.status, error: `hf/flux (${res.status}): ${txt.slice(0, 200)}` };
  } catch (err) {
    return { ok: false, status: 502, error: `hf/flux: ${err?.message || 'failed'}` };
  }
}

async function tryTogetherFlux(prompt, togetherKey) {
  if (!togetherKey) return { ok: false, status: 0, error: 'TOGETHER_API_KEY not set' };
  const model = 'black-forest-labs/FLUX.1-schnell';
  try {
    const res = await fetch('https://api.together.xyz/v1/images/generations', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${togetherKey}`,
      },
      body: JSON.stringify({
        model,
        prompt,
        width: 768,
        height: 768,
        steps: 4,
        n: 1,
        response_format: 'b64_json',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      const b64 = data?.data?.[0]?.b64_json;
      const url = data?.data?.[0]?.url;
      if (b64) {
        return { ok: true, imageUrl: `data:image/png;base64,${b64}`, model, source: 'together' };
      }
      if (url) {
        return { ok: true, imageUrl: url, model, source: 'together' };
      }
    }
    const txt = await res.text().catch(() => '');
    return { ok: false, status: res.status, error: `together/flux (${res.status}): ${txt.slice(0, 200)}` };
  } catch (err) {
    return { ok: false, status: 502, error: `together/flux: ${err?.message || 'failed'}` };
  }
}

async function tryVercelAiGatewayImage(prompt, gatewayKey, referenceImageUrls = []) {
  if (!gatewayKey) return { ok: false, status: 0, error: 'AI_GATEWAY_API_KEY not set' };
  const models = [
    'google/gemini-2.5-flash-image',
    'google/gemini-3.1-flash-image',
    'google/gemini-3.1-flash-lite-image',
  ];

  const userContent =
    referenceImageUrls.length === 2
      ? [
          {
            type: 'text',
            text: `Use the two attached official Pokémon reference artworks (Image 1 = Primary Parent, Image 2 = Secondary Parent) and organically fuse them into ONE cohesive, official Ken Sugimori anime-style hybrid Pokémon creature.\n\n${prompt}`,
          },
          ...referenceImageUrls.map((url) => ({
            type: 'image_url',
            image_url: { url },
          })),
        ]
      : prompt;

  let lastErr = '';
  let lastStatus = 502;

  for (const model of models) {
    try {
      const res = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${gatewayKey}`,
        },
        body: JSON.stringify({
          model,
          modalities: ['image', 'text'],
          messages: [{ role: 'user', content: userContent }],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        const msg = data?.choices?.[0]?.message;
        // Handle OpenAI-compatible image array or inline data URLs returned by Vercel AI Gateway
        const images = Array.isArray(msg?.images) ? msg.images : [];
        for (const img of images) {
          const url = img?.image_url?.url || img?.url || (typeof img === 'string' ? img : null);
          if (url && (url.startsWith('data:image/') || url.startsWith('http'))) {
            return { ok: true, imageUrl: url, model, source: 'vercel-gateway' };
          }
        }
        const contentParts = Array.isArray(msg?.content) ? msg.content : [];
        for (const part of contentParts) {
          const url = part?.image_url?.url || part?.url;
          if (url && (url.startsWith('data:image/') || url.startsWith('http'))) {
            return { ok: true, imageUrl: url, model, source: 'vercel-gateway' };
          }
        }
      } else {
        lastStatus = res.status;
        const txt = await res.text().catch(() => '');
        lastErr = `vercel-gateway/${model} (${res.status}): ${txt.slice(0, 240)}`;
        if (res.status === 403 || res.status === 401) break;
      }
    } catch (err) {
      lastErr = `vercel-gateway/${model}: ${err?.message || 'failed'}`;
    }
  }

  return { ok: false, status: lastStatus, error: lastErr || 'Vercel AI Gateway image generation failed.' };
}

export async function handleGeminiFusionGeneration({
  prompt,
  headId,
  bodyId,
  headArtworkUrl = null,
  bodyArtworkUrl = null,
  apiKey = process.env.GEMINI_API_KEY,
  projectId = process.env.GEMINI_PROJECT_ID,
  aiGatewayKey = process.env.AI_GATEWAY_API_KEY,
  openAiKey = process.env.OPENAI_API_KEY,
  hfToken = process.env.HF_API_TOKEN,
  togetherKey = process.env.TOGETHER_API_KEY,
}) {
  if (!prompt || typeof prompt !== 'string') {
    return { status: 400, body: { error: 'Missing fusion artwork prompt.' } };
  }

  const errors = [];
  let quotaExceeded = false;

  const resolvedHeadUrl = headArtworkUrl || buildOfficialArtworkUrl(headId);
  const resolvedBodyUrl = bodyArtworkUrl || buildOfficialArtworkUrl(bodyId);
  const refUrls = [resolvedHeadUrl, resolvedBodyUrl].filter(Boolean);

  // 0. Try Vercel AI Gateway first if AI_GATEWAY_API_KEY is configured
  if (aiGatewayKey) {
    const gwRes = await tryVercelAiGatewayImage(prompt, aiGatewayKey, refUrls);
    if (gwRes.ok) {
      return {
        status: 200,
        body: { imageUrl: gwRes.imageUrl, source: gwRes.source, model: gwRes.model },
      };
    }
    errors.push(gwRes.error);
  }

  if (apiKey) {
    // Load BOTH parent Pokémon official artworks for multimodal Gemini visual fusion!
    const [headPart, bodyPart] = await Promise.all([
      fetchArtworkAsInlinePart(resolvedHeadUrl),
      fetchArtworkAsInlinePart(resolvedBodyUrl),
    ]);
    const refParts = [headPart, bodyPart].filter(Boolean);

    // 1. Try Gemini Native Multimodal Image Generation models
    const geminiModels = [
      'gemini-2.5-flash-image',
      'gemini-3.1-flash-image-preview',
      'gemini-3-pro-image-preview',
      'gemini-3.1-flash-lite-image',
    ];
    for (const model of geminiModels) {
      try {
        const result = await tryGeminiGenerateContent(model, prompt, apiKey, refParts);
        if (result.ok) {
          return {
            status: 200,
            body: {
              imageUrl: result.imageUrl,
              source: result.source,
              model: result.model,
            },
          };
        }
        if (result.status === 429) quotaExceeded = true;
        errors.push(result.error);
      } catch (err) {
        errors.push(`${model}: ${err?.message || 'request failed'}`);
      }
    }

    // 2. Try Vertex AI Imagen 3 if enabled on the Google Cloud project
    try {
      const imagenRes = await tryVertexImagen3(prompt, apiKey, projectId);
      if (imagenRes.ok) {
        return {
          status: 200,
          body: {
            imageUrl: imagenRes.imageUrl,
            source: imagenRes.source,
            model: imagenRes.model,
          },
        };
      }
      errors.push(imagenRes.error);
    } catch (err) {
      errors.push(`imagen-3: ${err?.message || 'request failed'}`);
    }
  } else {
    errors.push('GEMINI_API_KEY is not configured on the server.');
  }

  // 3. Optional Hugging Face FLUX.1-schnell (works with free HF_API_TOKEN)
  if (hfToken) {
    const hfRes = await tryHuggingFaceFlux(prompt, hfToken);
    if (hfRes.ok) {
      return {
        status: 200,
        body: { imageUrl: hfRes.imageUrl, source: hfRes.source, model: hfRes.model },
      };
    }
    errors.push(hfRes.error);
  }

  // 4. Optional OpenAI gpt-image-1 / dall-e-3 (OPENAI_API_KEY)
  if (openAiKey) {
    const oaRes = await tryOpenAiImage(prompt, openAiKey);
    if (oaRes.ok) {
      return {
        status: 200,
        body: { imageUrl: oaRes.imageUrl, source: oaRes.source, model: oaRes.model },
      };
    }
    errors.push(oaRes.error);
  }

  // 5. Optional Together AI FLUX.1-schnell (TOGETHER_API_KEY)
  if (togetherKey) {
    const tgRes = await tryTogetherFlux(prompt, togetherKey);
    if (tgRes.ok) {
      return {
        status: 200,
        body: { imageUrl: tgRes.imageUrl, source: tgRes.source, model: tgRes.model },
      };
    }
    errors.push(tgRes.error);
  }

  return {
    status: 200,
    body: {
      imageUrl: null,
      source: '3d-hybrid-fallback',
      quotaExceeded,
      fallbackReason: quotaExceeded
        ? 'Gemini free-tier image quota is 0 (HTTP 429). Enable billing on GEMINI_API_KEY or add HF_API_TOKEN / OPENAI_API_KEY in .env to generate true Ken Sugimori AI hybrid artwork for every pair.'
        : errors[0] || 'AI image generator unavailable; rendering 3D Hybrid Model.',
    },
  };
}
