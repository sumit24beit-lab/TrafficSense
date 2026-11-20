
export default function RoadNetwork() {
  return (
    <svg
      viewBox="0 0 600 420"
      fill="none"
      className="absolute inset-0 h-full w-full"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <g stroke="#496078" strokeWidth="1" opacity=".3">
        <path d="M0 80L600 360" />
        <path d="M-40 170L520 420" />
        <path d="M100 0L600 230" />
        <path d="M0 300L420 0" />
        <path d="M160 420L600 130" />
        <path d="M300 0L0 220" />
        <path d="M0 30L550 300" />
      </g>

      <g stroke="#8293A5" strokeWidth="14" opacity=".15">
        <path d="M-40 320L240 145L680 355" />
        <path d="M130 -40L360 180L640 30" />
      </g>

      <path
        d="M30 280C120 260 145 195 245 175S380 235 465 150L560 90"
        stroke="#f26b38"
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray="7 12"
        opacity=".58"
      />

      <g fill="#f26b38" stroke="#ffffff" strokeWidth="5" opacity=".85">
        <circle cx="30" cy="280" r="8" />
        <circle cx="245" cy="175" r="8" />
        <circle cx="465" cy="150" r="8" />
        <circle cx="560" cy="90" r="8" />
      </g>
    </svg>
  );
}
