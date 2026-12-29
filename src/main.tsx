import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './styles.css';
import { startAutoSync } from './lib/cloud.ts';
import { parseShare } from './lib/insights.ts';
import { setState } from './lib/store.ts';
import { installErrorLog } from './lib/errors.ts';

installErrorLog();

// 共有リンク（#share=…）で開いたとき
const openShared = () => { const rec = parseShare(location.hash); if (rec) setState({ shared: rec, page: 'home' }); };
openShared();
window.addEventListener('hashchange', openShared);

startAutoSync();

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
