interface KestrelLogoProps {
  size?: number;
  variant?: "dark" | "light";
  className?: string;
}

/**
 * Precision geometric Kestrel falcon-wing / orderbook-chevron monogram.
 * Pure monochrome black & white inspired by Gno.land's minimalist aesthetic.
 */
export function KestrelLogo({ size = 32, variant = "dark", className = "" }: KestrelLogoProps) {
  const isDark = variant === "dark";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="0.75"
        y="0.75"
        width="34.5"
        height="34.5"
        rx="8.5"
        fill={isDark ? "#FFFFFF" : "#080808"}
        stroke={isDark ? "rgba(255,255,255,0.22)" : "rgba(0,0,0,0.16)"}
        strokeWidth="1.5"
      />
      {/* Vertical spine (orderbook axis / falcon body) */}
      <path d="M10.5 9.5H14V26.5H10.5V9.5Z" fill={isDark ? "#080808" : "#FFFFFF"} />
      {/* Upper swept kestrel wing blade */}
      <path d="M15.2 17.6L23.4 9.5H27.8L18.4 18.7L15.2 17.6Z" fill={isDark ? "#080808" : "#FFFFFF"} />
      {/* Lower precision tail/bid blade */}
      <path d="M16.2 19.6L19.4 17.6L27.8 26.5H23.1L16.2 19.6Z" fill={isDark ? "#080808" : "#FFFFFF"} />
      {/* Micro precision tick (orderbook spread diamond) */}
      <rect
        x="23.2"
        y="16.4"
        width="3.2"
        height="3.2"
        transform="rotate(45 23.2 16.4)"
        fill={isDark ? "#080808" : "#FFFFFF"}
      />
    </svg>
  );
}
