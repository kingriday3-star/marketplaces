import React from 'react';
import { useCountry, countryName, countryFlag } from '../utils/country';

interface BrandLockupProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
  className?: string;
}

/** "Market places" in brand colour with the visitor's country code small
 *  beside it, e.g. Market places BD (from Bangladesh) or SA (from Saudi). */
export const BrandLockup: React.FC<BrandLockupProps> = ({
  size = 'md',
  inverted = false,
  className = ''
}) => {
  const country = useCountry();
  const sizes = {
    sm: { name: 'text-sm', code: 'text-[9px]' },
    md: { name: 'text-lg sm:text-2xl', code: 'text-[10px] sm:text-[11px]' },
    lg: { name: 'text-3xl', code: 'text-xs' }
  }[size];

  return (
    <span
      className={`inline-flex items-baseline gap-1 select-none ${className}`}
      title={`Market places ${country} — ${countryName(country)}`}
      aria-label={`Market places ${country}`}
    >
      <span className={`${sizes.name} font-black tracking-tighter leading-none ${inverted ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
        Market<span className="text-[#fb7701]">places</span>
      </span>
      <span className={`${sizes.code} font-black tracking-wide leading-none ${inverted ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'}`}>
        {countryFlag(country)} {country}
      </span>
    </span>
  );
};
