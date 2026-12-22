import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/palettes.css';
import './styles/global.css';
// The site's frame (header, menu, footer) after the base styles, so it wins ties.
import './styles/shell.css';
import './styles/shop.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
