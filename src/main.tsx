import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import PhonePage from './PhonePage';

const isPhoneRoute = window.location.pathname.startsWith('/phone');

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isPhoneRoute ? <PhonePage /> : <App />}</StrictMode>,
);
