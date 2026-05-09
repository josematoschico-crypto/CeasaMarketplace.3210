import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter as Router } from 'react-router-dom';
import App from './App.tsx';
import './index.css';

console.log('--- App Startup ---');
console.log('Environment:', process.env.NODE_ENV);

const rootElement = document.getElementById('root');
if (!rootElement) {
  console.error('CRITICAL: Root element #root not found in index.html');
  throw new Error('Failed to find the root element');
}

console.log('Mounting App to #root');
createRoot(rootElement).render(
  <StrictMode>
    <Router>
      <App />
    </Router>
  </StrictMode>,
);
