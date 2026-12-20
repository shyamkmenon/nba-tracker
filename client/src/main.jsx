import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './auth.jsx';
import App from './App.jsx';
import './styles.css';
import './themes.css';
import './course-ui.css';
import { applyTheme } from './theme.js';
import { loadBranding } from './branding.js';

applyTheme();   // R8.1: the colour theme this browser chose
loadBranding(); // the college's logos, favicon and sign-in texts

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
