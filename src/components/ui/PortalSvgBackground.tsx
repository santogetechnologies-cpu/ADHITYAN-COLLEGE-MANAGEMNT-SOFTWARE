import React from 'react';
import { cn } from '@/lib/utils';

export type PortalBgVariant =
  | 'admin'
  | 'principal'
  | 'hod'
  | 'teacher'
  | 'student'
  | 'parent'
  | 'finance'
  | 'library'
  | 'store'
  | 'hr'
  | 'reception'
  | 'transport'
  | 'hostel'
  | 'placement'
  | 'naac'
  | 'super_admin'
  | 'default';

interface PortalSvgBackgroundProps {
  variant?: PortalBgVariant;
  className?: string;
}

/**
 * Automatically maps a portal role, subtitle, or route path to its unique SVG background variant.
 */
export function resolvePortalBgVariant(hint?: string): PortalBgVariant {
  const key = (hint || '').toLowerCase();
  if (key.includes('super') || key.includes('control-center')) return 'super_admin';
  if (key.includes('naac')) return 'naac';
  if (key.includes('principal')) return 'principal';
  if (key.includes('hod') || key.includes('department')) return 'hod';
  if (key.includes('teacher') || key.includes('faculty')) return 'teacher';
  if (key.includes('student')) return 'student';
  if (key.includes('parent')) return 'parent';
  if (key.includes('finance') || key.includes('account')) return 'finance';
  if (key.includes('librar')) return 'library';
  if (key.includes('store') || key.includes('inventor')) return 'store';
  if (key.includes('hr') || key.includes('payroll')) return 'hr';
  if (key.includes('reception') || key.includes('front')) return 'reception';
  if (key.includes('transport') || key.includes('driver') || key.includes('bus')) return 'transport';
  if (key.includes('hostel') || key.includes('warden')) return 'hostel';
  if (key.includes('placement')) return 'placement';
  if (key.includes('admin')) return 'admin';
  return 'default';
}

/**
 * Visible, premium, non-repetitive SVG background compositions tailored per portal.
 * Strictly harmonized to the active palette: #5B1A03 · #EE7022 · #FFC15C · #FFF4D2.
 * Always rendered behind interactive content with pointer-events-none and safe contrast.
 */
export function PortalSvgBackground({ variant = 'default', className }: PortalSvgBackgroundProps) {
  return (
    <div
      aria-hidden="true"
      data-portal-bg={variant}
      className={cn(
        'pointer-events-none fixed inset-0 z-0 overflow-hidden select-none',
        className,
      )}
      style={{
        background:
          'radial-gradient(ellipse 90% 60% at 10% 0%, rgba(255, 244, 210, 0.85) 0%, rgba(255, 250, 240, 0.45) 55%, #fffaf2 100%)',
      }}
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="h-full w-full"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={`pbg-warm-${variant}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFC15C" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#EE7022" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#5B1A03" stopOpacity="0.08" />
          </linearGradient>
          <linearGradient id={`pbg-cream-${variant}`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFF4D2" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#FFC15C" stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id={`pbg-deep-${variant}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#5B1A03" stopOpacity="0.14" />
            <stop offset="60%" stopColor="#EE7022" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#FFC15C" stopOpacity="0.04" />
          </linearGradient>
        </defs>

        {variant === 'admin' && (
          <>
            {/* Executive flowing architectural ribbons */}
            <path
              d="M-80 180 C220 60, 480 280, 820 140 C1120 18, 1290 120, 1520 40 L1520 -40 L-80 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-60 760 C260 640, 560 830, 940 690 C1180 600, 1340 720, 1520 620 L1520 940 L-60 940 Z"
              fill={`url(#pbg-deep-${variant})`}
            />
            {/* Top-right executive compass & concentric arcs */}
            <g stroke="#5B1A03" strokeOpacity="0.12" fill="none" strokeWidth="1.2">
              <circle cx="1310" cy="145" r="170" />
              <circle cx="1310" cy="145" r="120" strokeDasharray="8 8" stroke="#EE7022" strokeOpacity="0.24" />
              <circle cx="1310" cy="145" r="68" stroke="#FFC15C" strokeOpacity="0.45" strokeWidth="2" />
            </g>
            {/* Architectural shield wireframe */}
            <g transform="translate(1265, 96)" stroke="#5B1A03" strokeOpacity="0.16" fill="none" strokeWidth="1.8">
              <path d="M45 4 L86 20 V50 C86 76 68 92 45 98 C22 92 4 76 4 50 V20 Z" />
              <path d="M28 50 L40 62 L64 38" stroke="#EE7022" strokeOpacity="0.34" strokeWidth="2.4" />
            </g>
            {/* Subtle layered diamond accents */}
            <polygon points="180,690 225,645 270,690 225,735" fill="#FFC15C" fillOpacity="0.2" />
            <polygon points="245,745 275,715 305,745 275,775" fill="none" stroke="#EE7022" strokeOpacity="0.26" strokeWidth="1.5" />
          </>
        )}

        {variant === 'principal' && (
          <>
            {/* Academic leadership double-crest waves */}
            <path
              d="M-60 220 Q360 40 740 200 T1520 90 L1520 -40 L-60 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-40 820 Q380 650 820 790 T1520 680 L1520 940 L-40 940 Z"
              fill={`url(#pbg-deep-${variant})`}
            />
            {/* Classical pillars line art on bottom-right */}
            <g stroke="#5B1A03" strokeOpacity="0.13" fill="none" strokeWidth="1.6">
              <path d="M1130 690 L1275 615 L1420 690 Z" fill="#FFC15C" fillOpacity="0.14" />
              <rect x="1150" y="690" width="250" height="14" rx="2" />
              <rect x="1172" y="704" width="26" height="118" />
              <rect x="1234" y="704" width="26" height="118" />
              <rect x="1296" y="704" width="26" height="118" />
              <rect x="1358" y="704" width="26" height="118" />
              <rect x="1142" y="822" width="266" height="16" rx="2" />
            </g>
            {/* Laurel-inspired sweeping arcs top-left */}
            <g stroke="#EE7022" strokeOpacity="0.2" fill="none" strokeWidth="1.5">
              <path d="M60 120 Q180 60 260 180" />
              <path d="M40 165 Q160 105 240 225" strokeDasharray="5 7" />
              <circle cx="145" cy="110" r="5" fill="#FFC15C" fillOpacity="0.45" />
            </g>
          </>
        )}

        {variant === 'hod' && (
          <>
            {/* Layered diagonal department sweep */}
            <path
              d="M-60 0 L680 0 C540 180, 320 260, -60 360 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            <path
              d="M1500 940 L680 940 C860 720, 1120 620, 1500 500 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            {/* Interlocking department hexagons */}
            <g fill="none" stroke="#5B1A03" strokeOpacity="0.13" strokeWidth="1.5">
              <polygon points="1220,100 1280,135 1280,205 1220,240 1160,205 1160,135" fill="#FFC15C" fillOpacity="0.1" />
              <polygon points="1310,152 1370,187 1370,257 1310,292 1250,257 1250,187" stroke="#EE7022" strokeOpacity="0.22" />
              <polygon points="1220,240 1280,275 1280,345 1220,380 1160,345 1160,275" strokeDasharray="6 6" />
            </g>
            {/* Connected curriculum nodes */}
            <g stroke="#EE7022" strokeOpacity="0.24" strokeWidth="1.4" fill="#FFC15C" fillOpacity="0.35">
              <line x1="120" y1="730" x2="220" y2="660" />
              <line x1="220" y1="660" x2="310" y2="750" />
              <line x1="220" y1="660" x2="290" y2="610" />
              <circle cx="120" cy="730" r="8" />
              <circle cx="220" cy="660" r="11" />
              <circle cx="310" cy="750" r="7" />
              <circle cx="290" cy="610" r="6" />
            </g>
          </>
        )}

        {variant === 'teacher' && (
          <>
            {/* Classroom organic chalk-ribbon arcs */}
            <path
              d="M-40 140 C280 280, 560 -20, 920 120 C1220 230, 1380 100, 1500 60 L1500 -40 L-40 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-40 860 C240 710, 520 820, 860 720 C1160 630, 1350 740, 1500 680 L1500 940 L-40 940 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            {/* Open book academic motif */}
            <g transform="translate(1150, 595)" fill="none" stroke="#5B1A03" strokeOpacity="0.15" strokeWidth="2" strokeLinecap="round">
              <path d="M120 40 C85 20, 42 20, 8 40 L8 165 C42 145, 85 145, 120 165 Z" fill="#FFC15C" fillOpacity="0.12" />
              <path d="M120 40 C155 20, 198 20, 232 40 L232 165 C198 145, 155 145, 120 165 Z" fill="#EE7022" fillOpacity="0.08" />
              <path d="M32 70 H92 M32 95 H92 M32 120 H78" stroke="#EE7022" strokeOpacity="0.22" />
              <path d="M148 70 H208 M148 95 H208 M148 120 H194" stroke="#5B1A03" strokeOpacity="0.14" />
            </g>
            {/* Subtle ruled note arcs top-left */}
            <g stroke="#5B1A03" strokeOpacity="0.09" strokeWidth="1.2">
              <line x1="60" y1="620" x2="260" y2="620" />
              <line x1="60" y1="650" x2="230" y2="650" />
              <line x1="60" y1="680" x2="200" y2="680" />
              <line x1="60" y1="710" x2="170" y2="710" />
            </g>
          </>
        )}

        {variant === 'student' && (
          <>
            {/* Rising learning momentum waves */}
            <path
              d="M-40 260 C260 120, 580 300, 960 140 C1240 20, 1380 120, 1500 80 L1500 -40 L-40 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-40 720 C220 560, 520 790, 900 660 C1180 560, 1360 660, 1500 580 L1500 940 L-40 940 Z"
              fill={`url(#pbg-deep-${variant})`}
            />
            {/* Orbital learning rings */}
            <g fill="none" stroke="#EE7022" strokeOpacity="0.2" strokeWidth="1.5">
              <ellipse cx="1260" cy="210" rx="190" ry="70" transform="rotate(-18 1260 210)" />
              <ellipse cx="1260" cy="210" rx="150" ry="52" transform="rotate(24 1260 210)" stroke="#5B1A03" strokeOpacity="0.14" strokeDasharray="7 7" />
              <circle cx="1115" cy="145" r="9" fill="#FFC15C" fillOpacity="0.45" />
              <circle cx="1395" cy="255" r="7" fill="#EE7022" fillOpacity="0.35" />
            </g>
            {/* Graduation cap silhouette */}
            <g transform="translate(1195, 165)" fill="none" stroke="#5B1A03" strokeOpacity="0.18" strokeWidth="2.2" strokeLinejoin="round">
              <polygon points="65,12 128,40 65,68 2,40" fill="#FFC15C" fillOpacity="0.2" />
              <path d="M26 52 V82 C26 94 104 94 104 82 V52" />
              <path d="M128 40 V78" stroke="#EE7022" strokeOpacity="0.35" />
              <circle cx="128" cy="82" r="5" fill="#EE7022" fillOpacity="0.35" />
            </g>
          </>
        )}

        {variant === 'parent' && (
          <>
            {/* Gentle embracing family waves */}
            <path
              d="M-60 240 C300 40, 620 260, 1020 120 C1280 30, 1400 130, 1520 90 L1520 -40 L-60 -40 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            <path
              d="M-60 760 C260 620, 640 840, 1040 680 C1280 590, 1410 680, 1520 640 L1520 940 L-60 940 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            {/* Connected rings representing home-campus care */}
            <g fill="none" strokeWidth="2">
              <circle cx="1240" cy="210" r="88" stroke="#5B1A03" strokeOpacity="0.12" />
              <circle cx="1310" cy="250" r="88" stroke="#EE7022" strokeOpacity="0.2" />
              <circle cx="1275" cy="230" r="46" stroke="#FFC15C" strokeOpacity="0.4" fill="#FFF4D2" fillOpacity="0.4" />
            </g>
            {/* Minimal botanical leaf arc bottom-left */}
            <g stroke="#5B1A03" strokeOpacity="0.14" fill="#FFC15C" fillOpacity="0.16" strokeWidth="1.4">
              <path d="M90 830 Q140 700 260 650 Q210 770 90 830 Z" />
              <path d="M160 850 Q240 760 340 740 Q270 835 160 850 Z" fill="#EE7022" fillOpacity="0.1" />
            </g>
          </>
        )}

        {variant === 'finance' && (
          <>
            {/* Precision treasury curves */}
            <path
              d="M-40 160 Q420 20 820 160 T1520 60 L1520 -40 L-40 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-40 840 L1520 560 L1520 940 L-40 940 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            {/* Rising analytical bar geometry bottom-right */}
            <g fill="#5B1A03" fillOpacity="0.07" stroke="#EE7022" strokeOpacity="0.2" strokeWidth="1.2">
              <rect x="1110" y="700" width="42" height="140" rx="6" />
              <rect x="1168" y="645" width="42" height="195" rx="6" fill="#FFC15C" fillOpacity="0.22" />
              <rect x="1226" y="590" width="42" height="250" rx="6" />
              <rect x="1284" y="530" width="42" height="310" rx="6" fill="#EE7022" fillOpacity="0.14" />
              <rect x="1342" y="470" width="42" height="370" rx="6" fill="#FFC15C" fillOpacity="0.24" />
            </g>
            {/* Trend line sweeping up */}
            <path
              d="M1085 685 L1190 615 L1250 565 L1315 505 L1395 435"
              fill="none"
              stroke="#EE7022"
              strokeOpacity="0.34"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </>
        )}

        {variant === 'library' && (
          <>
            {/* Reading folio soft arcs */}
            <path
              d="M-40 0 L520 0 C400 220, 260 360, -40 460 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M1500 940 L760 940 C980 760, 1220 680, 1500 580 Z"
              fill={`url(#pbg-deep-${variant})`}
            />
            {/* Layered abstract book spines bottom-right */}
            <g transform="translate(1150, 560)" stroke="#5B1A03" strokeOpacity="0.15" strokeWidth="1.5">
              <rect x="0" y="90" width="42" height="185" rx="5" fill="#FFF4D2" fillOpacity="0.7" />
              <rect x="48" y="48" width="46" height="227" rx="5" fill="#FFC15C" fillOpacity="0.22" />
              <rect x="100" y="75" width="40" height="200" rx="5" fill="#EE7022" fillOpacity="0.12" />
              <rect x="146" y="26" width="50" height="249" rx="5" fill="#5B1A03" fillOpacity="0.08" />
              <rect x="202" y="62" width="44" height="213" rx="5" fill="#FFC15C" fillOpacity="0.18" />
              <line x1="12" y1="125" x2="30" y2="125" stroke="#EE7022" strokeOpacity="0.35" />
              <line x1="60" y1="86" x2="82" y2="86" stroke="#5B1A03" strokeOpacity="0.24" />
              <line x1="158" y1="68" x2="184" y2="68" stroke="#EE7022" strokeOpacity="0.32" />
            </g>
            {/* Archway curves top-right */}
            <g fill="none" stroke="#EE7022" strokeOpacity="0.16" strokeWidth="1.5">
              <path d="M1180 280 A120 120 0 0 1 1420 280" />
              <path d="M1215 280 A85 85 0 0 1 1385 280" stroke="#5B1A03" strokeOpacity="0.12" />
            </g>
          </>
        )}

        {variant === 'store' && (
          <>
            {/* Logistics diagonal ribbons */}
            <path
              d="M-60 220 L560 -40 L840 -40 L-60 350 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M900 940 L1520 520 L1520 690 L1160 940 Z"
              fill={`url(#pbg-deep-${variant})`}
            />
            {/* Isometric cube cluster top-right */}
            <g transform="translate(1190, 95)" fill="none" stroke="#5B1A03" strokeOpacity="0.15" strokeWidth="1.6" strokeLinejoin="round">
              <polygon points="85,10 150,45 85,80 20,45" fill="#FFC15C" fillOpacity="0.22" />
              <polygon points="20,45 85,80 85,155 20,120" fill="#FFF4D2" fillOpacity="0.65" />
              <polygon points="150,45 85,80 85,155 150,120" fill="#EE7022" fillOpacity="0.12" />
              <polygon points="175,90 225,118 175,146 125,118" fill="#FFC15C" fillOpacity="0.16" />
              <polygon points="125,118 175,146 175,204 125,176" />
              <polygon points="225,118 175,146 175,204 225,176" stroke="#EE7022" strokeOpacity="0.28" />
            </g>
          </>
        )}

        {variant === 'hr' && (
          <>
            {/* Organic people-first waves */}
            <path
              d="M-60 190 C320 60, 620 260, 1000 110 C1240 20, 1400 110, 1520 70 L1520 -40 L-60 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-60 800 C300 660, 680 840, 1080 690 C1280 615, 1410 700, 1520 660 L1520 940 L-60 940 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            {/* People constellation rings */}
            <g stroke="#EE7022" strokeOpacity="0.22" strokeWidth="1.4" fill="none">
              <circle cx="1270" cy="210" r="110" strokeDasharray="6 8" />
              <circle cx="1270" cy="210" r="64" stroke="#5B1A03" strokeOpacity="0.14" />
              <line x1="1270" y1="210" x2="1175" y2="155" />
              <line x1="1270" y1="210" x2="1365" y2="160" />
              <line x1="1270" y1="210" x2="1270" y2="318" />
              <circle cx="1270" cy="210" r="16" fill="#FFC15C" fillOpacity="0.32" />
              <circle cx="1175" cy="155" r="11" fill="#EE7022" fillOpacity="0.2" />
              <circle cx="1365" cy="160" r="11" fill="#5B1A03" fillOpacity="0.15" />
              <circle cx="1270" cy="318" r="11" fill="#FFC15C" fillOpacity="0.32" />
            </g>
          </>
        )}

        {variant === 'reception' && (
          <>
            {/* Welcome radial sunburst arcs */}
            <path
              d="M-40 160 Q480 -20 980 180 T1520 120 L1520 -40 L-40 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <g fill="none" stroke="#EE7022" strokeOpacity="0.16" strokeWidth="1.4">
              <circle cx="1360" cy="760" r="110" />
              <circle cx="1360" cy="760" r="180" stroke="#FFC15C" strokeOpacity="0.34" />
              <circle cx="1360" cy="760" r="250" stroke="#5B1A03" strokeOpacity="0.1" strokeDasharray="8 10" />
              <circle cx="1360" cy="760" r="320" strokeOpacity="0.1" />
            </g>
          </>
        )}

        {variant === 'transport' && (
          <>
            {/* Flowing route highway arcs */}
            <path
              d="M-60 200 C320 40, 720 260, 1120 100 C1300 30, 1420 90, 1520 50 L1520 -40 L-60 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-60 800 C280 650, 620 790, 960 640 C1200 535, 1360 440, 1520 340"
              fill="none"
              stroke="#5B1A03"
              strokeOpacity="0.13"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M-60 800 C280 650, 620 790, 960 640 C1200 535, 1360 440, 1520 340"
              fill="none"
              stroke="#FFC15C"
              strokeOpacity="0.55"
              strokeWidth="2.5"
              strokeDasharray="16 14"
              strokeLinecap="round"
            />
            {/* Waypoint pins */}
            <g fill="#EE7022" fillOpacity="0.28" stroke="#5B1A03" strokeOpacity="0.2" strokeWidth="1.5">
              <circle cx="280" cy="730" r="10" />
              <circle cx="960" cy="640" r="12" fill="#FFC15C" fillOpacity="0.55" />
              <circle cx="1320" cy="460" r="10" />
            </g>
          </>
        )}

        {variant === 'hostel' && (
          <>
            {/* Layered horizon residential curves */}
            <path
              d="M-60 220 C360 80, 780 280, 1520 90 L1520 -40 L-60 -40 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            {/* Architectural arched windows bottom-right */}
            <g fill="none" stroke="#5B1A03" strokeOpacity="0.13" strokeWidth="1.8">
              <path d="M1160 840 V680 A45 45 0 0 1 1250 680 V840" fill="#FFC15C" fillOpacity="0.14" />
              <path d="M1270 840 V640 A45 45 0 0 1 1360 640 V840" fill="#EE7022" fillOpacity="0.09" />
              <path d="M1380 840 V700 A45 45 0 0 1 1470 700 V840" fill="#FFF4D2" fillOpacity="0.7" />
              <line x1="1120" y1="840" x2="1500" y2="840" strokeWidth="2" />
            </g>
          </>
        )}

        {variant === 'placement' && (
          <>
            {/* Ascending career ribbon waves */}
            <path
              d="M-40 240 C260 100, 620 260, 1020 110 C1260 20, 1410 100, 1520 60 L1520 -40 L-40 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            {/* Ascending chevron milestones */}
            <g fill="none" stroke="#EE7022" strokeOpacity="0.22" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1160 760 L1210 710 L1260 760" />
              <path d="M1220 690 L1270 640 L1320 690" stroke="#FFC15C" strokeOpacity="0.5" />
              <path d="M1280 620 L1330 570 L1380 620" stroke="#5B1A03" strokeOpacity="0.16" />
              <path d="M1340 550 L1390 500 L1440 550" />
            </g>
          </>
        )}

        {variant === 'naac' && (
          <>
            {/* Accreditation concentric seal geometry */}
            <path
              d="M-40 160 C340 20, 720 240, 1140 100 C1340 30, 1440 80, 1520 50 L1520 -40 L-40 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <g transform="translate(1285, 650)" fill="none">
              <circle cx="0" cy="0" r="165" stroke="#5B1A03" strokeOpacity="0.12" strokeWidth="1.5" />
              <circle cx="0" cy="0" r="132" stroke="#EE7022" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="10 8" />
              <circle cx="0" cy="0" r="95" stroke="#FFC15C" strokeOpacity="0.45" strokeWidth="2.5" fill="#FFF4D2" fillOpacity="0.35" />
              <polygon points="0,-52 14,-16 52,-16 22,8 34,44 0,22 -34,44 -22,8 -52,-16 -14,-16" stroke="#5B1A03" strokeOpacity="0.18" fill="#FFC15C" fillOpacity="0.24" strokeWidth="1.5" />
            </g>
          </>
        )}

        {variant === 'super_admin' && (
          <>
            {/* Precision governance circuit arcs */}
            <path
              d="M-40 140 C300 20, 620 220, 980 80 C1220 -10, 1380 80, 1520 40 L1520 -40 L-40 -40 Z"
              fill={`url(#pbg-deep-${variant})`}
            />
            <path
              d="M-40 820 C360 660, 760 880, 1220 710 C1380 650, 1460 690, 1520 660 L1520 940 L-40 940 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            {/* Layered governance octagons */}
            <g transform="translate(1200, 560)" fill="none" stroke="#5B1A03" strokeOpacity="0.14" strokeWidth="1.5">
              <polygon points="85,10 155,10 205,60 205,130 155,180 85,180 35,130 35,60" fill="#FFC15C" fillOpacity="0.1" />
              <polygon points="95,38 145,38 180,73 180,123 145,158 95,158 60,123 60,73" stroke="#EE7022" strokeOpacity="0.28" strokeDasharray="6 6" />
              <circle cx="120" cy="95" r="24" stroke="#5B1A03" strokeOpacity="0.18" fill="#FFF4D2" fillOpacity="0.5" />
            </g>
            {/* Precision top-left nodes */}
            <g stroke="#EE7022" strokeOpacity="0.2" strokeWidth="1.4" fill="#FFC15C" fillOpacity="0.35">
              <path d="M40 700 H135 L175 660 H260" fill="none" />
              <circle cx="40" cy="700" r="6" />
              <circle cx="135" cy="700" r="5" />
              <circle cx="260" cy="660" r="7" />
            </g>
          </>
        )}

        {variant === 'default' && (
          <>
            <path
              d="M-60 200 C280 50, 620 260, 1020 110 C1260 20, 1400 110, 1520 70 L1520 -40 L-60 -40 Z"
              fill={`url(#pbg-warm-${variant})`}
            />
            <path
              d="M-60 790 C280 650, 680 840, 1080 690 C1280 615, 1410 700, 1520 660 L1520 940 L-60 940 Z"
              fill={`url(#pbg-cream-${variant})`}
            />
            <circle cx="1290" cy="180" r="140" fill="none" stroke="#EE7022" strokeOpacity="0.18" strokeWidth="1.5" strokeDasharray="8 8" />
            <circle cx="1290" cy="180" r="88" fill="none" stroke="#FFC15C" strokeOpacity="0.4" strokeWidth="2" />
          </>
        )}
      </svg>
    </div>
  );
}
