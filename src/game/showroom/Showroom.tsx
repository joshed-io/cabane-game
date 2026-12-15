import { useLayoutEffect, useMemo } from 'react';
import { useGLTF, useTexture } from '@react-three/drei';
import { useLoader } from '@react-three/fiber';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EquirectangularReflectionMapping, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { Prop } from '../../world/layout';
import type { SurfaceMesh } from '../Scene';
import { Inside, shadowsStale } from '../rooms';
import { game } from '../store';
import benchUrl from './bench.glb?url';
import studio from './studio.hdr?url';
import wood from './oak-color.webp';
import grain from './oak-normal.webp';
import finish from './oak-rough.webp';
import plaster from './plaster-color.webp';
import relief from './plaster-normal.webp';
import matte from './plaster-rough.webp';

// Start the independent reads together when the player first requests the comparison.
const maps = [wood, grain, finish, plaster, relief, matte];
useGLTF.preload(benchUrl, false);
useTexture.preload(maps);
useLoader.preload(HDRLoader, studio);

export default function Showroom({ meshes, bench }: { meshes: SurfaceMesh[]; bench?: Prop }) {
  const { scene } = useGLTF(benchUrl, false);
  const envMap = useLoader(HDRLoader, studio);
  const textures = useTexture(maps);
  const model = useMemo(() => {
    envMap.mapping = EquirectangularReflectionMapping;
    textures[0].colorSpace = textures[3].colorSpace = SRGBColorSpace;
    const instance = scene.clone();
    instance.traverse(o => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) {
        o.castShadow = o.receiveShadow = true;
        o.material.envMap = envMap;
        o.material.envMapIntensity = 0.45;
      }
    });
    return instance;
  }, [scene, envMap, textures]);
  useLayoutEffect(() => {
    shadowsStale.pending = true;
    game.set({ showroom: 'ready' });
    return () => { shadowsStale.pending = true; };
  }, []);
  return (
    <>
      {meshes.map(m => {
        const i = m.kind === 'floor' ? 0 : 3;
        return (
          <mesh key={m.key} geometry={m.geometry} castShadow receiveShadow>
            {m.kind === 'ceiling' ? <meshLambertMaterial map={m.map} /> :
              <meshStandardMaterial map={textures[i]} normalMap={textures[i+1]} roughnessMap={textures[i+2]}
                envMap={envMap} envMapIntensity={0.45} />}
          </mesh>
        );
      })}
      {bench && (
        <Inside>
          <group userData={{ widgetId: bench.key }} position={[bench.x, bench.y, bench.z]}
            rotation={[0, bench.rotY, 0]} scale={bench.size}>
            <primitive object={model} />
          </group>
        </Inside>
      )}
    </>
  );
}
