import { motion } from 'framer-motion';

export function FinancialCommandSvg() {
  return (
    <svg viewBox="0 0 64 64" className="w-12 h-12 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="finHeroBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#0ea5e9" />
        </linearGradient>
        <linearGradient id="finHeroBar" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#ecfdf5" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#finHeroBg)" />
      <motion.rect
        x="16" y="34" width="7" height="16" rx="3" fill="url(#finHeroBar)"
        animate={{ height: [14, 18, 14], y: [36, 32, 36] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.rect
        x="28" y="26" width="7" height="24" rx="3" fill="url(#finHeroBar)"
        animate={{ height: [20, 26, 20], y: [30, 24, 30] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', delay: 0.25 }}
      />
      <motion.rect
        x="40" y="18" width="7" height="32" rx="3" fill="url(#finHeroBar)"
        animate={{ height: [28, 34, 28], y: [22, 16, 22] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
      />
      <motion.circle
        cx="46" cy="14" r="4" fill="#fde047"
        animate={{ scale: [1, 1.25, 1] }}
        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
      />
    </svg>
  );
}

export function RevenueGrowthSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="revGrowth" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#059669" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#ecfdf5" stroke="#6ee7b7" strokeWidth="1.5" />
      <motion.path
        d="M9 27 L16 20 L22 23 L31 12"
        fill="none"
        stroke="url(#revGrowth)"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0.2 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.4, ease: 'easeOut' }}
      />
      <path d="M25 12 H31 V18" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PendingDuesSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#fffbeb" stroke="#fcd34d" strokeWidth="1.5" />
      <circle cx="20" cy="20" r="10" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2.2" />
      <motion.path
        d="M20 14 V20 L24 23"
        fill="none"
        stroke="#d97706"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{ rotate: [0, 8, 0] }}
        style={{ originX: '20px', originY: '20px' }}
        transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
      />
    </svg>
  );
}

export function PayrollLedgerSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#eef2ff" stroke="#a5b4fc" strokeWidth="1.5" />
      <rect x="10" y="10" width="20" height="20" rx="4" fill="#6366f1" />
      <path d="M14 16 H26 M14 20 H22 M14 24 H24" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
      <motion.circle
        cx="28" cy="28" r="5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5"
        animate={{ scale: [1, 1.15, 1] }}
        transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
      />
    </svg>
  );
}

export function RevenueChartCrestSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#eff6ff" stroke="#93c5fd" strokeWidth="1.5" />
      <path d="M8 28 Q14 16 20 21 T32 11 L32 30 L8 30 Z" fill="#3b82f6" fillOpacity="0.22" />
      <motion.path
        d="M8 28 Q14 16 20 21 T32 11"
        fill="none"
        stroke="#2563eb"
        strokeWidth="2.5"
        strokeLinecap="round"
        initial={{ pathLength: 0.3 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.5 }}
      />
    </svg>
  );
}

export function PendingQueueCrestSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#fff7ed" stroke="#fdba74" strokeWidth="1.5" />
      <motion.path
        d="M20 10 C15.5 10 13 13 13 17 V22 L10.5 25 H29.5 L27 22 V17 C27 13 24.5 10 20 10 Z"
        fill="#f97316"
        animate={{ rotate: [0, -6, 6, 0] }}
        style={{ originX: '20px', originY: '12px' }}
        transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
      />
      <circle cx="20" cy="28" r="2.2" fill="#ea580c" />
      <circle cx="28" cy="12" r="3.5" fill="#ef4444" stroke="#ffffff" strokeWidth="1.2" />
    </svg>
  );
}

export function CoreStatusCrestSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#ecfeff" stroke="#67e8f9" strokeWidth="1.5" />
      <motion.polygon
        points="20,9 31,15 20,21 9,15"
        fill="#06b6d4"
        animate={{ y: [0, -1.5, 0] }}
        transition={{ duration: 2.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <path d="M9 20 L20 26 L31 20" fill="none" stroke="#0891b2" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 25 L20 31 L31 25" fill="none" stroke="#0e7490" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ModuleGlyphSvg({ module }: { module: string }) {
  const key = module.toLowerCase();
  if (key.includes('naac')) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
        <circle cx="12" cy="10" r="6" fill="#6366f1" />
        <path d="M9 15 L7 22 L12 19 L17 22 L15 15" fill="#f59e0b" />
        <path d="M10 10 L11.5 11.5 L14.5 8.5" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (key.includes('fee')) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
        <rect x="3" y="5" width="18" height="14" rx="3" fill="#10b981" />
        <circle cx="12" cy="12" r="3" fill="#ecfdf5" />
        <path d="M6 9 H8 M16 15 H18" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (key.includes('hostel')) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
        <rect x="4" y="5" width="16" height="15" rx="2" fill="#8b5cf6" />
        <rect x="7" y="8" width="3" height="3" rx="0.5" fill="#ede9fe" />
        <rect x="14" y="8" width="3" height="3" rx="0.5" fill="#ede9fe" />
        <rect x="10" y="14" width="4" height="6" rx="0.5" fill="#ddd6fe" />
      </svg>
    );
  }
  if (key.includes('library')) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
        <rect x="4" y="5" width="4" height="14" rx="1" fill="#ec4899" />
        <rect x="10" y="4" width="4" height="15" rx="1" fill="#3b82f6" />
        <rect x="16" y="7" width="4" height="12" rx="1" fill="#f59e0b" />
      </svg>
    );
  }
  if (key.includes('store')) {
    return (
      <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
        <path d="M4 9 L12 4 L20 9 V18 L12 22 L4 18 Z" fill="#0ea5e9" />
        <path d="M4 9 L12 13 L20 9" fill="none" stroke="#e0f2fe" strokeWidth="1.6" />
        <path d="M12 13 V22" stroke="#e0f2fe" strokeWidth="1.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
      <rect x="3" y="6" width="18" height="11" rx="3" fill="#14b8a6" />
      <rect x="5" y="8" width="6" height="4" rx="1" fill="#ccfbf1" />
      <rect x="13" y="8" width="6" height="4" rx="1" fill="#ccfbf1" />
      <circle cx="7.5" cy="18" r="2" fill="#0f172a" />
      <circle cx="16.5" cy="18" r="2" fill="#0f172a" />
    </svg>
  );
}

export function QuickMetricSvg({ kind }: { kind: 'users' | 'students' | 'parents' | 'faculty' | 'staff' | 'departments' }) {
  switch (kind) {
    case 'users':
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true">
          <rect width="32" height="32" rx="10" fill="#dbeafe" />
          <circle cx="13" cy="12" r="4" fill="#2563eb" />
          <path d="M6.5 24 C6.5 20 9.5 18 13 18 C16.5 18 19.5 20 19.5 24" fill="#3b82f6" />
          <circle cx="22" cy="13" r="3" fill="#60a5fa" />
          <path d="M19 24 C19.5 21 21 19.5 23 19.5 C25 19.5 26.5 21 26.5 24" fill="#60a5fa" />
        </svg>
      );
    case 'students':
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true">
          <rect width="32" height="32" rx="10" fill="#d1fae5" />
          <polygon points="16,7 27,13 16,19 5,13" fill="#059669" />
          <path d="M10 16.5 V22 C10 23.8 12.7 25 16 25 C19.3 25 22 23.8 22 22 V16.5" fill="#10b981" />
        </svg>
      );
    case 'parents':
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true">
          <rect width="32" height="32" rx="10" fill="#ffe4e6" />
          <path d="M16 25 C16 25 7 19.5 7 13.5 C7 10.5 9.4 8.5 12 8.5 C13.8 8.5 15.2 9.4 16 10.8 C16.8 9.4 18.2 8.5 20 8.5 C22.6 8.5 25 10.5 25 13.5 C25 19.5 16 25 16 25 Z" fill="#e11d48" />
        </svg>
      );
    case 'faculty':
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true">
          <rect width="32" height="32" rx="10" fill="#ede9fe" />
          <path d="M7 9 H15 V23 H7 Z" rx="2" fill="#7c3aed" />
          <path d="M17 9 H25 V23 H17 Z" rx="2" fill="#8b5cf6" />
          <path d="M9.5 13 H12.5 M19.5 13 H22.5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'staff':
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true">
          <rect width="32" height="32" rx="10" fill="#fef3c7" />
          <path d="M16 6 L24 10 V16 C24 21 20.5 24.5 16 26 C11.5 24.5 8 21 8 16 V10 Z" fill="#d97706" />
          <path d="M12.5 16 L15 18.5 L20 13.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'departments':
      return (
        <svg viewBox="0 0 32 32" className="w-8 h-8 shrink-0" aria-hidden="true">
          <rect width="32" height="32" rx="10" fill="#cffafe" />
          <rect x="7" y="12" width="18" height="13" rx="2" fill="#0891b2" />
          <polygon points="16,6 27,12 5,12" fill="#06b6d4" />
          <rect x="13.5" y="17" width="5" height="8" rx="1" fill="#ecfeff" />
        </svg>
      );
  }
}

export function AcademicCrestSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#f5f3ff" stroke="#c4b5fd" strokeWidth="1.5" />
      <path d="M13 10 H27 V18 C27 22 23.8 25 20 25 C16.2 25 13 22 13 18 Z" fill="#7c3aed" />
      <path d="M18 25 H22 V29 H18 Z" fill="#6d28d9" />
      <rect x="14" y="29" width="12" height="3" rx="1.5" fill="#5b21b6" />
      <motion.circle
        cx="28" cy="11" r="3" fill="#f59e0b"
        animate={{ scale: [1, 1.25, 1] }}
        transition={{ duration: 2.2, repeat: Infinity }}
      />
    </svg>
  );
}

export function ActivityPulseSvg() {
  return (
    <svg viewBox="0 0 40 40" className="w-9 h-9 shrink-0" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="11" fill="#ecfdf5" stroke="#6ee7b7" strokeWidth="1.5" />
      <motion.path
        d="M7 21 H13 L16.5 13 L21.5 27 L25 18 L28 21 H33"
        fill="none"
        stroke="#059669"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0.2 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.5, ease: 'easeInOut' }}
      />
    </svg>
  );
}
