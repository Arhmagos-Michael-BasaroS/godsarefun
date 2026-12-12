import { describe, expect, it } from 'vitest';
import { safeShellUri } from './styles';

describe('safeShellUri (the ?shell= link parameter)', () => {
  it('accepts our own models', () => {
    expect(safeShellUri('/models/s1_shrine_shell.glb')).toBe('/models/s1_shrine_shell.glb');
  });
  it.each(['https://evil.example/x.glb', '//evil.example/x.glb', '/models/../secret.glb', '/models/a/b.glb', 'data:model/gltf-binary;base64,AA', 'blob:http://x/1', '/models/x.js', '', null])(
    'refuses %s',
    (uri) => expect(safeShellUri(uri)).toBeUndefined(),
  );
});
