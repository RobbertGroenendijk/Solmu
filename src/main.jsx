import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorScreen from './components/ErrorScreen.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<ErrorScreen><App /></ErrorScreen>);
