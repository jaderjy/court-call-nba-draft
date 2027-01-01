import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyInitialTheme } from './utils/themePrefs';
import { AuthProvider } from './utils/authContext';
import './index.css';
import './night-court.css';
import './home-overhaul.css';
import './stage-overhaul.css';
import './final24-overhaul.css';
import './lobby-overhaul.css';
import './prep-overhaul.css';
import './mastery.css';
import './arena-visuals.css';
import './scenes.css';
import App from './App';

applyInitialTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
);

