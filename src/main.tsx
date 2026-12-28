import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

if (typeof window !== 'undefined') {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => { void r.unregister(); });
    }).catch(() => {});
  }

  // Let lazyWithRetry handle transient dynamic-import retries first instead of
  // immediately forcing a full page reload on every preload blip.
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
  });
}

createRoot(document.getElementById("root")!).render(<App />);
