import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

if (typeof window !== 'undefined') {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => { void r.unregister(); });
    }).catch(() => {});
  }

  window.addEventListener('vite:preloadError', (event) => {
    try {
      const key = 'adhityan-chunk-reload-ts';
      const last = Number(window.sessionStorage.getItem(key) || '0');
      if (Date.now() - last > 15_000) {
        event.preventDefault();
        window.sessionStorage.setItem(key, String(Date.now()));
        window.location.reload();
      }
    } catch {
      // Ignore storage errors
    }
  });
}

createRoot(document.getElementById("root")!).render(<App />);
