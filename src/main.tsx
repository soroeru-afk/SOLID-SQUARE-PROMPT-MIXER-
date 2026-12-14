import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initPwaInitialWindowSize } from './pwaWindowResize';
import { initPromptMixerStorage } from './utils/safeStorage';
import { ErrorBoundary } from './components/ErrorBoundary';

initPwaInitialWindowSize('solid-square-prompt-mixer:pwa-initial-sized-v1');

initPromptMixerStorage()
  .catch(() => undefined)
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </StrictMode>,
    );
  });
