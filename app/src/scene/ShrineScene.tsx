import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles, Stars } from '@react-three/drei';
import type { Group, Mesh } from 'three';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import type { ShrineSceneProps, SkyWeather } from './types';

// C1 Drop-In Boundary: Cuserob replaces or enriches the inner 3D scene while
// preserving the exported `ShrineScene(props: ShrineSceneProps)` signature.

const MOOD_PALETTE: Record<
  SkyWeather['mood'],
  { aura: string; skyTint: string; ember: string; keyLight: string }
> = {
  calm: {
    aura: '#7dd3fc',
    skyTint: '#131d33',
    ember: '#bae6fd',
    keyLight: '#93c5fd',
  },
  aurora: {
    aura: '#f5b963',
    skyTint: '#1b1132',
    ember: '#ffd584',
    keyLight: '#ffb347',
  },
  ember: {
    aura: '#fb7185',
    skyTint: '#2b1020',
    ember: '#fda4af',
    keyLight: '#f97316',
  },
  storm: {
    aura: '#a78bfa',
    skyTint: '#151226',
    ember: '#c4b5fd',
    keyLight: '#818cf8',
  },
};

function ShrineSanctuaryMesh({ weather, lanternCount, activeEmbers = 0 }: ShrineSceneProps) {
  const auraRef = useRef<Mesh>(null);
  const rigRef = useRef<Group>(null);
  const palette = MOOD_PALETTE[weather.mood];

  const clampedLanterns = Math.max(0, Math.min(30, Math.floor(lanternCount)));
  const emberParticles = Math.min(180, 32 + Math.round(weather.liquidityDepth * 64) + activeEmbers * 6);

  const lanternPositions = useMemo(() => {
    const items: Array<[number, number, number]> = [];
    for (let i = 0; i < clampedLanterns; i += 1) {
      const col = i % 10;
      const row = Math.floor(i / 10);
      const x = -1.8 + col * 0.4;
      const z = 1.05 + row * 0.36;
      items.push([x, 0.14, z]);
    }
    return items;
  }, [clampedLanterns]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (auraRef.current) {
      auraRef.current.rotation.z += delta * (0.14 + Math.max(0, weather.momentum) * 0.25);
      const pulse = 1 + Math.sin(t * 2.1) * 0.035;
      const depthScale = 0.85 + weather.liquidityDepth * 0.45;
      auraRef.current.scale.setScalar(pulse * depthScale);
    }
    if (rigRef.current) {
      rigRef.current.rotation.y = state.pointer.x * 0.08;
    }
  });

  return (
    <group ref={rigRef}>
      <color attach="background" args={[palette.skyTint]} />
      <fog attach="fog" args={[palette.skyTint, 5, 16]} />

      <ambientLight intensity={0.45} color="#a79ac2" />
      <pointLight position={[0, 2.8, 1.4]} intensity={2.4} color={palette.keyLight} distance={9} />
      <directionalLight position={[-3, 5, 4]} intensity={0.55} color="#cbd5ff" />

      <Stars radius={14} depth={12} count={700} factor={2.4} fade speed={0.4} />
      <Sparkles
        count={emberParticles}
        scale={[4.5, 3.2, 2.4]}
        position={[0, 1.6, 0]}
        size={2.2}
        speed={0.35}
        color={palette.ember}
      />

      {/* Sanctuary stone floor & altar */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <circleGeometry args={[7, 48]} />
        <meshStandardMaterial color="#15101d" roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.35, 0]}>
        <boxGeometry args={[2.5, 0.7, 1.05]} />
        <meshStandardMaterial color="#2f2326" roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.75, 0]}>
        <boxGeometry args={[2.8, 0.12, 1.25]} />
        <meshStandardMaterial color="#4e3729" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.42, 0.54]}>
        <planeGeometry args={[0.78, 0.88]} />
        <meshStandardMaterial color="#7f1d2e" roughness={0.7} />
      </mesh>

      {/* Token Shrine emblem & market aura ring */}
      <Float speed={1.6} rotationIntensity={0.18} floatIntensity={0.28}>
        <group position={[0, 1.82, -0.08]}>
          <mesh>
            <octahedronGeometry args={[0.42, 0]} />
            <meshStandardMaterial
              color={palette.aura}
              emissive={palette.keyLight}
              emissiveIntensity={0.65}
              metalness={0.35}
              roughness={0.25}
            />
          </mesh>
          <mesh ref={auraRef} position={[0, 0, -0.18]}>
            <torusGeometry args={[0.88, 0.03, 16, 72]} />
            <meshBasicMaterial color={palette.aura} transparent opacity={0.78} />
          </mesh>
        </group>
      </Float>

      {/* Three primary altar candles */}
      {[-0.85, 0, 0.85].map((x, idx) => (
        <group key={x} position={[x, 0.94 + (idx % 2) * 0.04, 0.32]}>
          <mesh>
            <cylinderGeometry args={[0.055, 0.065, 0.28, 16]} />
            <meshStandardMaterial color="#f1e4c9" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.19, 0]}>
            <sphereGeometry args={[0.045, 12, 12]} />
            <meshBasicMaterial color="#ffcf70" />
          </mesh>
        </group>
      ))}

      {/* Vigil prayer lanterns lit in front of the Shrine */}
      {lanternPositions.map((pos, index) => (
        <group key={`${pos[0]}-${pos[2]}-${index}`} position={pos}>
          <mesh>
            <cylinderGeometry args={[0.04, 0.045, 0.18, 10]} />
            <meshStandardMaterial color="#f5ebd4" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.14, 0]}>
            <sphereGeometry args={[0.04, 10, 10]} />
            <meshBasicMaterial color="#ffb84d" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function ShrineScene(props: ShrineSceneProps) {
  return (
    <SceneErrorBoundary
      fallbackTitle={`${props.symbol} Token Shrine`}
      fallbackSubtitle={`Sky mood: ${props.weather.mood} · Vigil lanterns lit: ${props.lanternCount}`}
    >
      <div className="scene-viewport" aria-label={`${props.symbol} 3D Shrine Scene`}>
        <Canvas camera={{ position: [0, 1.65, 5.1], fov: 44 }} dpr={[1, 2]}>
          <ShrineSanctuaryMesh {...props} />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}
