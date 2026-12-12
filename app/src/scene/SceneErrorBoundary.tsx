import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  fallbackTitle: string;
  fallbackSubtitle: string;
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class SceneErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SceneErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="scene-fallback" role="status">
          <h2>{this.props.fallbackTitle}</h2>
          <p>{this.props.fallbackSubtitle}</p>
          <p className="muted">{this.state.message}</p>
        </div>
      );
    }
    return this.props.children;
  }
}
