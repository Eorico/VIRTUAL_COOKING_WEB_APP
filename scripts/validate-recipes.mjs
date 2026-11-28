/**
 * Recipe data validator.
 *
 * Run with `npm run validate`. It also runs automatically before `npm run
 * build`, so a broken recipe cannot reach a deploy.
 *
 * These are not hypothetical invariants — each one corresponds to a bug that
 * reached the client:
 *
 *   1. Four recipes shipped with no `chronologicalSteps` at all. With no
 *      sequence there is no order enforcement, no step guide, and the artwork
 *      falls back to "however many things are in the pot" — which is why
 *      clicking garlic showed beef. An earlier version of this check skipped
 *      recipes that had no sequence instead of failing them, so it reported
 *      everything green while four recipes had none. Missing is now a failure.
 *
 *   2. An ingredient absent from the sequence can be collected but never used,
 *      which silently caps the cooking score; a sequence entry that names no
 *      real ingredient can never be satisfied at all.
 *
 *   3. `frames` pairs each sequence step with its artwork. The two lists are
 *      not parallel — the art includes frames for actions that are not
 *      ingredient drops ("simmer", "cover", "roll and secure") — so the mapping
 *      is authored per recipe and has to be checked: one entry per step, in
 *      range, and never decreasing, or the cooking picture would rewind.
 *
 *   4. A referenced image that is not on disk is a broken picture in the game.
 *      This check is case-sensitive, which matters: Windows resolves
 *      `Beef.png` and `beef.png` to the same file and Vercel's Linux builders
 *      do not, so a mismatch that looks fine locally would 404 in production.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { recipes, levels } from '../src/data/recipes.ts'
import { COOKING_STEP_IMAGES } from '../src/data/cookingStepImages.ts'
import { SLICE_IMAGES } from '../src/data/sliceimages.ts'
import { allIngredients } from '../src/data/ingredients.ts'
import { GAME_ICONS } from '../src/data/gameIcons.ts'
import { toolCategories } from '../src/data/tools.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = path.join(ROOT, 'public')

const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const problems = []
const fail = (where, msg) => problems.push(`${where}: ${msg}`)

/* ── 1 & 2. Cooking sequences ─────────────────────────────────────────────── */
for (const r of recipes) {
  const where = `#${r.id} ${r.name}`
  const chrono = r.chronologicalSteps ?? []

  if (chrono.length === 0) {
    fail(where, 'has no chronologicalSteps — no order enforcement, no guide, wrong artwork')
    continue
  }

  const declared = new Set(r.ingredients.map(norm))
  const sequenced = chrono.filter(s => !s.startsWith('tool:'))

  for (const step of sequenced) {
    if (!declared.has(norm(step))) fail(where, `the sequence names "${step}", which is not one of its ingredients`)
  }
  for (const ing of r.ingredients) {
    if (!sequenced.some(s => norm(s) === norm(ing))) fail(where, `"${ing}" never appears in the sequence, so it can be collected but not used`)
  }

  const tools = new Set(r.tools ?? [])
  for (const step of chrono.filter(s => s.startsWith('tool:'))) {
    const id = step.slice(5)
    if (!tools.has(id)) fail(where, `the sequence needs tool "${id}", which the recipe does not list — the step can never be completed`)
  }

  // A second, unused copy of the ingredient order that nothing reads and that
  // therefore drifts. Kept in sync until it is removed.
  const alt = r.chronologicalIngredients
  if (alt) {
    const a = sequenced.map(norm).sort()
    const b = alt.map(norm).sort()
    if (a.length !== b.length || a.some((v, i) => v !== b[i])) {
      fail(where, 'chronologicalIngredients disagrees with chronologicalSteps')
    }
  }
}

/* ── 3. Step-to-artwork mapping ───────────────────────────────────────────── */
for (const r of recipes) {
  const where = `#${r.id} ${r.name}`
  const set = COOKING_STEP_IMAGES[r.id]
  const chrono = r.chronologicalSteps ?? []

  if (!set) { fail(where, 'has no entry in COOKING_STEP_IMAGES'); continue }
  if (!set.steps?.length) { fail(where, 'has no step artwork'); continue }

  const frames = set.frames
  if (!frames?.length) {
    fail(where, 'has no `frames` mapping, so the artwork is guessed positionally')
    continue
  }
  if (frames.length !== chrono.length) {
    fail(where, `frames has ${frames.length} entries for ${chrono.length} steps`)
  }
  frames.forEach((f, i) => {
    if (!Number.isInteger(f) || f < 0 || f >= set.steps.length) {
      fail(where, `frames[${i}] = ${f} is outside 0..${set.steps.length - 1}`)
    }
  })
  for (let i = 1; i < frames.length; i++) {
    if (frames[i] < frames[i - 1]) {
      fail(where, `frames[${i}] (${frames[i]}) is before frames[${i - 1}] (${frames[i - 1]}) — the cooking picture would run backwards`)
    }
  }
}

/* ── 4. Every frame of a recipe shares one canvas shape ───────────────────── */
/**
 * Read a PNG's pixel size straight from the IHDR chunk, so this needs no image
 * library in the build.
 */
const pngSize = file => {
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(24)
    if (fs.readSync(fd, head, 0, 24, 0) < 24) return null
    if (head.readUInt32BE(0) !== 0x89504e47) return null       // not a PNG
    return { w: head.readUInt32BE(16), h: head.readUInt32BE(20) }
  } finally { fs.closeSync(fd) }
}

for (const r of recipes) {
  const set = COOKING_STEP_IMAGES[r.id]
  if (!set) continue
  const frames = [...(set.steps ?? []), set.done, set.burntPan, set.servedGood, set.servedBurnt].filter(Boolean)
  const seen = new Map()
  for (const rel of frames) {
    const file = path.join(PUBLIC, decodeURIComponent(rel))
    if (!fs.existsSync(file)) continue        // reported by the asset check below
    const size = pngSize(file)
    if (!size) continue                       // not a PNG; nothing to compare
    const key = (size.w / size.h).toFixed(3)
    if (!seen.has(key)) seen.set(key, [])
    seen.get(key).push(`${path.basename(rel)} (${size.w}x${size.h})`)
  }
  if (seen.size > 1) {
    // The stove sizes the pot by CSS width and centres it, so frames with
    // different aspect ratios render at different heights and the cookware
    // jumps up and down the burner between steps.
    const shapes = [...seen.entries()].map(([a, f]) => `${a} (${f.length}: ${f[0]}…)`).join(' vs ')
    fail(`#${r.id} ${r.name}`, `its frames have ${seen.size} different canvas shapes, so the pan will shift between steps — ${shapes}`)
  }
}

/* ── 5. Every referenced asset exists ─────────────────────────────────────── */
const refs = new Map()
const add = (p, from) => { if (typeof p === 'string' && p.startsWith('/assets/') && !refs.has(p)) refs.set(p, from) }

Object.entries(SLICE_IMAGES).forEach(([k, m]) => Object.values(m).forEach(p => add(p, `slice "${k}"`)))
allIngredients.forEach(i => add(i.image, `ingredient "${i.name}"`))
recipes.forEach(r => add(r.image, `recipe "${r.name}"`))
levels.forEach(l => add(l.image, `level "${l.title}"`))
Object.entries(COOKING_STEP_IMAGES).forEach(([id, s]) => {
  ;(s.steps ?? []).forEach(p => add(p, `recipe ${id} step art`))
  ;[s.done, s.burntPan, s.servedGood, s.servedBurnt].forEach(p => add(p, `recipe ${id} outcome art`))
})
Object.entries(GAME_ICONS).forEach(([k, p]) => add(p, `icon "${k}"`))
toolCategories.flatMap(c => c.types).forEach(t => add(t.image, `tool "${t.name}"`))

/** Case-sensitive existence check, so a Windows-only casing slip is caught. */
const existsExact = rel => {
  const full = path.join(PUBLIC, decodeURIComponent(rel))
  if (!fs.existsSync(full)) return false
  let dir = path.dirname(full)
  let name = path.basename(full)
  while (dir.startsWith(PUBLIC)) {
    let entries
    try { entries = fs.readdirSync(dir) } catch { return false }
    if (!entries.includes(name)) return false
    name = path.basename(dir)
    dir = path.dirname(dir)
  }
  return true
}

for (const [p, from] of refs) {
  if (!existsExact(p)) fail(from, `references ${p}, which is not in public/`)
}

/* ── Report ───────────────────────────────────────────────────────────────── */
if (problems.length) {
  console.error(`\nRecipe validation FAILED — ${problems.length} problem(s):\n`)
  problems.forEach(p => console.error(`  • ${p}`))
  console.error('')
  process.exit(1)
}
console.log(`Recipe data OK — ${recipes.length} recipes, ${refs.size} asset references, no problems.`)
