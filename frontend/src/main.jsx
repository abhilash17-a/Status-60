import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { DisplayProvider } from './context/DisplayContext';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <DisplayProvider>
      <App />
    </DisplayProvider>
  </React.StrictMode>
);
