/**
 * AssemblyView — the prep-table stage for dishes that are built before they are
 * cooked.
 *
 * Beef Morcon is pounded flat, filled and rolled on a board; no pan is involved
 * until the roll goes into hot oil. Those frames were previously shown in the
 * stove's pot slot, which is why the pot appeared to vanish the moment the beef
 * was added, and why "START HERE" pointed at the cooking stage for a step that
 * is prep. The recipe's `prepSteps` marks how many of its leading
 * `chronologicalSteps` belong here; the stove picks up after them.
 */
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, CheckCircle2 } from 'lucide-react'
import useGameStore from '../store/gameStore'
import { COOKING_STEP_IMAGES } from '../data/cookingStepImages'
import { matchesIngredient } from '../data/ingredients'
import { toolCategories } from '../data/tools'
import type { AssemblyViewProps } from '../constant/interface'

export default function AssemblyView({ onClose }: AssemblyViewProps) {
  const {
    selectedRecipe, collectedIngredients,
    assembledIngredients, addAssembledIngredient,
  } = useGameStore()

  const [warn, setWarn] = useState('')
  const flash = (m: string) => { setWarn(m); setTimeout(() => setWarn(''), 2000) }

  const allTools = toolCategories.flatMap(c => c.types)
  const prepCount = selectedRecipe?.prepSteps ?? 0
  const steps = (selectedRecipe?.chronologicalSteps ?? []).slice(0, prepCount)
  const imageSet = selectedRecipe ? COOKING_STEP_IMAGES[selectedRecipe.id] : undefined

  /** How many prep steps are already satisfied, in order. */
  const done = (() => {
    let n = 0
    for (const step of steps) {
      const key = step.startsWith('tool:') ? step : step
      if (!assembledIngredients.includes(key)) break
      n++
    }
    return n
  })()

  const complete = done >= steps.length
  const nextStep: string | undefined = steps[done]

  const label = (step: string) =>
    step.startsWith('tool:')
      ? `Use the ${allTools.find(t => t.id === step.slice(5))?.name ?? step.slice(5)}`
      : `Lay in the ${step}`

  // Once every piece is in, show the finished roll if the recipe ships one.
  const frameIndex = complete
    ? (imageSet?.frames?.[prepCount - 1] ?? 0) + 1
    : (imageSet?.frames?.[Math.max(0, done - 1)] ?? 0)
  const frame = done === 0 && !complete
    ? undefined
    : imageSet?.steps?.[Math.min(frameIndex, (imageSet?.steps?.length ?? 1) - 1)]

  const take = (step: string) => {
    if (complete) return
    if (step !== nextStep) {
      flash(`⚠ Not yet — ${label(nextStep ?? '').toLowerCase()} first.`)
      return
    }
    addAssembledIngredient(step)
  }

  const toolSteps = steps.filter(s => s.startsWith('tool:'))
  const ingredientSteps = steps.filter(s => !s.startsWith('tool:'))

  return (
    <motion.div className="asm-root gf-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="asm-bg" style={{ backgroundImage: "url('/assets/kitchen/table-bg.jpg')" }} />
      <div className="gf-scrim gf-scrim--light" />

      <div className="sv-navbar">
        <button className="g-back-btn" onClick={onClose}>
          <ChevronLeft size={20} strokeWidth={2.5} /><span>Kitchen</span>
        </button>
        <div className="sv-navbar-title">Assemble the Roll</div>
        <div className="sv-counter">{done}/{steps.length}</div>
      </div>

      <div className="asm-board">
        <AnimatePresence mode="wait">
          {frame ? (
            <motion.img key={frame} src={frame} alt="" className="asm-frame"
              initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
          ) : (
            <motion.div key="empty" className="asm-empty"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              Lay the beef on the board to begin
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="asm-controls">
        <p className="asm-hint">
          {warn ? warn
            : complete ? '✅ Rolled and secured — take it to the stove'
            : `Step ${done + 1} of ${steps.length}: ${label(nextStep ?? '')}`}
        </p>

        {toolSteps.length > 0 && (
          <div className="asm-row">
            <span className="asm-row-label">Tools:</span>
            {toolSteps.map(step => {
              const tool = allTools.find(t => t.id === step.slice(5))
              const used = assembledIngredients.includes(step)
              return (
                <motion.button key={step} className={`asm-chip ${used ? 'is-done' : ''}`}
                  onClick={() => take(step)} whileTap={{ scale: 0.92 }}>
                  {tool?.image && <img src={tool.image} alt="" />}
                  <span>{tool?.name ?? step.slice(5)}</span>
                  {used && <CheckCircle2 size={13} strokeWidth={3} />}
                </motion.button>
              )
            })}
          </div>
        )}

        <div className="asm-row">
          <span className="asm-row-label">Filling:</span>
          {ingredientSteps.map(step => {
            const ing = collectedIngredients.find(
              i => i.name === step || matchesIngredient(i.name, step))
            const used = assembledIngredients.includes(step)
            return (
              <motion.button key={step} className={`asm-chip ${used ? 'is-done' : ''}`}
                onClick={() => take(step)} whileTap={{ scale: 0.92 }}>
                {ing?.image && <img src={ing.image} alt=""
                  onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />}
                <span>{step}</span>
                {used && <CheckCircle2 size={13} strokeWidth={3} />}
              </motion.button>
            )
          })}
        </div>
      </div>
    </motion.div>
  )
}
