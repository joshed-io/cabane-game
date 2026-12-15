# A room for comparing materials

The Library's bench room keeps its plan and light fixtures. L swaps the painted floor, walls and bench together. The ceiling stays painted. The comparison lasts for the visit. Moving or removing the sample bench still works through its ordinary place and id.

## Loading

Keep the imports in the lazy Showroom module. On first request, drei's useGLTF loads the self-contained binary glTF with the bundled Meshopt decoder. Draco is disabled. useTexture loads WebP colour, OpenGL normal and roughness maps. Only colour is sRGB. Three's HDRLoader reads the indoor light probe. Apply it to individual standard materials so it never changes the rest of the world. The room still uses its existing lamp pool. The first draw includes shader compilation and environment filtering.

The old surfaces and baked bench remain available while the module or files load and on failure. Reload to retry a cached failure. The loaders reuse decoded resources for the visit. WebP saves transfer bytes, but expands in GPU memory. Vite hashes the files under /assets for immutable browser caching and embeds two tiny maps in the module. This is small, public, versioned art, so it travels with the release like the default sounds. R2 holds private per-world uploads and consumes a slot per upload. No account or API request is needed for the room.

## Measured sizes and next steps

Decimal kB from pnpm build, before and after the change from eb68614. Walk went from 1,136.50 to 1,140.06 kB (319.50 to 320.92 gzip). The account bundle stayed at 237.43 kB (74.71 gzip). The optional module is 80.88 kB (26.70 gzip) including the two inline maps. Six other files total 663,985 bytes. Budget 745 kB cold, about 691 kB with JavaScript gzipped, excluding headers. No extra showroom requests before the toggle.

A Retro sweep of twelve views from the bench doorway with materials enabled peaked at 15 draws and 183 objects walked. The separate 30-room, 300-thing stress walk peaked at 76 and 311. Both stay within 100 and 800. These steady frames exclude the one-time loading work.

Keep the following costs separate when extending the look. These are estimates based on this room, for a visible colour pass. Shadow passes can draw casters again.

| Later change | Extra cold download at this quality | Change in draws |
| --- | ---: | --- |
| Retire another painted wood recipe for one matched surface set | 160 kB | 0 replacing the same grouped floor |
| Retire another painted wall recipe | 89 kB | 0 replacing the same grouped walls |
| Replace one box design with one single-material model | 287 kB | 0 if its whole batch disappears, otherwise +1 per visible copy until instanced |
| Add one more environment | 131 kB | 0 steady, one-time filtering work |
| Replace the sky later with a visible 1k panorama | about 1,648 kB at the source HDR size | 0 if replacing one sky draw |

Keep baked boxes and their picking ownership for the rest of the catalogue, grouped surface geometry, instanced markers, doorway culling, pooled lamps, demand rendering and the frame guard. Keep painted recipes as fallbacks. Reuse maps between rooms. Batch repeated models before expanding the catalogue and measure the busiest hall again. Keep the sky separate from room reflections.

[Asset provenance and preparation](../src/game/showroom/CREDITS.md)

Run `node scripts/showroom-check.mjs` after building. It blocks the GLB in one browser context and lets it through in another. Both must open the same bench with E, with no model request before L.
