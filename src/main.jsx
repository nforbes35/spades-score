import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { Oops } from './Oops.jsx';
import { useLang } from './lib/i18n.js';
import './styles.css';

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

// Everything redraws when the language changes, without leaving the game you're in
function Root() {
  useLang();
  return <App />;
}

// Development only: walk a test game forward for simulator screenshots (see devAuto.js).
if (import.meta.env.DEV) {
  const step = new URLSearchParams(location.search).get('devauto');
  if (step) import('./devAuto.js').then((m) => m.devAuto(step));
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Oops>
      <Root />
    </Oops>
  </React.StrictMode>,
);
