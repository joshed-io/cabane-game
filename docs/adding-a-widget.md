# Adding a kind

1. Choose a shape. Register the name, surfaces and footprint at size one in [shared/kinds.mjs](../shared/kinds.mjs). Both doors and the guide read that definition. A new shape also needs validation in server/world/schema.mjs and corresponding client types.
2. Add a look under src/widgets/NAME/look.tsx. The registry in src/game/widgets.tsx finds it automatically. Use Interactable around the visible pieces. Box bakes solid geometry and Face carries a texture. Include all displayed fields in texture dependencies. Handle missing content and empty collections. Decor uses src/game/decor.tsx.
3. Project content in src/world/schema.ts. Keep the centre at the origin and the front toward positive z. Interactable applies position, rotation and size. Check the unit footprint against nearby objects. The server alone chooses a free spot.
4. Use the shared panel for the shape in src/ui/panels.tsx. Write through source.write with the same operation and arguments a token uses. Keep Markdown inside the sanitized renderer.
5. Give new shapes sample content in src/world/samples.ts. Open the library, then run the checks in the README. Test with both writers and check the stress budget for changes to drawing.

For a words face, use `letter` in src/game/lettering.ts and draw inside the placement's derived footprint. See [written faces](world-format.md#written-faces). Leave read/edit and the common Arrange fold to the shared panel and overlay. A fixed instrument, book cover or cell can still use fitText for its label.
