import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// PWA: register service worker (production).
// The Android build (VITE_API_BASE set) already ships its files inside the APK.
if ('serviceWorker' in navigator && import.meta.env.PROD && !import.meta.env.VITE_API_BASE) {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    /* offline support is best-effort */
  });
}