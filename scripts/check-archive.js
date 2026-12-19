#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const ART_DIR = path.join(ROOT, "art");
const RESEARCH_DIR = path.join(ROOT, "js", "research");

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function walkFiles(dir, baseDir = ROOT) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      results.push({
        rel: path.relative(baseDir, full).split(path.sep).join("/"),
        size: stat.size,
        ext: path.extname(entry.name).toLowerCase()
      });
    }
  }
  return results;
}

function loadBrowserScripts() {
  const sandbox = {
    console,
    Number,
    String,
    Math,
    Object,
    Array,
    Map,
    Set
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const context = vm.createContext(sandbox);

  const runFile = (relPath) => {
    const full = path.join(ROOT, relPath);
    const code = fs.readFileSync(full, "utf8");
    vm.runInContext(code, context, { filename: relPath });
  };

  runFile("js/pictures.js");
  runFile("js/seed.js");

  const researchFiles = fs.existsSync(RESEARCH_DIR)
    ? fs
        .readdirSync(RESEARCH_DIR)
        .filter((f) => f.endsWith(".js"))
        .sort()
    : [];

  for (const file of researchFiles) {
    runFile(path.join("js", "research", file));
  }

  return { window: sandbox, researchFiles };
}

function main() {
  const { window } = loadBrowserScripts();
  const art = window.MEMORY_ART;

  if (!art || typeof art.frames !== "function" || typeof art.video !== "function") {
    console.error("ERROR: window.MEMORY_ART API is missing or incomplete.");
    process.exit(1);
  }

  // Collect packs dynamically from window globals matching ARCHIVE or RESEARCH_*
  const packs = [];
  if (Array.isArray(window.ARCHIVE)) {
    packs.push({ name: "ARCHIVE (js/seed.js)", items: window.ARCHIVE });
  }
  for (const key of Object.keys(window).sort()) {
    if (key.startsWith("RESEARCH_") && Array.isArray(window[key])) {
      packs.push({ name: key, items: window[key] });
    }
  }

  const allTubes = [];
  for (const pack of packs) {
    for (const item of pack.items) {
      allTubes.push({ pack: pack.name, chip: item });
    }
  }

  const errors = [];
  const warnings = [];

  // Duplicate IDs + kind counts + id map
  const seenIds = new Map();
  const kindCounts = new Map();
  for (const { pack, chip } of allTubes) {
    const id = chip && chip.id;
    if (!id) {
      errors.push(`Tube missing id in ${pack}: ${JSON.stringify(chip)}`);
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`Duplicate id "${id}" (first in ${seenIds.get(id)}, again in ${pack})`);
    } else {
      seenIds.set(id, pack);
    }
    const kind = chip.kind || "(none)";
    kindCounts.set(kind, (kindCounts.get(kind) || 0) + 1);
  }

  // Broken `with` references
  for (const { pack, chip } of allTubes) {
    if (!Array.isArray(chip.with)) continue;
    for (const ref of chip.with) {
      if (!seenIds.has(ref)) {
        errors.push(`Broken "with" ref in ${chip.id} (${pack}): "${ref}" does not exist`);
      }
    }
  }

  // Inventory files in art/
  const diskFiles = walkFiles(ART_DIR);
  const diskMap = new Map(diskFiles.map((f) => [f.rel, f]));
  const referenced = new Set();
  const tubesWithoutArt = [];

  for (const { chip } of allTubes) {
    const frameList = art.frames(chip);
    const videoPath = art.video(chip);

    if ((!frameList || frameList.length === 0) && !videoPath) {
      tubesWithoutArt.push(chip.id);
    }

    for (const f of frameList || []) {
      referenced.add(f);
      if (!diskMap.has(f)) {
        errors.push(`Missing image for "${chip.id}": ${f}`);
      }
    }

    if (videoPath) {
      referenced.add(videoPath);
      if (!diskMap.has(videoPath)) {
        errors.push(`Missing video for "${chip.id}": ${videoPath}`);
      }
    }
  }

  if (tubesWithoutArt.length > 0) {
    warnings.push(`Tubes with no art mapped (${tubesWithoutArt.length}): ${tubesWithoutArt.join(", ")}`);
  }

  // Unreferenced files in art/
  const unreferenced = diskFiles
    .filter((f) => !referenced.has(f.rel))
    .sort((a, b) => a.rel.localeCompare(b.rel));

  // Size breakdown
  let totalBytes = 0;
  let jpgBytes = 0;
  let jpgCount = 0;
  let mp4Bytes = 0;
  let mp4Count = 0;
  let otherBytes = 0;
  let otherCount = 0;

  for (const f of diskFiles) {
    totalBytes += f.size;
    if (f.ext === ".jpg" || f.ext === ".jpeg") {
      jpgBytes += f.size;
      jpgCount += 1;
    } else if (f.ext === ".mp4") {
      mp4Bytes += f.size;
      mp4Count += 1;
    } else {
      otherBytes += f.size;
      otherCount += 1;
    }
  }

  const largest = [...diskFiles].sort((a, b) => b.size - a.size).slice(0, 10);

  // Print report
  console.log("=== Memory Room Archive Check ===\n");

  console.log(`Total tubes: ${allTubes.length}`);
  console.log("Packs:");
  for (const pack of packs) {
    console.log(`  - ${pack.name}: ${pack.items.length}`);
  }
  console.log("Kinds:");
  for (const [kind, count] of [...kindCounts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  - ${kind}: ${count}`);
  }

  console.log("\nMedia size breakdown (art/):");
  console.log(`  - Total: ${formatBytes(totalBytes)} (${diskFiles.length} files)`);
  console.log(`  - JPG:   ${formatBytes(jpgBytes)} (${jpgCount} files)`);
  console.log(`  - MP4:   ${formatBytes(mp4Bytes)} (${mp4Count} files)`);
  if (otherCount > 0) {
    console.log(`  - Other: ${formatBytes(otherBytes)} (${otherCount} files)`);
  }

  console.log("\nLargest files:");
  for (const f of largest) {
    console.log(`  - ${f.rel} (${formatBytes(f.size)})`);
  }

  if (unreferenced.length > 0) {
    const grouped = new Map();
    for (const f of unreferenced) {
      const base = path.posix.basename(f.rel);
      const dir = path.posix.dirname(f.rel);
      const key = dir === "." ? "art/" : `${dir}/`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(`${base} (${formatBytes(f.size)})`);
    }
    const unrefBytes = unreferenced.reduce((sum, f) => sum + f.size, 0);
    console.log(`\nWarnings:`);
    for (const w of warnings) {
      console.log(`  [WARN] ${w}`);
    }
    console.log(`  [WARN] Unreferenced files in art/ (${unreferenced.length} files, ${formatBytes(unrefBytes)}):`);
    for (const [dir, items] of grouped.entries()) {
      console.log(`    ${dir}`);
      for (const item of items) {
        console.log(`      - ${item}`);
      }
    }
  } else if (warnings.length > 0) {
    console.log("\nWarnings:");
    for (const w of warnings) {
      console.log(`  [WARN] ${w}`);
    }
  } else {
    console.log("\nWarnings: none");
  }

  if (errors.length > 0) {
    console.log(`\nErrors (${errors.length}):`);
    for (const e of errors) {
      console.log(`  [ERROR] ${e}`);
    }
    process.exit(1);
  }

  console.log("\nErrors: none");
  process.exit(0);
}

main();
