import React from "react";

/**
 * Bespoke Zelvora geometric monogram emblem — architectural espresso & champagne gold crest.
 */
export function ZelvoraMark({ size = 40 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="Zelvora emblem"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id="zelvGold" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E6C999" />
          <stop offset="55%" stopColor="#C9824A" />
          <stop offset="100%" stopColor="#9A5B2C" />
        </linearGradient>
        <linearGradient id="zelvBg" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#26201C" />
          <stop offset="100%" stopColor="#14110F" />
        </linearGradient>
      </defs>
      <rect x="1.5" y="1.5" width="45" height="45" rx="13" fill="url(#zelvBg)" stroke="url(#zelvGold)" strokeWidth="1.5" />
      <rect x="5.5" y="5.5" width="37" height="37" rx="9.5" stroke="rgba(216,183,134,0.22)" strokeWidth="0.9" />
      {/* Top culinary star */}
      <path d="M24 9.5L25.2 12.3L28 13.5L25.2 14.7L24 17.5L22.8 14.7L20 13.5L22.8 12.3L24 9.5Z" fill="#D8B786" />
      {/* Sculpted Z monogram */}
      <path
        d="M15.5 19.5H32.5L16.5 34.5H32.5"
        stroke="url(#zelvGold)"
        strokeWidth="3.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Subtle tasting plate arc */}
      <path
        d="M14 38.2C17.2 39.4 30.8 39.4 34 38.2"
        stroke="rgba(216,183,134,0.45)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function ZelvoraLogo({ subtitle = "HOSPITALITY OPERATING SYSTEM", size = 40 }) {
  return (
    <div className="zelvora-lockup">
      <ZelvoraMark size={size} />
      <div>
        <b>ZELVORA</b>
        {subtitle && <small>{subtitle}</small>}
      </div>
    </div>
  );
}
