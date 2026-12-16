import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {initSafeStorage} from './utils/safeStorage.ts';
import {initPwaInitialWindowSize} from './pwaWindowResize';
import './index.css';

initPwaInitialWindowSize('solid-square-prompt-mixer:pwa-initial-sized-v1');

async function bootstrap() {
  try {
    await initSafeStorage();
  } catch (err) {
    console.error('Failed to initialize safeStorage before mount:', err);
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );
}

void bootstrap();
