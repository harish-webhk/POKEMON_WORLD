import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import App from './App.jsx';
import { triggerGuardedChunkReload } from './utils/lazyWithRetry.js';

// Automatically recover once if a stale index.html fails to fetch a new Vite chunk after a Vercel deploy
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event?.preventDefault?.();
    triggerGuardedChunkReload();
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
