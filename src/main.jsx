import { createRoot } from 'react-dom/client';
import Root from './components/Root.jsx';
import ErrorScreen from './components/ErrorScreen.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<ErrorScreen><Root /></ErrorScreen>);
