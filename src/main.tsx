import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { applyInitialTheme } from './hooks/useTheme';
import './index.css';

applyInitialTheme();
createRoot(document.getElementById('root')!).render(<App />);
