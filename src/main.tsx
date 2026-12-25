import '@mantine/core/styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './app/app.css';

if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('./sw.js');

createRoot(document.getElementById('root')!).render(<App />);
