import React from "react";

interface ElectronLogoProps {
  className?: string;
  bgColor?: string;
  fgColor?: string;
}

/**
 * Vector logo mark for Electron AI: rounded square in brand color (#C5453E)
 * with a centered white negative/minus bar representing the electron charge.
 */
export const ElectronLogo: React.FC<ElectronLogoProps> = ({
  className = "h-10 w-10",
  bgColor = "#C5453E",
  fgColor = "#FFFFFF",
}) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 120 120"
    fill="none"
    role="img"
    aria-label="Electron AI"
    className={className}
  >
    <rect x="6" y="6" width="108" height="108" rx="28" fill={bgColor} />
    <rect x="30" y="51" width="60" height="18" rx="9" fill={fgColor} />
  </svg>
);
