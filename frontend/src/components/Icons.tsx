import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

/** Classic 8-spike naval sea-mine icon */
export const MineIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
    />
    <circle cx="12" cy="12" r="5.6" fill="currentColor" />
    <circle cx="10.2" cy="10.1" r="1.45" fill="var(--mine-glint, rgba(255,255,255,0.42))" />
  </svg>
);

/** Original warm rounded-stroke wavy flag icon with subtle cloth tint */
export const FlagIcon: React.FC<IconProps> = ({ size = 16, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M5.5 5.2c2.2-1.2 4.3-1.2 6.5 0s4.3 1.2 6.5 0v9.4c-2.2 1.2-4.3 1.2-6.5 0s-4.3-1.2-6.5 0Z"
      fill="currentColor"
      fillOpacity="0.24"
    />
    <path
      d="M5.5 20V5.2c2.2-1.2 4.3-1.2 6.5 0s4.3 1.2 6.5 0v9.4c-2.2 1.2-4.3 1.2-6.5 0s-4.3-1.2-6.5 0"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
