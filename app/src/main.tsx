import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { reloadOnceForMissingFile } from './lib/missingFile';
import './styles/palettes.css';
import './styles/global.css';
// The site's frame (header, menu, footer) after the base styles, so it wins ties.
import './styles/shell.css';
import './styles/shop.css';
import './styles/fees.css';
import './styles/guide.css';
import './styles/news.css';
import './styles/tour.css';

reloadOnceForMissingFile(window);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Ask about the graphics card while the visitor still looks around, so the first room they open needn't wait for it.
setTimeout(() => void import('./scene/autoGraphics').then((m) => m.askMachine()), 1200);
