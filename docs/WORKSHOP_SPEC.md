# The Temple Workshop: item-set spec v0

*The Dota-2-Workshop model, for temples. Creators upload their own original item sets; the validator checks them; the community previews them in a temple; accepted items are minted as Core assets with creator royalties.
No assets from Dota 2 or any other game, and no Steam connection. Owner: Cuserob (budgets, look) + Seshat (validator, mint). v0, 2026-12-02.*

## 1. Slots and budgets

| Slot | Anchors on the altar | Max triangles | Max texture | Max GLB size | Notes |
|---|---|---|---|---|---|
| `candle` | 3 candle points | 3,000 | 512² | 1 MB | the flame is added by the engine (point light + shader); don't model fire |
| `talisman` | 1 hanging point | 4,000 | 1024² | 2 MB | the front faces the camera at yaw 0 |
| `incense` | 1 point | 2,000 | 512² | 1 MB | the smoke is engine particles |
| `statue` | 1 central pedestal | 12,000 | 1024² | 4 MB | the god's figure; person-gods use a 2.5D portrait card instead |
| `furniture` | 2 floor points | 8,000 | 1024² | 3 MB | stools, cabinets, lanterns |
| `cloth` | the altar top | 2,000 | 1024² | 1 MB | the altar cloth; one material |

An **item set** has 2 to 6 items sharing one style (Japanese / Indian / Cyberpunk / Cosmic / Kawaii / Michaelism) and one name.

## 2. Technical rules (the validator enforces them)

1. glTF 2.0 binary (`.glb`) only; it must pass `gltf-validator` with 0 errors.
2. Units are meters, +Y up, the origin at the attachment point; real-scale (a candle is about 0.15 m).
3. PBR metallic-roughness materials; ≤ 2 materials per item; textures PNG/JPEG/KTX2, power-of-two sizes.
4. No animations, cameras, lights, skins or extensions outside `KHR_materials_*`, `KHR_texture_transform`, `KHR_mesh_quantization`, `EXT_meshopt_compression`, `KHR_draco_mesh_compression`.
5. No external URIs: everything is embedded. Size and triangle budgets per §1.
6. A thumbnail (512×512 PNG, transparent background) per item, rendered by the validator if not given.

## 3. Flow

```
upload GLB(s) + set name + style
  → validator (client-side first, Worker re-check) → report: PASS / FAIL with reasons
  → preview: the set appears on the creator's own temple
  → mint (devnet): one Core asset per item in "godsarefun Offerings", Attributes {slot, rarity: workshop, creator}, Royalties 5% → creator
  → (Eternal phase) community "blessings" = votes; curated sets get featured
```

## 4. Content rules

Your own original work only: no copied models and no assets ripped from games. Nothing hateful, sexual or mocking a real religion. The report button routes to moderation, and a reported item is hidden from public temples until reviewed.

## 5. AI forge items

Forge output follows the same slots. A 2.5D item is a cutout PNG + depth map, shown as a parallax card; a 3D item comes from Hunyuan3D-2.1 and must pass the same validator after `gltf-transform optimize`.
