import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { startAutoSync } from './lib/cloud.js';

startAutoSync();

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
