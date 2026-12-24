import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { installDebug } from './utils/debug';

installDebug();
createRoot(document.getElementById('root')!).render(<App />);
