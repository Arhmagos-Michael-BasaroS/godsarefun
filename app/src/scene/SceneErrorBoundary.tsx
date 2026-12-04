import { Component, type ErrorInfo, type ReactNode } from 'react';

interface SceneErrorBoundaryProps {
  fallbackTitle: string;
  fallbackSubtitle?: string;
  children: ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

/**
 * Prevents WebGL context creation failures (e.g., headless or software GPUs)
 * from crashing the surrounding Shrine or Altar page.
 */
export class SceneErrorBoundary extends Component<
  SceneErrorBoundaryProps,
  SceneErrorBoundaryState
> {
  state: SceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn('3D scene fallback activated:', error.message, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="scene-fallback" role="region" aria-label={this.props.fallbackTitle}>
          <div className="scene-fallback__glyph" aria-hidden="true">
            ⛩️
          </div>
          <p className="scene-fallback__title">{this.props.fallbackTitle}</p>
          {this.props.fallbackSubtitle && (
            <p className="scene-fallback__sub">{this.props.fallbackSubtitle}</p>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}
