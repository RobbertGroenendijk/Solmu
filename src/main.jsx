import { createRoot } from 'react-dom/client';
import { OfferPage, isOffer } from './components/Database.jsx';
import ErrorScreen from './components/ErrorScreen.jsx';
import Gate from './components/Gate.jsx';
import Root from './components/Root.jsx';
import { connectionFor, currentChoice, readLink } from './lib/team/index.js';
import './styles.css';

// Without a connection everything is in this browser, and nobody signs in.
const link = readLink(window.location.hash);
const connection = connectionFor(currentChoice().choice);
const page = isOffer(link) ? <OfferPage link={link} /> : connection ? <Gate connection={connection} /> : <Root />;
createRoot(document.getElementById('root')).render(<ErrorScreen>{page}</ErrorScreen>);
// A link that is opened in a tab that shows the app already.
window.addEventListener('hashchange', () => { if (readLink(window.location.hash)) window.location.reload(); });
