"use client";
import { motion } from "motion/react";

/** Animated circular ATS score (0–100). */
export function ScoreRing({ score, size = 96, label = "ATS" }: { score: number; size?: number; label?: string }) {
  const stroke = Math.max(6, size / 12);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, score));

  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }} role="img" aria-label={`${label} score ${clamped} out of 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--brand-solid)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (clamped / 100) * c }}
          transition={{ duration: 1, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute text-center leading-none">
        <div className="font-semibold tabular-nums" style={{ fontSize: size / 3.6 }}>{clamped}</div>
        <div className="mt-0.5 text-[10px] uppercase tracking-wider text-muted">{label}</div>
      </div>
    </div>
  );
}
