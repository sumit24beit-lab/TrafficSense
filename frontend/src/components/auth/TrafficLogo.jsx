export default function TrafficLogo() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f26b38] text-white shadow-lg shadow-orange-200/40">
        <svg viewBox="0 0 32 32" fill="none" className="h-7 w-7">
          <path
            d="M16 3.5L25 8.7V19.1L16 24.3L7 19.1V8.7L16 3.5Z"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M12 18V14M16 18V10M20 18V13"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="27.5" r="1.5" fill="currentColor" />
        </svg>
      </div>
      <div>
        <p className="text-xl font-bold tracking-tight text-[#17283d]">
          TrafficSense
        </p>
        <p className="text-[9px] font-semibold tracking-[0.22em] text-slate-400">
          MOVE WITH CLARITY
        </p>
      </div>
    </div>
  );
}
