import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// After a new deploy, a tab opened earlier may ask for old page files that no longer exist.
// Reload once to pick up the new version (guard stops reload loops).
window.addEventListener('vite:preloadError', event => {
  try {
    const last = Number(sessionStorage.getItem('miu_chunk_reload') || 0);
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem('miu_chunk_reload', String(Date.now()));
  } catch {
    // storage blocked: still reload once
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(<App />);
