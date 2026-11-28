// If anything on screen fails, show this instead of a blank (black) screen: a big Reload button that goes straight
// back into the game (it's saved), and the error in small print, so a screenshot says what went wrong.
import React from 'react';
import { tr } from './lib/i18n.js';

export class Oops extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Screen failed', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const where = String(error?.stack ?? '').split('\n').slice(0, 2).join(' ').slice(0, 220);
    return (
      <div className="oops">
        <div className="oops-card">
          <h1>{tr('Something went wrong')}</h1>
          <p>{tr('Tap Reload to go right back to your game.')}</p>
          <button type="button" className="primary big" onClick={() => location.reload()}>{tr('Reload')}</button>
          <small>{String(error?.message ?? error).slice(0, 200)}<br />{where}</small>
        </div>
      </div>
    );
  }
}
