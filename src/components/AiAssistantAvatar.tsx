import React from 'react';

// Original Market places AI assistant mark: a friendly human-like face
// wearing a helpline headset over the ears, with a microphone boom.
// (No sunglasses; drawn from scratch as inline SVG.)
export const AiAssistantAvatar: React.FC<{ className?: string }> = ({ className = 'w-10 h-10' }) => (
  <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Market places AI assistant">
    <defs>
      <linearGradient id="mp-ai-bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fb7701" />
        <stop offset="100%" stopColor="#f59e0b" />
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="62" height="62" rx="16" fill="url(#mp-ai-bg)" />
    {/* face */}
    <circle cx="32" cy="33" r="16" fill="#fff7ed" />
    {/* hair */}
    <path d="M16 31c0-10 7-17 16-17s16 7 16 17c-3-6-8-9-16-9s-13 3-16 9z" fill="#1f2937" />
    {/* eyes + smile */}
    <circle cx="26" cy="34" r="2.1" fill="#1f2937" />
    <circle cx="38" cy="34" r="2.1" fill="#1f2937" />
    <path d="M26 41c2 2.4 4 3.4 6 3.4S36 43.4 38 41" fill="none" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="21.5" cy="39" r="2.4" fill="#fdba74" opacity="0.8" />
    <circle cx="42.5" cy="39" r="2.4" fill="#fdba74" opacity="0.8" />
    {/* headset band over the head */}
    <path d="M14 34c0-12 8-21 18-21s18 9 18 21" fill="none" stroke="#111827" strokeWidth="4" strokeLinecap="round" />
    {/* ear cups on the ears */}
    <rect x="9" y="30" width="9" height="15" rx="4.5" fill="#111827" />
    <rect x="46" y="30" width="9" height="15" rx="4.5" fill="#111827" />
    <rect x="12" y="34" width="3" height="7" rx="1.5" fill="#fb7701" />
    <rect x="49" y="34" width="3" height="7" rx="1.5" fill="#fb7701" />
    {/* microphone boom to the mouth */}
    <path d="M50 44c0 6-5 10-12 10" fill="none" stroke="#111827" strokeWidth="3" strokeLinecap="round" />
    <circle cx="36" cy="54" r="3" fill="#111827" />
  </svg>
);
