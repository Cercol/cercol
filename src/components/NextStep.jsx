/**
 * NextStep — the house shape for "what to do now" on a results page.
 *
 * A page gets ONE primary step (accent bar, a filled button) and any number
 * of secondary ones (a quiet tile with a text link), laid out with
 * NextStepGrid. By 2026-12-16 the ten-item results page had four of these
 * stacked, each with its own filled button, in two different shapes: every
 * one was added alone, for its own number, and none of them led.
 *
 * Props:
 *   icon      — icon component from MoonIcons
 *   label     — small eyebrow above the heading
 *   heading   — what the reader gets
 *   body      — one or two sentences
 *   cta       — button text
 *   onClick   — button handler
 *   secondary — render as a quiet tile
 */
import { Card, Button, SectionLabel } from './ui'
import { ArrowRightIcon } from './MoonIcons'

export default function NextStep({ icon: Icon, label, heading, body, cta, onClick, secondary = false }) {
  if (secondary) {
    return (
      <Card className="p-4 h-full flex flex-col">
        <div className="flex items-center gap-2 mb-2">
          <Icon size={16} className="text-[var(--mm-color-blue)] shrink-0" />
          <SectionLabel color="gray">{label}</SectionLabel>
        </div>
        <h3 className="font-bold text-gray-900 mb-1">{heading}</h3>
        <p className="text-sm text-gray-500 leading-relaxed mb-3 flex-1">{body}</p>
        <Button variant="ghost" size="sm" onClick={onClick} className="self-start gap-1 -ml-3">
          {cta}<ArrowRightIcon size={12} />
        </Button>
      </Card>
    )
  }
  return (
    <Card accent="blue" className="p-5 sm:p-6 shadow-sm">
      <div className="flex items-start gap-3">
        <Icon size={22} className="text-[var(--mm-color-blue)] shrink-0 mt-0.5" />
        <div className="flex-1">
          <SectionLabel color="blue" className="mb-1">{label}</SectionLabel>
          <h3 className="font-bold text-gray-900 mb-1">{heading}</h3>
          <p className="text-sm text-gray-500 leading-relaxed mb-4">{body}</p>
          <Button variant="primary" onClick={onClick} className="shadow-sm">{cta}</Button>
        </div>
      </div>
    </Card>
  )
}

/** The secondary steps of a page, side by side from tablet width up. */
export function NextStepGrid({ children }) {
  const n = [children].flat().filter(Boolean).length
  if (!n) return null
  return (
    <div className={`grid gap-4 ${n >= 3 ? 'sm:grid-cols-3' : n === 2 ? 'sm:grid-cols-2' : ''}`}>
      {children}
    </div>
  )
}
