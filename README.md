# Memory room

A static, zero-build interactive archive of 231 *Rick and Morty* character and story memory tubes arranged on a curved rack.

## Key Interactions

- **Browse the rack**: Drag the wall or scroll with the mouse wheel to spin the curved shelf. Each tube lights its own memory as it rotates around; the front tube displays its story and whisper preview.
- **Wear a tube (helmet visor)**: Click any tube to open it in the helmet visor view with its full story, frame sequence, looping video (when available), and linked `with` references.
- **Keyboard shortcuts**:
  - `ArrowRight` / `ArrowDown`: Next tube on the rack, or next memory frame while inside the visor.
  - `ArrowLeft` / `ArrowUp`: Previous tube on the rack, or previous memory frame while inside the visor.
  - `Escape`: Close the helmet visor.
- **Search & filters**: Use **Find a tube** to search by name/story keywords, and use the kind tabs (`All`, `Ricks`, `Mortys`, `Family`, `Others`) to narrow the rack.
- **Voices toggle**: Toggle narration audio on or off with **Voices on / Voices off**.
- **Custom tubes**: Click **File a tube** to save your own memory tube to `localStorage` (`archive.chips.v1`), where it can be browsed, edited, or exported as needed.

## Project Structure

```text
memory-room/
├── index.html              # Single-page shell and script loader
├── css/
│   └── curve.css           # Curved rack, visor, glass UI, and responsive styles
├── js/
│   ├── app.js              # Rack physics, visor reader, search/filters, audio, custom tubes
│   ├── pictures.js         # window.MEMORY_ART resolver (parts, explicitFrames, videos)
│   ├── seed.js             # window.ARCHIVE base pack (84 tubes)
│   └── research/
│       ├── early.js        # window.RESEARCH_EARLY (34 tubes)
│       ├── mid.js          # window.RESEARCH_MID (36 tubes)
│       ├── late.js         # window.RESEARCH_LATE (38 tubes)
│       └── recent.js       # window.RESEARCH_RECENT (39 tubes)
├── art/
│   ├── *.jpg               # Legacy root-level images (unreferenced)
│   └── mem/                # Tube frames ({id}.jpg, {id}-{n}.jpg) and loops ({id}.mp4)
└── scripts/
    └── check-archive.js    # Zero-dependency Node validator for data & media integrity
```

## Local Preview

Because assets are loaded relative to the page root, serve the directory over HTTP:

```bash
python3 -m http.server 8000
```

or:

```bash
npx serve .
```

Then open `http://localhost:8000` (or the port printed by `serve`).

## Validation

Run the zero-dependency archive checker (loads `js/pictures.js`, `js/seed.js`, and all `js/research/*.js` in a Node `vm` context):

```bash
node scripts/check-archive.js
```

It reports total tubes, per-pack and per-kind counts, duplicate IDs, broken `with` references, missing media files, unreferenced files in `art/`, tubes without mapped art, and media size breakdowns. It exits with code `1` on any error and `0` otherwise.

## Adding a New Tube

1. **Add the entry** to `js/seed.js` or one of the `js/research/*.js` packs:
   ```js
   {
     id: "example",
     name: "Example Name",
     short: "Example",
     kind: "Other", // "Rick" | "Morty" | "Family" | "Other"
     line: "One-line summary shown on the shelf.",
     story: "Full memory note shown in the helmet visor.",
     with: ["c137", "morty"] // Existing tube IDs
   }
   ```
2. **Add artwork** in `art/mem/`:
   - Cover image: `art/mem/{id}.jpg`
   - Additional frames: `art/mem/{id}-1.jpg`, `art/mem/{id}-2.jpg`, ...
   - Optional looping video: `art/mem/{id}.mp4`
3. **Register frame count in `js/pictures.js`**:
   - For contiguous numbering (`{id}.jpg`, `{id}-1.jpg`, ...), add `"{id}": <count>` to `parts`.
   - For non-contiguous numbering or a tube awaiting artwork, add an explicit array to `explicitFrames` (e.g. `marta: []` to avoid 404s).
   - If you added a video loop, add `{id}: root + "{id}.mp4"` to `videos`.
4. **Verify**: Run `node scripts/check-archive.js` and confirm zero errors.

## Current Media Notes

- **Asset weight**: `art/` is currently **350.5 MB** across 913 files (**310.5 MB** in 905 JPGs and **40.0 MB** in 8 MP4 loops).
- **Unreferenced legacy images**: 23 images (8.6 MB) in `art/` (7 at root) and `art/mem/` (16 legacy scene names) are not referenced by any tube. They are flagged as warnings by `scripts/check-archive.js` and have been left intact for now.
- **Missing artwork**: The `marta` tube does not yet have `art/mem/marta.jpg` on disk. It is explicitly mapped to `[]` in `js/pictures.js` to avoid guaranteed 404 requests.
- **Optimization opportunity**: Converting JPGs to WebP or AVIF and re-encoding the 8 MP4 loops (3.3–6.6 MB each) with modern codecs/bitrates could substantially reduce repository and page-load size.
