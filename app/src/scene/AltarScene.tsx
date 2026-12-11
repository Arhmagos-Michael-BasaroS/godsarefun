import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles, Stars } from '@react-three/drei';
import type { Group } from 'three';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import type { AltarRelicItem, AltarSceneProps } from './types';

// C1 Drop-In Boundary: Cuserob replaces or enriches the inner My Altar 3D scene
// while preserving the exported `AltarScene(props: AltarSceneProps)` signature.

const SLOT_COLORS: Record<AltarRelicItem['slot'], string> = {
  candle: '#ffd166',
  talisman: '#f59e0b',
  incense: '#a78bfa',
  statue: '#fbbf24',
  furniture: '#fb7185',
  cloth: '#e11d48',
  relic: '#38bdf8',
};

function AltarShelfMesh({ relics }: AltarSceneProps) {
  const groupRef = useRef<Group>(null);
  const visibleRelics = relics.slice(0, 7);

  useFrame((state) => {
    if (groupRef.current) {
      groupRef.current.rotation.y = state.pointer.x * 0.1;
    }
  });

  return (
    <group ref={groupRef}>
      <color attach="background" args={['#0d0917']} />
      <fog attach="fog" args={['#0d0917', 4.5, 14]} />

      <ambientLight intensity={0.45} color="#9f8ec4" />
      <pointLight position={[0, 2.2, 1.5]} intensity={2.6} color="#ffd18c" distance={8} />

      <Stars radius={12} depth={10} count={450} factor={2} fade speed={0.3} />
      <Sparkles count={48} scale={[3.4, 2.2, 1.6]} position={[0, 1.35, 0]} size={1.8} color="#ffcf87" />

      {/* Personal wooden altar shelf */}
      <mesh position={[0, 0.7, 0]}>
        <boxGeometry args={[2.2, 0.09, 0.8]} />
        <meshStandardMaterial color="#4a2f22" roughness={0.62} />
      </mesh>
      {[-0.95, 0.95].map((x) => (
        <mesh key={x} position={[x, 0.34, 0]}>
          <boxGeometry args={[0.1, 0.68, 0.68]} />
          <meshStandardMaterial color="#3b2419" roughness={0.7} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.75, 0]}>
        <planeGeometry args={[1.85, 0.56]} />
        <meshStandardMaterial color="#234168" roughness={0.75} />
      </mesh>

      {/* Twin personal candles */}
      {[-0.92, 0.92].map((x) => (
        <group key={x} position={[x, 0.86, 0.18]}>
          <mesh>
            <cylinderGeometry args={[0.04, 0.045, 0.22, 14]} />
            <meshStandardMaterial color="#f6ecd6" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.16, 0]}>
            <sphereGeometry args={[0.036, 10, 10]} />
            <meshBasicMaterial color="#ffca68" />
          </mesh>
        </group>
      ))}

      {/* Relics placed from wallet Core NFT holdings */}
      {visibleRelics.map((relic, idx) => {
        const span = Math.max(1, visibleRelics.length - 1);
        const x = visibleRelics.length === 1 ? 0 : -0.64 + (idx / span) * 1.28;
        const color = SLOT_COLORS[relic.slot];
        return (
          <Float key={relic.id} speed={1.4 + idx * 0.1} floatIntensity={0.14}>
            <group position={[x, 0.98, 0]}>
              <mesh>
                <dodecahedronGeometry args={[0.13, 0]} />
                <meshStandardMaterial
                  color={color}
                  emissive={color}
                  emissiveIntensity={0.5}
                  metalness={0.45}
                  roughness={0.25}
                />
              </mesh>
              <mesh position={[0, -0.15, 0]}>
                <cylinderGeometry args={[0.08, 0.1, 0.07, 16]} />
                <meshStandardMaterial color="#c9a24a" metalness={0.75} roughness={0.3} />
              </mesh>
            </group>
          </Float>
        );
      })}
    </group>
  );
}

export function AltarScene(props: AltarSceneProps) {
  return (
    <SceneErrorBoundary
      fallbackTitle="My Altar Sanctuary"
      fallbackSubtitle={`Wallet: ${props.wallet} · Relics displayed: ${props.relics.length}`}
    >
      <div className="scene-viewport scene-viewport--altar" aria-label="My Altar 3D Scene">
        <Canvas camera={{ position: [0, 1.35, 3.3], fov: 44 }} dpr={[1, 2]}>
          <AltarShelfMesh {...props} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}
