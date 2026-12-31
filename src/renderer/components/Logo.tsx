export function Logo({ size = 28 }: { size?: number }) {
  const iconSize = Math.round(size * 0.7);
  const radius = Math.round(size * 0.28);

  return (
    <div
      className="flex shrink-0 items-center justify-center text-white shadow-soft transition-transform duration-200 hover:scale-105"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundImage: 'var(--brand-gradient)',
      }}
      title="Labrador Cassandra"
    >
      {/* Apache Cassandra inspired eye trademark emblem */}
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Subtle top lashes (classic Cassandra eye rays) */}
        <path
          d="M16 20L12.5 14M25 16L24 10M39 16L40 10M48 20L51.5 14"
          stroke="currentColor"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeOpacity="0.88"
        />
        {/* Outer eye contour */}
        <path
          d="M6 32C12.8 20.5 22 15.5 32 15.5C42 15.5 51.2 20.5 58 32C51.2 43.5 42 48.5 32 48.5C22 48.5 12.8 43.5 6 32Z"
          stroke="currentColor"
          strokeWidth="3.6"
          strokeLinejoin="round"
          fill="rgba(255, 255, 255, 0.14)"
        />
        {/* Inner iris ring */}
        <circle
          cx="32"
          cy="32"
          r="9.8"
          stroke="currentColor"
          strokeWidth="3"
          fill="none"
        />
        {/* Pupil */}
        <circle cx="32" cy="32" r="4.8" fill="currentColor" />
        {/* Light specular glint */}
        <circle cx="35.2" cy="28.8" r="1.8" fill="currentColor" fillOpacity="0.9" />
      </svg>
    </div>
  );
}
