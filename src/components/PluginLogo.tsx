import React from "react";

interface PluginLogoProps {
  id: string;
  className?: string;
}

export const PluginLogo: React.FC<PluginLogoProps> = ({ id, className = "h-5 w-5" }) => {
  switch (id) {
    case "higgsfield":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Higgsfield AI">
          <rect width="24" height="24" rx="6" fill="#111111" />
          <path
            d="M7 6.5h2.5v4.3h5V6.5H17v11h-2.5v-4.4h-5v4.4H7v-11Z"
            fill="#C8F73B"
          />
        </svg>
      );

    case "figma":
      return (
        <svg viewBox="0 0 38 57" className={className} aria-label="Figma">
          <path d="M19 28.5A9.5 9.5 0 1 1 28.5 19 9.5 9.5 0 0 1 19 28.5Z" fill="#1ABCFE" />
          <path d="M9.5 47.5A9.5 9.5 0 0 1 19 38v9.5a9.5 9.5 0 0 1-9.5 0Z" fill="#0ACF83" />
          <path d="M19 0v19h9.5a9.5 9.5 0 1 0 0-19H19Z" fill="#FF7262" />
          <path d="M0 9.5A9.5 9.5 0 0 0 9.5 19H19V0H9.5A9.5 9.5 0 0 0 0 9.5Z" fill="#F24E1E" />
          <path d="M0 28.5A9.5 9.5 0 0 0 9.5 38H19V19H9.5A9.5 9.5 0 0 0 0 28.5Z" fill="#A259FF" />
        </svg>
      );

    case "google-sheets":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Google Sheets">
          <path
            d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"
            fill="#0F9D58"
          />
          <path d="M14 2l5 5h-5V2Z" fill="#87CEAC" />
          <rect x="7" y="10.5" width="10" height="7" rx="0.8" fill="#FFFFFF" />
          <path d="M12 10.5v7M7 13h10M7 15.2h10" stroke="#0F9D58" strokeWidth="1" />
        </svg>
      );

    case "google-drive":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Google Drive">
          <path d="M8.5 3.5h7l6 10.4-3.5 6.1H6L2.5 13.9 8.5 3.5Z" fill="none" />
          <path d="M8.5 3.5h7l5.8 10.1H14.3L8.5 3.5Z" fill="#FFBA00" />
          <path d="M2.5 13.9 8.5 3.5l3.4 5.9-5.9 10.3-3.5-5.8Z" fill="#00AC47" />
          <path d="M6 20l3.4-5.9h11.9L18 20H6Z" fill="#0066DA" />
        </svg>
      );

    case "gmail":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Gmail">
          <path
            d="M2.5 6.5A1.5 1.5 0 0 1 4 5h1.5L12 10.2 18.5 5H20a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 20 19h-2.5v-8.4L12 14.9 6.5 10.6V19H4a1.5 1.5 0 0 1-1.5-1.5v-11Z"
            fill="#EA4335"
          />
          <path d="M2.5 6.5v11A1.5 1.5 0 0 0 4 19h2.5v-8.4L2.5 7.4V6.5Z" fill="#4285F4" />
          <path d="M21.5 6.5v11A1.5 1.5 0 0 1 20 19h-2.5v-8.4l4-3.2V6.5Z" fill="#34A853" />
          <path d="M18.5 5 12 10.2 5.5 5" fill="none" stroke="#C5221F" strokeWidth="0.6" />
          <path d="M18.5 5H20a1.5 1.5 0 0 1 1.5 1.5v1L17.5 10.6V5.8L18.5 5Z" fill="#FBBC04" />
        </svg>
      );

    case "google-docs":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Google Docs">
          <path
            d="M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"
            fill="#4285F4"
          />
          <path d="M14 2l5 5h-5V2Z" fill="#A1C2FA" />
          <path
            d="M7.5 11.2h9M7.5 14h9M7.5 16.8h6"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );

    case "google-calendar":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Google Calendar">
          <rect x="3" y="3" width="18" height="18" rx="3" fill="#FFFFFF" stroke="#4285F4" strokeWidth="1.5" />
          <path d="M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2H3V6Z" fill="#4285F4" />
          <path d="M17.5 3H18a3 3 0 0 1 3 3v2h-3.5V3Z" fill="#34A853" />
          <path d="M17.5 17.5H21V18a3 3 0 0 1-3 3h-.5v-3.5Z" fill="#EA4335" />
          <path d="M3 17.5h3.5V21H6a3 3 0 0 1-3-3v-.5Z" fill="#FBBC04" />
          <text
            x="12"
            y="16.5"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
            fill="#1A73E8"
          >
            31
          </text>
        </svg>
      );

    case "github":
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-label="GitHub">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
          />
        </svg>
      );

    case "supabase":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Supabase">
          <path d="M13.3 21.5a.9.9 0 0 1-1.6-.5v-7.8h8.1a1.1 1.1 0 0 1 .9 1.8l-7.4 6.5Z" fill="#3ECF8E" />
          <path d="M10.7 2.5a.9.9 0 0 1 1.6.5v7.8H4.2a1.1 1.1 0 0 1-.9-1.8l7.4-6.5Z" fill="#24B47E" />
        </svg>
      );

    case "cloudflare":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Cloudflare">
          <path
            d="M16.9 17.2H5.6a3.4 3.4 0 0 1-.6-6.7 4.8 4.8 0 0 1 9.1-1.2 3.2 3.2 0 0 1 3.7 2.3 2.8 2.8 0 0 1-.9 5.6Z"
            fill="#F38020"
          />
          <path
            d="M18.6 17.2h1.9a2.1 2.1 0 0 0 .3-4.1 2.8 2.8 0 0 0-3-1.4 3.5 3.5 0 0 1 .8 5.5Z"
            fill="#FAAE40"
          />
        </svg>
      );

    case "sentry":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Sentry">
          <path
            d="M13.5 3.2a1.8 1.8 0 0 0-3.1 0L2.8 16.5a1.8 1.8 0 0 0 1.5 2.7H7a7.8 7.8 0 0 0-1.2-3.4H4.9l6.7-11.6 1.5 2.6a10.4 10.4 0 0 1 5.2 9h-2.1a8.2 8.2 0 0 0-4.1-7l-.8 1.4a6.6 6.6 0 0 1 3.3 5.6H12a4 4 0 0 0-2-3.4l-.8 1.4a2.4 2.4 0 0 1 1.2 2H8.9a1.8 1.8 0 0 0 .1 3.2h10.7a1.8 1.8 0 0 0 1.5-2.7L13.5 3.2Z"
            fill="#6C5FC7"
          />
        </svg>
      );

    case "notion":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Notion">
          <rect x="3" y="3" width="18" height="18" rx="3" fill="#FFFFFF" stroke="#191919" strokeWidth="1.6" />
          <path
            d="M8 17V7.8l1.6-.2 4.8 6.8V7.6H16V17h-1.6l-4.8-6.9V17H8Z"
            fill="#191919"
          />
        </svg>
      );

    case "linear":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Linear">
          <circle cx="12" cy="12" r="9.5" fill="#5E6AD2" />
          <path
            d="M5.2 14.5 9.5 18.8M4.6 11.1l8.3 8.3M6.1 8l9.9 9.9M8.9 5.5l9.6 9.6"
            stroke="#FFFFFF"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
        </svg>
      );

    case "slack":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Slack">
          <path d="M6.2 14.3a1.8 1.8 0 1 1-1.8-1.8h1.8v1.8Zm.9 0a1.8 1.8 0 1 1 3.6 0v4.5a1.8 1.8 0 1 1-3.6 0v-4.5Z" fill="#E01E5A" />
          <path d="M8.9 6.2a1.8 1.8 0 1 1 1.8-1.8v1.8H8.9Zm0 .9a1.8 1.8 0 1 1 0 3.6H4.4a1.8 1.8 0 1 1 0-3.6h4.5Z" fill="#36C5F0" />
          <path d="M17.8 8.9a1.8 1.8 0 1 1 1.8 1.8h-1.8V8.9Zm-.9 0a1.8 1.8 0 1 1-3.6 0V4.4a1.8 1.8 0 1 1 3.6 0v4.5Z" fill="#2EB67D" />
          <path d="M15.1 17.8a1.8 1.8 0 1 1-1.8 1.8v-1.8h1.8Zm0-.9a1.8 1.8 0 1 1 0-3.6h4.5a1.8 1.8 0 1 1 0 3.6h-4.5Z" fill="#ECB22E" />
        </svg>
      );

    case "stripe":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label="Stripe">
          <rect width="24" height="24" rx="5" fill="#635BFF" />
          <path
            d="M11.6 9.8c0-.7.6-1 1.5-1 1.3 0 2.9.4 4.1 1.1V6.6c-1.4-.5-2.7-.8-4.1-.8-3.3 0-5.6 1.7-5.6 4.6 0 4.5 6.2 3.8 6.2 5.7 0 .8-.7 1.1-1.7 1.1-1.5 0-3.3-.6-4.7-1.4v3.3c1.6.7 3.2 1 4.7 1 3.4 0 5.8-1.7 5.8-4.6 0-4.8-6.2-4-6.2-5.7Z"
            fill="#FFFFFF"
          />
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 24 24" className={className} aria-label={id}>
          <rect width="24" height="24" rx="6" fill="currentColor" opacity="0.15" />
        </svg>
      );
  }
};
