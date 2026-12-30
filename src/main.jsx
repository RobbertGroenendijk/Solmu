import { createRoot } from 'react-dom/client';
import ErrorScreen from './components/ErrorScreen.jsx';
import Gate from './components/Gate.jsx';
import Root from './components/Root.jsx';
import { connectionFor } from './lib/team/index.js';
import './styles.css';

// Without a connection everything is in this browser, and nobody signs in.
const connection = connectionFor();
createRoot(document.getElementById('root')).render(<ErrorScreen>{connection ? <Gate connection={connection} /> : <Root />}</ErrorScreen>);
