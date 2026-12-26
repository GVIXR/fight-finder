import '@fontsource/lilita-one/latin-400.css';
import '@fontsource/poppins/latin-500.css';
import '@fontsource/poppins/latin-700.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles.css';
import { initTheme } from './theme';

initTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);

// PWA: register service worker (production).
// The Android build already ships its files inside the APK.
if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.MODE !== 'android') {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    /* offline support is best-effort */
  });
}