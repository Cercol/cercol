/**
 * CompareCard — two results side by side: each person's role, then one pair
 * of bars per dimension, both on percent of their own instrument's scale.
 *
 * Props:
 *   a, b            — sides from utils/compare.js ({ pct, role })
 *   aLabel, bLabel  — who each side is, already translated
 *   t               — i18n translation function
 */
import { RoleIcon, DimensionIcon } from '../MoonIcons'
import { colors, DOMAIN_ICON_CLASSES } from '../../design/tokens'
import { DOMAIN_KEYS } from '../../data/domains'

function Who({ side, label, color, t }) {
  return (
    <div className="flex-1 flex flex-col items-center text-center gap-1">
      <RoleIcon role={side.role} size={72} style={{ color }} />
      <span className="text-xs font-semibold uppercase tracking-widest" style={{ color }}>
        {label}
      </span>
      <span className="text-lg font-bold" style={{ color: colors.textPrimary }}>
        {t(`roles.${side.role}.name`)}
      </span>
    </div>
  )
}

function Bar({ pct, color }) {
  return (
    <div className="relative w-full h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: colors.trackBg }}>
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  )
}

export default function CompareCard({ a, b, aLabel, bLabel, t }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex gap-4">
        <Who side={a} label={aLabel} color={colors.blue} t={t} />
        <Who side={b} label={bLabel} color={colors.red} t={t} />
      </div>
      <div className="flex flex-col gap-4">
        {DOMAIN_KEYS.map((key) => (
          <div key={key}>
            <div className="flex items-center gap-1.5 mb-1.5">
              <DimensionIcon domain={key} size={14} className={DOMAIN_ICON_CLASSES[key]} />
              <span className="text-sm font-semibold" style={{ color: colors.textPrimary }}>
                {t(`fqDomains.${key}.name`)}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <Bar pct={a.pct[key]} color={colors.blue} />
              <Bar pct={b.pct[key]} color={colors.red} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
