interface KestrelLogoProps {
  size?: number;
  variant?: "dark" | "light";
  className?: string;
}

/**
 * Kestrel monochrome falcon brand mark.
 */
export function KestrelLogo({ size = 32, variant = "dark", className = "" }: KestrelLogoProps) {
  return (
    <img
      src="/kestrel-logo.jpg"
      alt="Kestrel"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className={`shrink-0 rounded-lg object-cover ${
        variant === "dark" ? "ring-1 ring-white/15" : "ring-1 ring-black/15"
      } ${className}`}
    />
  );
}
