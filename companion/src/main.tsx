import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './styles/app.css';
import { CompanionSessionProvider } from './context/CompanionSessionContext';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <CompanionSessionProvider>
        <App />
      </CompanionSessionProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
