import { Component, type ErrorInfo, type ReactNode } from 'react';
import { BrokenView } from '../lib/missingFile';

/** Keeps the page standing when the 3D view breaks. */
export class SceneErrorBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SceneErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    return this.state.broken ? <BrokenView /> : this.props.children;
  }
}
