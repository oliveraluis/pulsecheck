import React from 'react';

interface KaypiLogoMarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-8 w-8 rounded-lg',
  lg: 'h-11 w-11 rounded-xl',
};

export const KaypiLogoMark: React.FC<KaypiLogoMarkProps> = ({ size = 'md', className = '' }) => {
  return (
    <span
      className={`inline-flex items-center justify-center bg-[#0052CC] dark:bg-[#579DFF] shrink-0 ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        className={size === 'lg' ? 'h-6 w-6' : 'h-4 w-4'}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M9.5 8.5V23.5M9.5 16.5L19 8.5M13.8 12.9L20.8 23.5"
          className="stroke-white dark:stroke-[#1D2125]"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="23.2" cy="9.2" r="2.3" className="fill-[#4BCE97] dark:fill-[#1D2125]" />
      </svg>
    </span>
  );
};
