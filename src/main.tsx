import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { PublicDeploymentMonitor } from './components/PublicDeploymentMonitor';
import './index.css';

// The static site on port 8090 is a read-only monitor.
// The full control dashboard remains on port 9000.
const RootApp = window.location.port === '8090' ? PublicDeploymentMonitor : App;

createRoot(document.getElementById('root')!).render(<RootApp />);
