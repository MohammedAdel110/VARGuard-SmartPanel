import { useId } from 'react';
import { useTheme } from '../context/ThemeContext';

export interface VARGuardLogoProps {
  variant?: 'full' | 'horizontal' | 'monogram';
  showTagline?: boolean;
  taglineText?: string;
  className?: string;
  /** Attach standard semantic IDs (#v-letter, #r-letter, #lightning-bolt, #orbital-arc, #wordmark-var, #wordmark-guard) */
  exposePartIds?: boolean;
  /** Override theme (defaults to active ThemeContext) */
  forceTheme?: 'light' | 'dark';
}

/**
 * Precision multi-layer vector recreation of the VARGuard brand mark.
 * Automatically adapts V, R, and VAR ink between Deep Midnight Navy (#08183A) in Day Mode
 * and crisp Platinum White (#F1F5F9) in Night Mode, while preserving the electric
 * Royal Blue (#005EFF) -> Arc Cyan (#00DCFF) lightning bolt, orbital arc, and Guard wordmark.
 */
export function VARGuardLogo({
  variant = 'full',
  showTagline = false,
  taglineText = 'POWER FACTOR CORRECTION • SMART PANEL',
  className = '',
  exposePartIds = false,
  forceTheme,
}: VARGuardLogoProps) {
  const uid = useId().replace(/:/g, '');
  const { isDark: ctxDark } = useTheme();
  const isDark = forceTheme ? forceTheme === 'dark' : ctxDark;

  const inkPrimary = isDark ? '#F1F5F9' : '#08183A';
  const inkHighlight = isDark ? '#FFFFFF' : '#18376F';
  const inkShadow = isDark ? '#CBD5E1' : '#040C1E';
  const facetAccent = isDark ? 'rgba(0, 220, 255, 0.24)' : 'rgba(0, 94, 255, 0.35)';

  const idAttr = (name: string) => (exposePartIds ? name : undefined);

  if (variant === 'horizontal') {
    return (
      <div className={`inline-flex items-center gap-2.5 select-none ${className}`} dir="ltr">
        <svg
          viewBox="90 16 375 215"
          className="h-9 w-auto shrink-0 overflow-visible"
          role="img"
          aria-label="VARGuard Monogram"
        >
          <defs>
            <linearGradient id={`${uid}-bolt`} x1="215" y1="224" x2="345" y2="20" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#005EFF" />
              <stop offset="52%" stopColor="#00AEFF" />
              <stop offset="100%" stopColor="#00F0FF" />
            </linearGradient>
            <linearGradient id={`${uid}-arc-top`} x1="330" y1="45" x2="452" y2="112" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#005EFF" />
              <stop offset="55%" stopColor="#00B8FF" />
              <stop offset="100%" stopColor="#00ECFF" />
            </linearGradient>
            <linearGradient id={`${uid}-arc-bot`} x1="100" y1="198" x2="255" y2="165" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#005EFF" />
              <stop offset="60%" stopColor="#00A8FF" />
              <stop offset="100%" stopColor="#00E5FF" />
            </linearGradient>
            <linearGradient id={`${uid}-ink`} x1="115" y1="78" x2="425" y2="208" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={inkHighlight} />
              <stop offset="45%" stopColor={inkPrimary} />
              <stop offset="100%" stopColor={inkShadow} />
            </linearGradient>
          </defs>

          {/* Orbital Arc */}
          <g data-logo-part="orbital-arc">
            <path
              d="M332 54 C378 28 438 22 454 46 C467 66 446 98 411 118 C434 94 446 69 436 54 C424 37 377 41 332 54 Z"
              fill={`url(#${uid}-arc-top)`}
            />
            <path
              d="M158 134 C118 156 96 184 108 205 C121 226 178 220 248 182 C191 206 138 212 126 196 C117 183 132 158 158 134 Z"
              fill={`url(#${uid}-arc-bot)`}
            />
          </g>
          {/* V */}
          <g data-logo-part="v-letter">
            <path
              d="M118 82 L170 82 L222 157 L244 128 L266 142 L228 204 L202 204 L118 82 Z"
              fill={`url(#${uid}-ink)`}
            />
            <path d="M168 82 L222 157 L215 174 L154 82 Z" fill={facetAccent} />
          </g>
          {/* R */}
          <g data-logo-part="r-letter">
            <path
              d="M316 82 L368 82 C406 82 422 100 422 124 C422 146 406 161 384 166 L426 204 L378 204 L338 166 L296 166 L313 139 L364 139 C378 139 385 133 385 123 C385 113 378 108 364 108 L302 108 L316 82 Z"
              fill={`url(#${uid}-ink)`}
            />
          </g>
          {/* Lightning Bolt */}
          <g data-logo-part="lightning-bolt">
            <path
              d="M342 22 L228 134 L274 134 L218 226 L336 116 L288 116 L342 22 Z"
              fill={`url(#${uid}-bolt)`}
            />
            <path
              d="M326 42 L254 124 L286 124 L244 198 L314 126 L281 126 L326 42 Z"
              fill="#E0FAFF"
              fillOpacity="0.45"
            />
          </g>
        </svg>

        <div className="flex flex-col leading-none">
          <div className="flex items-baseline tracking-tight font-extrabold text-[19px]">
            <span style={{ color: inkPrimary }} className="tracking-[0.04em]">
              VAR
            </span>
            <span
              className="italic font-extrabold bg-clip-text text-transparent ml-[1px]"
              style={{
                backgroundImage: 'linear-gradient(95deg, #005EFF 0%, #00A8FF 52%, #00DCFF 100%)',
              }}
            >
              Guard
            </span>
          </div>
          {showTagline && (
            <span className="text-[9px] font-semibold tracking-[0.18em] text-[#00B8E6] uppercase mt-0.5">
              {taglineText}
            </span>
          )}
        </div>
      </div>
    );
  }

  const viewBox = variant === 'monogram' ? '92 14 374 220' : showTagline ? '40 12 460 310' : '40 12 460 284';

  return (
    <svg
      viewBox={viewBox}
      className={`select-none overflow-visible ${className}`}
      role="img"
      aria-label="VARGuard Smart Panel Logo"
      style={{ direction: 'ltr' }}
    >
      <defs>
        <linearGradient id={`${uid}-bolt`} x1="215" y1="226" x2="346" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0052F5" />
          <stop offset="48%" stopColor="#00A6FF" />
          <stop offset="100%" stopColor="#00F0FF" />
        </linearGradient>

        <linearGradient id={`${uid}-bolt-core`} x1="235" y1="204" x2="328" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.25" />
          <stop offset="50%" stopColor="#E0FAFF" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.65" />
        </linearGradient>

        <linearGradient id={`${uid}-arc-top`} x1="330" y1="54" x2="454" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#005EFF" />
          <stop offset="55%" stopColor="#00B4FF" />
          <stop offset="100%" stopColor="#00EEFF" />
        </linearGradient>

        <linearGradient id={`${uid}-arc-bot`} x1="100" y1="196" x2="255" y2="174" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#005EFF" />
          <stop offset="52%" stopColor="#009EFF" />
          <stop offset="100%" stopColor="#00E6FF" />
        </linearGradient>

        <linearGradient id={`${uid}-ink-v`} x1="118" y1="80" x2="254" y2="206" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={inkHighlight} />
          <stop offset="48%" stopColor={inkPrimary} />
          <stop offset="100%" stopColor={inkShadow} />
        </linearGradient>

        <linearGradient id={`${uid}-ink-r`} x1="305" y1="80" x2="428" y2="206" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={inkHighlight} />
          <stop offset="50%" stopColor={inkPrimary} />
          <stop offset="100%" stopColor={inkShadow} />
        </linearGradient>

        <linearGradient id={`${uid}-guard`} x1="264" y1="260" x2="482" y2="260" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#005EFF" />
          <stop offset="55%" stopColor="#00A8FF" />
          <stop offset="100%" stopColor="#00E0FF" />
        </linearGradient>

        <filter id={`${uid}-bolt-glow`} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation={isDark ? '4.5' : '2.2'} result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Layer 1: Orbital Energy Arc (Top-right behind R + Bottom-left sweeping around V) */}
      <g id={idAttr('orbital-arc')} data-logo-part="orbital-arc">
        {/* Top-right crescent arc */}
        <path
          d="M332 54 C378 26 439 21 456 46 C469 66 447 100 410 120 C434 95 446 69 435 54 C423 36 376 41 332 54 Z"
          fill={`url(#${uid}-arc-top)`}
        />
        {/* Subtle inner cyan rib on top arc */}
        <path
          d="M362 42 C402 32 436 36 444 52 C449 62 440 80 422 98 C436 78 441 61 433 52 C423 41 393 38 362 42 Z"
          fill="#B3F6FF"
          fillOpacity="0.45"
        />
        {/* Bottom-left crescent arc */}
        <path
          d="M159 134 C116 156 94 185 107 206 C121 227 180 220 250 181 C192 206 138 213 125 196 C116 183 132 158 159 134 Z"
          fill={`url(#${uid}-arc-bot)`}
        />
        <path
          d="M142 150 C118 168 109 187 117 199 C127 212 167 210 218 191 C172 204 134 205 125 193 C119 184 127 167 142 150 Z"
          fill="#80E8FF"
          fillOpacity="0.38"
        />
      </g>

      {/* Layer 2: Geometric Faceted 'V' */}
      <g id={idAttr('v-letter')} data-logo-part="v-letter">
        <path
          d="M118 82 L171 82 L222 156 L243 127 L268 142 L229 204 L202 204 L118 82 Z"
          fill={`url(#${uid}-ink-v)`}
        />
        {/* Sculptural chamfer bevel along left & inner V edge */}
        <path d="M118 82 L132 82 L212 197 L202 204 L118 82 Z" fill={inkHighlight} fillOpacity={isDark ? '0.35' : '0.55'} />
        <path d="M169 82 L222 156 L216 173 L156 82 Z" fill={facetAccent} />
        <path d="M222 156 L243 127 L256 135 L224 184 L222 156 Z" fill="#007BFF" fillOpacity={isDark ? '0.55' : '0.78'} />
      </g>

      {/* Layer 3: Geometric Faceted 'R' (Diagonally cleaved along lightning seam) */}
      <g id={idAttr('r-letter')} data-logo-part="r-letter">
        <path
          d="M317 82 L369 82 C407 82 424 100 424 124 C424 146 408 161 385 166 L427 204 L378 204 L338 166 L295 166 L313 139 L365 139 C379 139 386 133 386 123 C386 113 379 108 365 108 L303 108 L317 82 Z"
          fill={`url(#${uid}-ink-r)`}
        />
        {/* Machined bevel highlight on top bar and leg */}
        <path
          d="M317 82 L369 82 C398 82 414 94 419 110 C411 98 396 91 368 91 L312 91 L317 82 Z"
          fill={inkHighlight}
          fillOpacity={isDark ? '0.4' : '0.6'}
        />
        <path
          d="M372 166 L385 166 L427 204 L413 204 L372 166 Z"
          fill={facetAccent}
        />
      </g>

      {/* Layer 4: Central Electric Lightning Bolt */}
      <g
        id={idAttr('lightning-bolt')}
        data-logo-part="lightning-bolt"
        filter={`url(#${uid}-bolt-glow)`}
      >
        <path
          d="M344 20 L227 134 L274 134 L217 227 L338 115 L289 115 L344 20 Z"
          fill={`url(#${uid}-bolt)`}
        />
        {/* Inner high-voltage arc facet */}
        <path
          d="M329 40 L252 124 L287 124 L242 201 L317 125 L281 125 L329 40 Z"
          fill={`url(#${uid}-bolt-core)`}
        />
      </g>

      {/* Layer 5: Wordmark (VAR + italicized electric Guard) */}
      {variant === 'full' && (
        <g>
          {/* #wordmark-var: Custom geometric V A R matching the brand typography */}
          <g id={idAttr('wordmark-var')} data-logo-part="wordmark-var" fill={inkPrimary}>
            {/* Wide Geometric V */}
            <path d="M56 239 H76 L96 270 L116 239 H136 L104 285 H88 L56 239 Z" />
            {/* Stylized Geometric A with open triangular chevron peak */}
            <path d="M161 239 H176 L208 285 H188 L168.5 255 L149 285 H129 L161 239 Z" />
            <path d="M168.5 268 L178 285 H159 L168.5 268 Z" />
            {/* Bold Geometric R */}
            <path d="M214 239 H253 C265 239 272 245 272 254.5 C272 262.5 266.5 268 257.5 269.5 L273 285 H253.5 L240 270.5 H230 V285 H214 V239 Z M230 250 V260 H250 C254.5 260 257 258 257 255 C257 252 254.5 250 250 250 H230 Z" />
          </g>

          {/* #wordmark-guard: Slanted bold electric blue-to-cyan Guard */}
          <g id={idAttr('wordmark-guard')} data-logo-part="wordmark-guard">
            <text
              x="278"
              y="285"
              fill={`url(#${uid}-guard)`}
              fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="60"
              letterSpacing="-1.5"
            >
              Guard
            </text>
          </g>
        </g>
      )}

      {/* Optional Brand Tagline */}
      {variant === 'full' && showTagline && (
        <text
          x="270"
          y="311"
          textAnchor="middle"
          fill="#00B8E6"
          fontFamily="'Plus Jakarta Sans', system-ui, sans-serif"
          fontWeight="700"
          fontSize="13.5"
          letterSpacing="3.2"
        >
          {taglineText}
        </text>
      )}
    </svg>
  );
}
