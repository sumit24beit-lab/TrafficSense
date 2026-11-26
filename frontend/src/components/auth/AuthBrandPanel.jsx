import RoadNetwork from "@/components/auth/RoadNetwork";

const panelContent = {
  login: {
    sectionLabel: "TRAFFICSENSE / CITIZEN",
    badgeLabel: "MOBILITY INTELLIGENCE",
    eyebrow: "SEE YOUR CITY DIFFERENTLY",
    title: "Every journey has a story.",
    highlight: "Understand yours.",
    description:
      "Discover local traffic conditions, contribute road updates and use meaningful insights to navigate your day with greater confidence.",
    display: "cards",
    items: [
      {
        number: "01",
        title: "Local awareness",
        description:
          "Understand reported conditions around your locations.",
      },
      {
        number: "02",
        title: "Better decisions",
        description:
          "Turn traffic information into useful travel insights.",
      },
    ],
  },

  signup: {
    sectionLabel: "TRAFFICSENSE / COMMUNITY",
    badgeLabel: "MOBILITY INTELLIGENCE",
    eyebrow: "BE PART OF THE CHANGE",
    title: "Better journeys begin with",
    highlight: "better awareness.",
    description:
      "Every traffic update matters. Join a growing community that makes local road conditions easier to understand and everyday journeys more informed.",
    display: "steps",
    items: [
      {
        number: "01",
        title: "Stay informed",
        description:
          "Explore local traffic reports and road conditions.",
      },
      {
        number: "02",
        title: "Share what you see",
        description:
          "Help others by contributing useful road updates.",
      },
      {
        number: "03",
        title: "Make informed decisions",
        description:
          "Turn traffic information into meaningful insights.",
      },
    ],
  },
};

export default function AuthBrandPanel({ variant }) {
  const content = panelContent[variant];

  if (!content) {
    throw new Error(`Unknown authentication panel variant: ${variant}`);
  }

  return (
    <section className="relative hidden min-h-screen overflow-hidden bg-[#142438] p-10 text-white lg:flex lg:flex-col xl:p-14">
      <RoadNetwork />

      <div className="absolute inset-0 bg-gradient-to-br from-[#142438]/90 via-transparent to-[#0b1726]/90" />

      {/* Panel header */}
      <div className="relative z-10 flex items-center justify-between">
        <p className="text-xs font-semibold tracking-[0.24em] text-slate-300">
          {content.sectionLabel}
        </p>

        <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] tracking-wider text-slate-300">
          {content.badgeLabel}
        </span>
      </div>

      {/* Main brand content */}
      <div className="relative z-10 my-auto max-w-xl py-16">
        <div className="mb-8 inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-[#ff986f]">
          {variant === "login" ? (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path
                d="M12 21S19 15.5 19 9.5A7 7 0 1 0 5 9.5C5 15.5 12 21 12 21Z"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <circle
                cx="12"
                cy="9.5"
                r="2.5"
                stroke="currentColor"
                strokeWidth="1.7"
              />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="h-6 w-6"
              aria-hidden="true"
            >
              <path
                d="M16 21V19C16 16.8 14.2 15 12 15H7C4.8 15 3 16.8 3 19V21"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle
                cx="9.5"
                cy="7"
                r="4"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <path
                d="M18 8V14M21 11H15"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        <p className="mb-5 text-xs font-semibold tracking-[0.25em] text-[#ff986f]">
          {content.eyebrow}
        </p>

        <h2 className="max-w-lg text-4xl font-bold leading-[1.2] tracking-tight xl:text-5xl">
          {content.title}{" "}
          <span className="text-[#ff986f]">
            {content.highlight}
          </span>
        </h2>

        <p className="mt-6 max-w-md text-sm leading-8 text-slate-300">
          {content.description}
        </p>

        {/* Feature cards for login */}
        {content.display === "cards" && (
          <div className="mt-12 grid grid-cols-2 gap-4">
            {content.items.map((item) => (
              <div
                key={item.number}
                className="rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-sm"
              >
                <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-xl bg-orange-400/15 text-[#ff986f]">
                  <span className="text-sm font-bold">
                    {item.number}
                  </span>
                </div>

                <h3 className="text-sm font-bold">
                  {item.title}
                </h3>

                <p className="mt-2 text-xs leading-6 text-slate-400">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Feature steps for signup */}
        {content.display === "steps" && (
          <div className="mt-12 space-y-5">
            {content.items.map((item) => (
              <div
                key={item.number}
                className="flex items-start gap-4"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-400/15 text-[#ff986f]">
                  {item.number}
                </span>

                <div>
                  <h3 className="text-sm font-bold">
                    {item.title}
                  </h3>

                  <p className="mt-1 text-xs leading-6 text-slate-400">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Panel footer */}
      <div className="relative z-10 flex items-center justify-between border-t border-white/10 pt-6">
        <p className="text-xs text-slate-400">
          Built around people, places and everyday journeys.
        </p>

        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#f26b38]" />

          <span className="text-[10px] font-medium tracking-wider text-slate-400">
            TRAFFIC INTELLIGENCE
          </span>
        </div>
      </div>
    </section>
  );
}