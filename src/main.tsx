import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AppProvider } from './ui/app-context';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';

// Offline support. When a new version is downloaded we only announce it;
// the user decides when to reload (never interrupt a practice session).
const updateSW = registerSW({
  onNeedRefresh() {
    window.dispatchEvent(new CustomEvent('soulwave:update-ready', { detail: () => updateSW(true) }));
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
