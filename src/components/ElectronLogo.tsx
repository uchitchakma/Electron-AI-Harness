import React from "react";

interface ElectronLogoProps {
  className?: string;
  color?: string;
}

/**
 * Vector logo mark for Electron AI: geometric `<—>` symbol, no wordmark.
 * Defaults to the UCDREAMS / Electron AI brand color (#C5453E).
 */
export const ElectronLogo: React.FC<ElectronLogoProps> = ({
  className = "h-7 w-7",
  color = "#C5453E",
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 120 72"
    fill="none"
    role="img"
    aria-label="Electron AI"
    className={className}
  >
    <path
      d="M36 14L16 36L36 58"
      stroke={color}
      strokeWidth="12"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M44 36H76"
      stroke={color}
      strokeWidth="12"
      strokeLinecap="round"
    />
    <path
      d="M84 14L104 36L84 58"
      stroke={color}
      strokeWidth="12"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
