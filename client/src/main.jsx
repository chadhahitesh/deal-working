import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, MemoryRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { ToastProvider } from './components/Toast.jsx';
import './styles.css';
createRoot(document.getElementById('root')).render(
  import.meta.env.VITE_HOSTED === '1'
    ? <MemoryRouter initialEntries={['/deal']}><AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider></MemoryRouter>
    : <BrowserRouter><AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider></BrowserRouter>,
);
