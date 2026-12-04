import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  AnimatePresence,
  LayoutGroup,
  useSpring,
  useMotionValue,
  useInView,
  animate,
  useReducedMotion,
  type Variants,
  type HTMLMotionProps
} from 'framer-motion';
import {
  formatAnimatedNumber,
  clampRatio,
  computeSemicircleKnobPosition
} from './motionHelpers';

export {
  motion,
  AnimatePresence,
  LayoutGroup,
  useSpring,
  useMotionValue,
  useInView,
  animate,
  useReducedMotion,
  formatAnimatedNumber,
  clampRatio,
  computeSemicircleKnobPosition
};

/* ============================================================================
   1. SHARED SPRING & TRANSITION PRESETS (Section 2 & 3)
   ============================================================================ */

export const DOCK_ACTIVE_SPRING = {
  type: 'spring' as const,
  stiffness: 500,
  damping: 35
};

export const CARD_ENTER_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 26
};

export const CARD_HOVER_SPRING = {
  type: 'spring' as const,
  stiffness: 400,
  damping: 25
};

export const DETAIL_PANEL_SPRING = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30
};

export const TOGGLE_KNOB_SPRING = {
  type: 'spring' as const,
  stiffness: 700,
  damping: 30
};

export const MODAL_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 28
};

export const REDUCED_FADE = {
  duration: 0.15,
  ease: 'easeOut' as const
};

/* ============================================================================
   2. REUSABLE VARIANTS (Respecting prefers-reduced-motion)
   ============================================================================ */

/**
 * 3.1 FIRST LOAD (app open):
 * Whole screen starts dark and blurred; glass window fades in:
 * opacity 0->1, filter blur(12px)->blur(0), scale 0.98->1, 600ms ease [0.22,1,0.36,1].
 */
export function getGlassWindowVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: {
      opacity: 0,
      filter: 'blur(12px)',
      scale: 0.98
    },
    visible: {
      opacity: 1,
      filter: 'blur(0px)',
      scale: 1,
      transition: {
        duration: 0.6,
        ease: [0.22, 1, 0.36, 1]
      }
    }
  };
}

/**
 * 3.1 & 3.2 PAGE CONTENT & CARD STAGGER:
 * Stagger 0.06s between children, delayChildren 0.15s.
 * Exit: opacity->0, y->-8, blur 6px in 180ms.
 */
export function getPageStaggerVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE },
      exit: { opacity: 0, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.06,
        delayChildren: 0.15
      }
    },
    exit: {
      opacity: 0,
      y: -8,
      filter: 'blur(6px)',
      transition: {
        duration: 0.18,
        ease: 'easeInOut'
      }
    }
  };
}

/**
 * 3.1 INDIVIDUAL CARD VARIANT:
 * opacity 0->1, y 24->0, filter blur(8px)->0, scale 0.97->1, spring {stiffness:260, damping:26}
 */
export function getCardItemVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: {
      opacity: 0,
      y: 24,
      filter: 'blur(8px)',
      scale: 0.97
    },
    visible: {
      opacity: 1,
      y: 0,
      filter: 'blur(0px)',
      scale: 1,
      transition: CARD_ENTER_SPRING
    }
  };
}

/**
 * 3.6 TABLE & LIST ROWS:
 * Rows stagger in: opacity 0->1, x -12->0, 0.04s stagger.
 */
export function getListContainerVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.04
      }
    }
  };
}

export function getListRowVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE },
      exit: { opacity: 0, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: { opacity: 0, x: -12 },
    visible: {
      opacity: 1,
      x: 0,
      transition: { duration: 0.22, ease: 'easeOut' }
    },
    exit: {
      opacity: 0,
      x: 12,
      transition: { duration: 0.15 }
    }
  };
}

/**
 * 3.7 DETAIL PANEL (right side, solid WHITE card):
 * Slides in from the right: x 40->0, opacity 0->1, spring {stiffness:300, damping:30}
 */
export function getDetailPanelVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE },
      exit: { opacity: 0, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: { opacity: 0, x: 40 },
    visible: {
      opacity: 1,
      x: 0,
      transition: DETAIL_PANEL_SPRING
    },
    exit: {
      opacity: 0,
      x: 40,
      transition: { duration: 0.18, ease: 'easeIn' }
    }
  };
}

/**
 * 3.10 CHAT / MESSAGE BUBBLES:
 * opacity 0->1, y 10->0, scale 0.96->1, staggered 0.08s
 */
export function getChatListVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE }
    };
  }
  return {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.08
      }
    }
  };
}

export function getChatBubbleVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE },
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_FADE }
    };
  }
  const enterState = {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring' as const, stiffness: 360, damping: 28 }
  };
  return {
    hidden: { opacity: 0, y: 10, scale: 0.96 },
    visible: enterState,
    initial: { opacity: 0, y: 10, scale: 0.96 },
    animate: enterState
  };
}

/**
 * 4. MODALS & DRAWERS:
 * Modal enters with scale 0.95->1, opacity, y 10->0 (spring); exits in reverse.
 */
export function getModalVariants(reduced: boolean | null): Variants {
  if (reduced) {
    return {
      hidden: { opacity: 0 },
      visible: { opacity: 1, transition: REDUCED_FADE },
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: REDUCED_FADE },
      exit: { opacity: 0, transition: REDUCED_FADE }
    };
  }
  const hiddenState = { opacity: 0, scale: 0.95, y: 10 };
  const visibleState = {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: MODAL_SPRING
  };
  return {
    hidden: hiddenState,
    visible: visibleState,
    initial: hiddenState,
    animate: visibleState,
    exit: {
      opacity: 0,
      scale: 0.95,
      y: 10,
      transition: { duration: 0.16, ease: 'easeIn' }
    }
  };
}

/* ============================================================================
   3. REUSABLE GLASS & MOTION COMPONENTS
   ============================================================================ */

export interface GlassCardProps extends HTMLMotionProps<'div'> {
  variant?: 'default' | 'greenHero' | 'whiteDetail';
  clickable?: boolean;
  noPadding?: boolean;
  children: React.ReactNode;
}

/**
 * 1 & 3.8 GLASS CARD:
 * rounded-2xl, bg-slate-800/70, backdrop-blur-xl, border border-white/10, p-6.
 * whileHover={{ y: -5 }} with spring {stiffness:400, damping:25}, border brightens to white/20, shadow deepens.
 * whileTap scale 0.98 for clickable cards.
 */
export const GlassCard = React.forwardRef<HTMLDivElement, GlassCardProps>(
  (
    {
      variant = 'default',
      clickable = false,
      noPadding = false,
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    const reduced = useReducedMotion();
    const itemVariants = getCardItemVariants(reduced);

    const baseClasses =
      variant === 'greenHero'
        ? 'hero-gradient-card rounded-2xl bg-gradient-to-br from-[#14B8A6] to-[#0EA5E9] text-white border border-cyan-300/30 shadow-xl hover:border-cyan-300/50'
        : variant === 'whiteDetail'
        ? 'detail-panel-card rounded-2xl bg-white text-slate-900 border border-slate-200 shadow-lg dark:shadow-2xl'
        : 'glass-card rounded-2xl bg-white/80 dark:bg-slate-800/70 backdrop-blur-xl border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 shadow-sm dark:shadow-lg hover:border-blue-300 dark:hover:border-cyan-400/30 hover:shadow-md dark:hover:shadow-2xl';

    const paddingClass = noPadding ? '' : 'p-6';

    return (
      <motion.div
        ref={ref}
        variants={itemVariants}
        whileHover={
          reduced
            ? undefined
            : {
                y: -5,
                transition: CARD_HOVER_SPRING
              }
        }
        whileTap={
          clickable && !reduced
            ? {
                scale: 0.98,
                transition: CARD_HOVER_SPRING
              }
            : undefined
        }
        className={`will-change-transform transition-[border-color,box-shadow] duration-200 ${baseClasses} ${paddingClass} ${
          clickable ? 'cursor-pointer' : ''
        } ${className}`}
        {...rest}
      >
        {children}
      </motion.div>
    );
  }
);
GlassCard.displayName = 'GlassCard';

/**
 * 3.3 NUMBERS COUNT UP:
 * Every KPI/stat number animates from 0 (or previous value) to its final value over 1.2s, easeOut,
 * via a reusable <AnimatedNumber value prefix suffix decimals compactK /> using framer-motion animate().
 */
export interface AnimatedNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  compactK?: boolean;
  className?: string;
  unitClassName?: string;
}

export const AnimatedNumber: React.FC<AnimatedNumberProps> = ({
  value,
  prefix = '',
  suffix = '',
  decimals = 0,
  compactK = false,
  className = '',
  unitClassName = 'text-lg font-medium text-slate-300 ml-0.5'
}) => {
  const reduced = useReducedMotion();
  const prevValueRef = useRef<number>(0);
  const [displayValue, setDisplayValue] = useState<number>(reduced ? value : 0);

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0;
    if (reduced) {
      setDisplayValue(target);
      prevValueRef.current = target;
      return;
    }

    const from = prevValueRef.current;
    const controls = animate(from, target, {
      duration: 1.2,
      ease: 'easeOut',
      onUpdate: latest => {
        setDisplayValue(latest);
      },
      onComplete: () => {
        prevValueRef.current = target;
      }
    });

    return () => {
      controls.stop();
      prevValueRef.current = target;
    };
  }, [value, reduced]);

  const formattedCore = formatAnimatedNumber(displayValue, {
    prefix,
    suffix: '',
    decimals,
    compactK
  });

  return (
    <span className={`tabular-nums tracking-tight ${className}`}>
      {formattedCore}
      {suffix && <span className={unitClassName}>{suffix}</span>}
    </span>
  );
};

/**
 * 1. STATUS PILLS:
 * Tiny rounded-full, 20% tinted bg + the -300 shade text + small dot.
 */
export interface StatusPillProps {
  tone?: 'blue' | 'green' | 'pink' | 'amber' | 'neutral' | 'cyan' | 'violet';
  label: React.ReactNode;
  pulseDot?: boolean;
  className?: string;
}

export const StatusPill: React.FC<StatusPillProps> = ({
  tone = 'blue',
  label,
  pulseDot = false,
  className = ''
}) => {
  const toneStyles: Record<NonNullable<StatusPillProps['tone']>, { pill: string; dot: string }> = {
    blue: {
      pill: 'bg-blue-100 text-blue-700 border border-blue-200 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-400/30',
      dot: 'bg-[#2563EB] dark:bg-[#3B82F6]'
    },
    cyan: {
      pill: 'bg-cyan-100 text-cyan-700 border border-cyan-200 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-400/30',
      dot: 'bg-[#0891B2] dark:bg-[#22D3EE]'
    },
    green: {
      pill: 'bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-400/30',
      dot: 'bg-[#059669] dark:bg-[#34D399]'
    },
    pink: {
      pill: 'bg-red-100 text-red-700 border border-red-200 dark:bg-red-500/20 dark:text-red-300 dark:border-red-400/30',
      dot: 'bg-[#DC2626] dark:bg-[#F87171]'
    },
    amber: {
      pill: 'bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-400/30',
      dot: 'bg-[#D97706] dark:bg-[#FBBF24]'
    },
    violet: {
      pill: 'bg-violet-100 text-violet-700 border border-violet-200 dark:bg-violet-500/20 dark:text-violet-300 dark:border-violet-400/30',
      dot: 'bg-[#7C3AED] dark:bg-[#A78BFA]'
    },
    neutral: {
      pill: 'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-500/20 dark:text-slate-300 dark:border-slate-400/30',
      dot: 'bg-slate-500 dark:bg-slate-300'
    }
  };

  const style = toneStyles[tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 ${style.pill} ${className}`}
    >
      <motion.span
        animate={
          pulseDot
            ? {
                scale: [1, 1.3, 1],
                opacity: [1, 0.4, 1]
              }
            : undefined
        }
        transition={
          pulseDot
            ? {
                duration: 2,
                repeat: Infinity,
                ease: 'easeInOut'
              }
            : undefined
        }
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`}
      />
      <span>{label}</span>
    </span>
  );
};

/**
 * 3.11 LIVE BADGE + SOFTLY GLOWING GREEN ORB:
 * A "LIVE" badge with a red dot that blinks (opacity 1->0.3 loop 1.2s),
 * and a softly glowing green orb (box-shadow pulse).
 */
export const LiveBadge: React.FC<{ label?: string; showGreenOrb?: boolean }> = ({
  label = 'LIVE',
  showGreenOrb = false
}) => {
  const reduced = useReducedMotion();
  return (
    <span className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-white/10 text-[10px] font-semibold tracking-wider text-slate-900 dark:text-slate-100 uppercase shadow-2xs dark:shadow-none">
      <motion.span
        animate={reduced ? undefined : { opacity: [1, 0.3, 1] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        className="w-1.5 h-1.5 rounded-full bg-[var(--accent-danger)]"
      />
      <span>{label}</span>
      {showGreenOrb && (
        <motion.span
          animate={
            reduced
              ? undefined
              : {
                  scale: [1, 1.15, 1],
                  opacity: [0.85, 1, 0.85]
                }
          }
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          className="w-2 h-2 rounded-full bg-[var(--accent-success)] shadow-[0_0_10px_var(--accent-success)]"
        />
      )}
    </span>
  );
};

/**
 * 3.11 SPARKLINE:
 * Sparkline next to a revenue figure draws in (pathLength 0->1, 1s).
 */
export const AnimatedSparkline: React.FC<{
  points?: number[];
  color?: string;
  width?: number;
  height?: number;
}> = ({
  points = [18, 28, 22, 36, 31, 48, 44, 62],
  color = 'var(--accent-success)',
  width = 84,
  height = 28
}) => {
  const reduced = useReducedMotion();
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;

  const d = points
    .map((pt, idx) => {
      const x = (idx / Math.max(1, points.length - 1)) * (width - 6) + 3;
      const y = height - 4 - ((pt - min) / range) * (height - 8);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible shrink-0"
      aria-hidden="true"
    >
      <motion.path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: reduced ? 1 : 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: reduced ? 0.15 : 1, ease: 'easeOut' }}
      />
    </svg>
  );
};

/**
 * 3.4 SEMICIRCULAR GAUGE:
 * Semicircular gauge (for main KPI, e.g. "Today's attainment" / "Appointments completed"):
 * SVG arc with gradient stroke (#3B82F6 -> #22D3EE -> #34D399).
 * Arc draws via pathLength 0->value over 1.4s easeOut, a white knob with blue border rides the tip of the arc,
 * number in centre counts up in sync. Small "Target" label at the top, min/max labels at the ends.
 */
export interface SemicircleGaugeProps {
  value: number;
  max?: number;
  label?: string;
  targetLabel?: string;
  minLabel?: string;
  maxLabel?: string;
  suffix?: string;
}

export const SemicircleGauge: React.FC<SemicircleGaugeProps> = ({
  value,
  max = 100,
  label = 'Attainment',
  targetLabel = 'Target',
  minLabel = '0%',
  maxLabel = '100%',
  suffix = '%'
}) => {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const ratio = clampRatio(value, max);
  const [animRatio, setAnimRatio] = useState<number>(reduced ? ratio : 0);

  useEffect(() => {
    if (!isInView) return;
    if (reduced) {
      setAnimRatio(ratio);
      return;
    }
    const controls = animate(0, ratio, {
      duration: 1.4,
      ease: 'easeOut',
      onUpdate: latest => setAnimRatio(latest)
    });
    return () => controls.stop();
  }, [ratio, isInView, reduced]);

  const cx = 110;
  const cy = 104;
  const r = 82;
  const arcPath = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;
  const knob = computeSemicircleKnobPosition(animRatio, cx, cy, r);
  const gradId = React.useId();

  return (
    <div ref={ref} className="relative flex flex-col items-center select-none">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1 tracking-wide">
        {targetLabel}
      </div>
      <div className="relative w-[220px] h-[126px]">
        <svg viewBox="0 0 220 126" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--accent-primary)" />
              <stop offset="50%" stopColor="var(--accent-secondary)" />
              <stop offset="100%" stopColor="var(--accent-success)" />
            </linearGradient>
          </defs>

          {/* Background track */}
          <path
            d={arcPath}
            fill="none"
            stroke="var(--gauge-track)"
            strokeWidth={12}
            strokeLinecap="round"
          />

          {/* Foreground animated gradient arc */}
          <motion.path
            d={arcPath}
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth={12}
            strokeLinecap="round"
            initial={{ pathLength: reduced ? ratio : 0 }}
            animate={{ pathLength: isInView ? ratio : 0 }}
            transition={{ duration: reduced ? 0.15 : 1.4, ease: 'easeOut' }}
          />

          {/* Top target tick mark */}
          <line
            x1={cx}
            y1={cy - r - 9}
            x2={cx}
            y2={cy - r + 5}
            stroke="var(--gauge-tick)"
            strokeWidth={1.5}
            strokeLinecap="round"
          />

          {/* White knob with primary blue border riding the tip of the arc */}
          <circle
            cx={knob.x}
            cy={knob.y}
            r={7}
            fill="#FFFFFF"
            stroke="var(--accent-primary)"
            strokeWidth={3.5}
          />
        </svg>

        {/* Center KPI value */}
        <div className="absolute inset-x-0 bottom-3 flex flex-col items-center justify-end pointer-events-none">
          <div className="text-4xl font-semibold text-slate-900 dark:text-slate-100 tracking-tight leading-none">
            <AnimatedNumber
              value={Math.round(ratio * 100)}
              suffix={suffix}
              unitClassName="text-lg font-medium text-slate-700 dark:text-slate-300 ml-0.5"
            />
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">{label}</span>
        </div>
      </div>

      {/* Min / Max labels at the ends */}
      <div className="w-[196px] flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 -mt-1">
        <span>{minLabel}</span>
        <span>{maxLabel}</span>
      </div>
    </div>
  );
};

/**
 * 3.4 CIRCULAR PROGRESS RINGS:
 * Circular progress rings (on profile/staff/patient cards):
 * stroke draws via pathLength 0->value in 1.2s, ring colour per card (blue, cyan, violet),
 * centre % counts up in sync. Start when the card enters viewport (useInView, once:true).
 */
export interface ProgressRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  tone?: 'pink' | 'blue' | 'green' | 'amber' | 'cyan' | 'violet';
  suffix?: string;
  sublabel?: string;
}

export const ProgressRing: React.FC<ProgressRingProps> = ({
  value,
  max = 100,
  size = 88,
  strokeWidth = 8,
  tone = 'blue',
  suffix = '%',
  sublabel
}) => {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const ratio = clampRatio(value, max);

  const colorMap: Record<NonNullable<ProgressRingProps['tone']>, string> = {
    blue: 'var(--accent-primary)',
    cyan: 'var(--accent-secondary)',
    green: 'var(--accent-secondary)',
    violet: 'var(--accent-highlight)',
    pink: 'var(--accent-highlight)',
    amber: 'var(--accent-warning)'
  };
  const strokeColor = colorMap[tone];

  const center = size / 2;
  const radius = center - strokeWidth;

  return (
    <div
      ref={ref}
      style={{ width: size, height: size }}
      className="relative inline-flex items-center justify-center shrink-0 select-none"
    >
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--gauge-track)"
          strokeWidth={strokeWidth}
        />
        <motion.circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          initial={{ pathLength: reduced ? ratio : 0 }}
          animate={{ pathLength: isInView ? ratio : 0 }}
          transition={{ duration: reduced ? 0.15 : 1.2, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-semibold text-slate-900 dark:text-slate-100 leading-none">
          {isInView ? (
            <AnimatedNumber
              value={Math.round(ratio * 100)}
              suffix={suffix}
              unitClassName="text-xs font-medium text-slate-700 dark:text-slate-300 ml-0.5"
            />
          ) : (
            `0${suffix}`
          )}
        </span>
        {sublabel && <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{sublabel}</span>}
      </div>
    </div>
  );
};

/**
 * 3.5 BARS / LEADERBOARD / PROGRESS:
 * Horizontal bars grow from the left: scaleX 0->value, transform-origin left,
 * 0.9s easeOut, staggered 0.1s per row, coloured per row,
 * with rounded ends on a faint slate track.
 */
export interface AnimatedBarProps {
  value: number;
  max?: number;
  index?: number;
  tone?: 'green' | 'blue' | 'pink' | 'amber' | 'cyan' | 'violet';
  label?: React.ReactNode;
  rightLabel?: React.ReactNode;
  heightClass?: string;
}

export const AnimatedBar: React.FC<AnimatedBarProps> = ({
  value,
  max = 100,
  index = 0,
  tone = 'blue',
  label,
  rightLabel,
  heightClass = 'h-2'
}) => {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });
  const ratio = clampRatio(value, max);

  const barColors: Record<NonNullable<AnimatedBarProps['tone']>, string> = {
    green: 'bg-[var(--accent-success)]',
    blue: 'bg-[var(--accent-primary)]',
    cyan: 'bg-[var(--accent-secondary)]',
    pink: 'bg-[var(--accent-highlight)]',
    violet: 'bg-[var(--accent-highlight)]',
    amber: 'bg-[var(--accent-warning)]'
  };

  return (
    <div ref={ref} className="w-full space-y-1.5">
      {(label || rightLabel) && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-slate-900 dark:text-slate-100 font-medium truncate">{label}</span>
          <span className="text-slate-700 dark:text-slate-300 tabular-nums shrink-0 ml-2">{rightLabel}</span>
        </div>
      )}
      <div className={`w-full ${heightClass} rounded-full bg-slate-200 dark:bg-slate-700/60 overflow-hidden`}>
        <motion.div
          initial={{ scaleX: reduced ? ratio : 0 }}
          animate={{ scaleX: isInView ? ratio : 0 }}
          transition={{
            duration: reduced ? 0.15 : 0.9,
            delay: reduced ? 0 : index * 0.1,
            ease: 'easeOut'
          }}
          style={{ transformOrigin: 'left' }}
          className={`h-full w-full rounded-full will-change-transform ${barColors[tone]}`}
        />
      </div>
    </div>
  );
};

/**
 * 3.9 TOGGLES & CONTROLS:
 * iOS-style toggles: knob slides with layout spring {stiffness:700, damping:30};
 * track colour cross-fades grey->primary blue with soft glow shadow.
 */
export interface IOSToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  activeColor?: 'blue' | 'green';
  label?: string;
  disabled?: boolean;
}

export const IOSToggle: React.FC<IOSToggleProps> = ({
  checked,
  onChange,
  activeColor = 'blue',
  label,
  disabled = false
}) => {
  const activeBg =
    activeColor === 'green'
      ? 'bg-[var(--accent-primary)] border-[var(--accent-secondary)]/50 shadow-[0_0_14px_var(--accent-primary-glow)]'
      : 'bg-[var(--accent-primary)] border-[var(--accent-primary)] shadow-[0_0_14px_var(--accent-primary-glow)]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => !disabled && onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 border transition-colors duration-200 cursor-pointer disabled:opacity-50 ${
        checked ? activeBg : 'bg-slate-200 dark:bg-slate-700/80 border-slate-300 dark:border-slate-600'
      } ${checked ? 'justify-end' : 'justify-start'}`}
    >
      <motion.span
        layout
        transition={TOGGLE_KNOB_SPRING}
        className="h-4.5 w-4.5 rounded-full bg-white shadow-md pointer-events-none"
      />
    </button>
  );
};

/**
 * 3.9 VERTICAL SLIDER:
 * Vertical slider (like volume) with a white knob that animates to its value on mount.
 */
export interface VerticalGlassSliderProps {
  value: number; // 0..100
  onChange?: (val: number) => void;
  label?: string;
}

export const VerticalGlassSlider: React.FC<VerticalGlassSliderProps> = ({
  value,
  onChange,
  label = 'Intensity'
}) => {
  const reduced = useReducedMotion();
  const ratio = clampRatio(value, 100);

  return (
    <div className="flex flex-col items-center gap-2 select-none">
      <div
        onClick={e => {
          if (!onChange) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const clickRatio = 1 - (e.clientY - rect.top) / rect.height;
          onChange(Math.round(Math.min(100, Math.max(0, clickRatio * 100))));
        }}
        className="relative w-8 h-28 rounded-full bg-slate-100 dark:bg-slate-900/70 border border-slate-300 dark:border-slate-600 p-1 flex flex-col justify-end overflow-hidden cursor-pointer"
        role="slider"
        aria-label={label}
        aria-valuenow={Math.round(ratio * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <motion.div
          initial={{ scaleY: reduced ? ratio : 0 }}
          animate={{ scaleY: ratio }}
          transition={{ duration: reduced ? 0.15 : 0.8, ease: 'easeOut' }}
          style={{ transformOrigin: 'bottom' }}
          className="w-full h-full rounded-full bg-gradient-to-t from-[var(--accent-primary)] to-[var(--accent-secondary)]"
        />
        <motion.div
          initial={{ y: reduced ? -(ratio * 76) : 0 }}
          animate={{ y: -(ratio * 76) }}
          transition={TOGGLE_KNOB_SPRING}
          className="absolute bottom-1.5 left-1.5 right-1.5 h-5 rounded-full bg-white shadow-md pointer-events-none"
        />
      </div>
      {label && <span className="text-[10px] text-slate-500 dark:text-slate-400">{label}</span>}
    </div>
  );
};

/**
 * 3.6 FILTER TABS WITH SLIDING WHITE PILL:
 * Active tab gets a white pill background that slides between tabs via layoutId ("filter-pill").
 */
export interface FilterTabsProps<T extends string> {
  tabs: { id: T; label: string; count?: number }[];
  activeTab: T;
  onChange: (id: T) => void;
  layoutGroupId?: string;
}

export function GlassFilterTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  layoutGroupId = 'default-filter'
}: FilterTabsProps<T>) {
  return (
    <div className="inline-flex items-center gap-1 p-1 rounded-full bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700">
      {tabs.map(tab => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isActive
                ? 'text-slate-900 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={`filter-pill-${layoutGroupId}`}
                transition={DOCK_ACTIVE_SPRING}
                className="absolute inset-0 rounded-full bg-white shadow-sm"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`text-[10px] tabular-nums ${
                    isActive ? 'text-slate-600' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * 3.11 GLASS SKELETON SHIMMER:
 * Skeleton states: glass shimmer (gradient sweep left->right, 1.4s infinite) instead of spinners.
 */
export const GlassSkeleton: React.FC<{ className?: string }> = ({
  className = 'h-24 w-full rounded-2xl'
}) => {
  return <div className={`glass-shimmer ${className}`} />;
};
