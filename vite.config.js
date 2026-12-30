import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { handleGeminiFusionGeneration } from './server/geminiFusionHandler.js';
import {
  handleCreateRazorpayOrder,
  handleVerifyRazorpayPayment,
} from './server/razorpayDonationHandler.js';

function geminiFusionApiPlugin() {
  const attachMiddleware = (server, env) => {
    server.middlewares.use('/api/gemini-generate-fusion', async (req, res, next) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }

      try {
        const chunks = [];
        for await (const chunk of req) {
          chunks.push(chunk);
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = raw ? JSON.parse(raw) : {};
        const result = await handleGeminiFusionGeneration({
          prompt: body.prompt,
          headId: body.headId,
          bodyId: body.bodyId,
          headArtworkUrl: body.headArtworkUrl,
          bodyArtworkUrl: body.bodyArtworkUrl,
          apiKey: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY,
          projectId: env.GEMINI_PROJECT_ID || process.env.GEMINI_PROJECT_ID,
          aiGatewayKey: env.AI_GATEWAY_API_KEY || process.env.AI_GATEWAY_API_KEY,
          openAiKey: env.OPENAI_API_KEY || process.env.OPENAI_API_KEY,
          hfToken: env.HF_API_TOKEN || process.env.HF_API_TOKEN,
          togetherKey: env.TOGETHER_API_KEY || process.env.TOGETHER_API_KEY,
        });

        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result.body));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err?.message || 'Fusion generation failed.' }));
      }
    });

    // Server-side Razorpay Standard Checkout dev/preview fallback (reads RAZORPAY_KEY_SECRET strictly on server)
    const readJsonBody = async (req) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString('utf8');
      return raw ? JSON.parse(raw) : {};
    };

    server.middlewares.use('/api/razorpay/create-order', async (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const result = await handleCreateRazorpayOrder({
          body,
          authHeader: req.headers.authorization || '',
          env: { ...process.env, ...env },
        });
        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result.body));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err?.message || 'Unable to create Razorpay order.' }));
      }
    });

    server.middlewares.use('/api/razorpay/verify-payment', async (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
      }
      try {
        const body = await readJsonBody(req);
        const result = await handleVerifyRazorpayPayment({
          body,
          env: { ...process.env, ...env },
        });
        res.statusCode = result.status;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result.body));
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ success: false, error: err?.message || 'Verification failed.' }));
      }
    });
  };

  return {
    name: 'gemini-fusion-api-middleware',
    configureServer(server) {
      const env = loadEnv(server.config.mode || 'development', process.cwd(), '');
      attachMiddleware(server, env);
    },
    configurePreviewServer(server) {
      const env = loadEnv('production', process.cwd(), '');
      attachMiddleware(server, env);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), geminiFusionApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Keep Vite's tiny preload-helper in vendor-react so Rollup NEVER hoists it into vendor-three!
          if (id.includes('vite/preload-helper')) {
            return 'vendor-react';
          }
          if (!id.includes('node_modules')) return undefined;
          if (
            id.includes('/node_modules/three/') ||
            id.includes('\\node_modules\\three\\') ||
            id.includes('/node_modules/@react-three/') ||
            id.includes('\\node_modules\\@react-three\\') ||
            id.includes('/node_modules/@pixiv/three-vrm/') ||
            id.includes('\\node_modules\\@pixiv\\three-vrm\\')
          ) {
            return 'vendor-three';
          }
          if (
            id.includes('/node_modules/@supabase/') ||
            id.includes('\\node_modules\\@supabase\\')
          ) {
            return 'vendor-supabase';
          }
          if (
            id.includes('/node_modules/lucide-react/') ||
            id.includes('\\node_modules\\lucide-react\\')
          ) {
            return 'vendor-icons';
          }
          if (
            id.includes('/node_modules/react/') ||
            id.includes('\\node_modules\\react\\') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('\\node_modules\\react-dom\\') ||
            id.includes('/node_modules/scheduler/') ||
            id.includes('\\node_modules\\scheduler\\')
          ) {
            return 'vendor-react';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    globals: true,
  },
});
