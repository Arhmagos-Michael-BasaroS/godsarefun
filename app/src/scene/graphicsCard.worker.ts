import { graphicsCardName } from './graphicsCard';

let name: string | null = null;
try {
  name = graphicsCardName(new OffscreenCanvas(1, 1));
} catch {
  // An older browser: the page asks by itself.
}
postMessage(name);
