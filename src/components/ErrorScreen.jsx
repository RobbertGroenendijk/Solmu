import { Component } from 'react';
import { APP_NAME } from '../config.js';
import { savedText } from '../lib/storage.js';

/** Shown instead of an empty page when something in the app breaks. The saved work is not touched. */
export default class ErrorScreen extends Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    const text = savedText();
    return (
      <div className="error-screen" role="alert">
        <h1>{APP_NAME} ran into a problem</h1>
        <p>Your work is saved in this browser up to the last change. Reload to go on.</p>
        <p>
          <button className="button is-main" onClick={() => window.location.reload()}>Reload</button>
          {text && <a className="button" href={`data:application/json;charset=utf-8,${encodeURIComponent(text)}`} download="solmu-backup.json">Download a copy</a>}
        </p>
      </div>
    );
  }
}
