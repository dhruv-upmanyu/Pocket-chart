import { Component } from 'react';
import { FullScreenError } from './ui';

/** One broken screen must not leave a blank page. Also catches code chunks that vanished after a deploy. */
export class ErrorBoundary extends Component<{ children: React.ReactNode }, { message: string }> {
  state = { message: '' };

  static getDerivedStateFromError(error: Error) {
    return {
      message: /dynamically imported module|module script failed/i.test(error.message)
        ? 'The app was updated. Reload to get the new version.'
        : 'Something went wrong on this screen. Reload to continue.'
    };
  }

  render() {
    return this.state.message ? (
      <FullScreenError message={this.state.message} onRetry={() => window.location.reload()} />
    ) : (
      this.props.children
    );
  }
}
