import { Bloom, EffectComposer, N8AO } from '@react-three/postprocessing';

// What's drawn over the finished picture when depth is on: shading where
// surfaces meet (a table leg on the floor, a frame on a wall, the corners of a
// room), and a glow around anything brighter than white, which is the lamps.
// The composer also smooths edges, so the canvas itself asks for no anti-aliasing.
// It keeps a stencil, which the sky is kept to the front door with (outside.tsx).

export default function Effects() {
  return (
    <EffectComposer multisampling={4} enableNormalPass={false} stencilBuffer>
      <N8AO aoRadius={0.9} distanceFalloff={1} intensity={5} quality="medium" halfRes color="#120a05" />
      <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.15} intensity={1.5} radius={0.85} />
    </EffectComposer>
  );
}
