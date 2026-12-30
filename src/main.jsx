import { createRoot } from 'react-dom/client';
import Root from './components/Root.jsx';
import ErrorScreen from './components/ErrorScreen.jsx';
import { reloadDepartments } from './lib/departments.js';
import { openShared } from './lib/shared.js';
import './styles.css';

const root = createRoot(document.getElementById('root'));
openShared().then(() => {
  reloadDepartments(); // They were read before the store was open.
  root.render(<ErrorScreen><Root /></ErrorScreen>);
});
