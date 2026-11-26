import Link from "next/link";
import TrafficLogo from "@/components/auth/TrafficLogo";
import RoadNetwork from "@/components/auth/RoadNetwork";

const citizenFeatures = [
  {
    number: "01",
    title: "Community road reports",
    description:
    "Explore traffic situations and disruptions reported by people in your community.",
  },
  {
    number: "02",
    title: "Saved places",
    description:
    "Keep important locations such as home, workplace and college within easy reach.",
  },
  {
    number:"03",
    title: "Local awareness",
    description:
    "Understand reported incidents around the locations that matter to your journeys.",
  },
];
const businessFeatures = [
  {
    number: "01",
    title: "Delivery operations",
    description: "Organize your business workspace and manage delivery partner activity.",
  },
  {
    number: "02",
    title: "Operational areas",
    description: "Manage the areas your business servers and understand reported road disruptions.",
  },
  {
    number: "03",
    title: "Delivery analytics",
    description: "Explore recorded delivery trips and understand your operational patterns.",
  },
];
function FeatureCard({ number, title, description }) {
  return (
    <article className="rounded-2xl border border-border bg-surface p-6 transition hover:-translate-y-1 hover:shadow-lg">
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-sm font-bold text-accent">
        {number}
      </span>
      <h3 className="mt-5 text-lg font-bold text-primary">
        {title}
      </h3>
      <p className="mt-3 text-sm leading-7 text-muted">
        {description}
      </p>
    </article>
  );
}
function FeatureRow({ number, title, description }) {
  return (
    <div className="flex items-start gap-4">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-xs font-bold text-accent">
        {number}
      </span>
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="mt-1 text-sm leading-6 text-muted">
          {description}
        </p>
      </div>
    </div>
  );
}
export default function Home() {
  return (
    <main className="min-h-screen overflow-hidden bg-background">
      {/* NAVIGATION */}
      <header className="border-b border-border bg-surface">
        <nav
          aria-label="Main navigation"
          className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10"
        >
          <Link href="/" aria-label="TrafficSense home">
            <TrafficLogo />
          </Link>

          <div className="hidden items-center gap-8 md:flex">
            <a href="#citizens" className="text-sm font-medium text-muted hover:text-accent">
              Citizens
            </a>
            <a href="#businesses" className="text-sm font-medium text-muted hover:text-accent">
              Businesses
            </a>
            <a href="#how-it-works" className="text-sm font-medium text-muted hover:text-accent">
              How it works
            </a>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="hidden rounded-xl px-4 py-2.5 text-sm font-semibold text-primary hover:bg-background sm:inline-flex"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-200/40 transition hover:-translate-y-0.5 hover:bg-[#e65b2b]"
            >
              Get started
            </Link>
          </div>
        </nav>
      </header>
      {/* HERO */}
      <section className="mx-auto grid max-w-7xl items-center gap-14 px-6 py-16 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:px-10 lg:py-24">

        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-100 bg-orange-50 px-4 py-2 text-xs font-bold tracking-wide text-[#d95c2d]">
            <span className="h-2 w-2 rounded-full bg-accent" />
            COMMUNITY-POWERED MOBILITY INTELLIGENCE
          </div>
          <h1 className="mt-8 max-w-2xl text-5xl font-extrabold leading-[1.12] tracking-tight text-primary sm:text-6xl lg:text-[68px]">
            Understand your roads.
            <span className="text-accent"> Move with clarity.</span>
          </h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-muted sm:text-lg">
            TrafficSense brings community-reported road conditions
            and delivery activity insights together, helping citizens
            stay informed and delivery teams understand their operations.
          </p>
          <div className="mt-9 flex flex-wrap gap-4">
            <Link
              href="/signup"
              className="inline-flex items-center gap-3 rounded-xl bg-accent px-6 py-4 text-sm font-bold text-white shadow-lg shadow-orange-200/50 transition hover:-translate-y-0.5 hover:bg-[#e65b2b]"
            >
              Join TrafficSense
              <span aria-hidden="true">→</span>
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex items-center justify-center rounded-xl border border-border bg-surface px-6 py-4 text-sm font-bold text-primary transition hover:border-primary"
            >
              Discover the platform
            </a>
          </div>
          <p className="mt-6 text-xs leading-6 text-muted">
            Built around people, places and everyday journeys.
          </p>
        </div>
        {/* ILLUSTRATIVE PRODUCT PREVIEW */}
        <div className="relative">
          <div className="relative min-h-[430px] overflow-hidden rounded-[28px] bg-[#142438] p-7 text-white shadow-2xl shadow-primary/15 sm:p-10">
            <RoadNetwork />
            <div className="absolute inset-0 bg-gradient-to-br from-[#142438]/70 via-transparent to-[#0b1726]/80" />
            <div className="relative z-10 flex items-center justify-between gap-3">
              <span className="text-xs font-bold tracking-[0.2em] text-slate-300">
                TRAFFICSENSE
              </span>
              <span className="rounded-full border border-white/20 bg-white/10 px-3 py-2 text-[9px] font-semibold tracking-wider text-slate-300">
                PLATFORM OVERVIEW
              </span>
            </div>
            <div className="relative z-10 mt-20 max-w-md">
              <p className="text-xs font-bold tracking-[0.2em] text-[#ff986f]">
                TWO EXPERIENCES. ONE PLATFORM.
              </p>
              <h2 className="mt-4 text-3xl font-bold leading-tight sm:text-4xl">
                Better awareness starts with better information.
              </h2>
              <p className="mt-4 text-sm leading-7 text-slate-300">
                Connecting community road observations with
                delivery intelligence.
              </p>
            </div>
            <div className="relative z-10 mt-10 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <span className="text-xs font-semibold text-[#ff986f]">
                  CITIZEN
                </span>
                <p className="mt-2 text-sm font-bold">Road awareness</p>
                <p className="mt-1 text-xs leading-5 text-slate-300">
                  Reports, places and local conditions.
                </p>
              </div>
              <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                <span className="text-xs font-semibold text-[#ff986f]">
                  BUSINESS
                </span>
                <p className="mt-2 text-sm font-bold">Delivery insights</p>
                <p className="mt-1 text-xs leading-5 text-slate-300">
                  Teams, trips and operational analytics.
                </p>
              </div>
            </div>
            <p className="relative z-10 mt-6 text-[10px] text-slate-400">
              Illustrative preview · Not live traffic data
            </p>
          </div>
          <div className="absolute -right-4 -top-5 -z-10 h-32 w-32 rounded-full bg-orange-200/50 blur-3xl" />
          <div className="absolute -bottom-8 -left-8 -z-10 h-40 w-40 rounded-full bg-blue-200/60 blur-3xl" />
        </div>
      </section>
      {/* HOW IT WORKS */}
      <section
        id="how-it-works"
        className="border-y border-border bg-surface px-6 py-20 lg:px-10"
      >
        <div className="mx-auto max-w-7xl">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-bold tracking-[0.22em] text-accent">
              A MORE INFORMED APPROACH
            </p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-primary sm:text-4xl">
              Traffic information should be useful to everyone.
            </h2>
            <p className="mt-5 text-sm leading-7 text-muted sm:text-base">
              Whether you travel across your city or manage deliveries,
              understanding road conditions can help you make more
              informed decisions.
            </p>
          </div>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            <FeatureCard
              number="01"
              title="Observe"
              description="Share road conditions and disruptions you encounter in your community."
            />
            <FeatureCard
              number="02"
              title="Understand"
              description="Explore reported conditions and relevant information about your locations."
            />
            <FeatureCard
              number="03"
              title="Make informed decisions"
              description="Use meaningful information to approach everyday journeys and delivery operations with greater awareness."
            />
          </div>
        </div>
      </section>
      {/* CITIZEN EXPERIENCE */}
      <section
        id="citizens"
        className="mx-auto grid max-w-7xl gap-14 px-6 py-20 lg:grid-cols-2 lg:items-center lg:px-10 lg:py-24"
      >
        <div>
          <p className="text-xs font-bold tracking-[0.22em] text-accent">
            FOR EVERYDAY JOURNEYS
          </p>
          <h2 className="mt-4 text-4xl font-bold tracking-tight text-primary">
            Your city. Your journeys. Your awareness.
          </h2>
          <p className="mt-5 text-sm leading-7 text-muted">
            Contribute local road observations, keep important places
            organized and explore reports that may affect your everyday travel.
          </p>
          <div className="mt-9 space-y-7">
            {citizenFeatures.map((feature) => (
              <FeatureRow key={feature.number} {...feature} />
            ))}
          </div>
          <Link
            href="/signup"
            className="mt-9 inline-flex items-center gap-2 text-sm font-bold text-accent transition hover:gap-3"
          >
            Get started <span aria-hidden="true">→</span>
          </Link>
        </div>
        <div className="rounded-[28px] border border-border bg-surface p-8 shadow-xl shadow-primary/5 sm:p-10">
          <div className="flex items-center justify-between border-b border-border pb-5">
            <div>
              <p className="text-xs font-semibold text-muted">
                CITIZEN EXPERIENCE
              </p>
              <h3 className="mt-1 text-xl font-bold text-primary">
                Stay aware of your surroundings
              </h3>
            </div>
            <span className="rounded-xl bg-orange-50 px-3 py-2 text-xs font-bold text-accent">
              01
            </span>
          </div>
          <div className="mt-7 space-y-4">
            <div className="rounded-2xl bg-background p-5">
              <p className="text-xs font-semibold text-muted">YOUR PLACES</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-surface p-4">
                  <p className="text-sm font-bold text-primary">Home</p>
                  <p className="mt-1 text-xs text-muted">Saved location</p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-4">
                  <p className="text-sm font-bold text-primary">Workplace</p>
                  <p className="mt-1 text-xs text-muted">Saved location</p>
                </div>
              </div>
            </div>
            <div className="rounded-2xl border border-orange-100 bg-orange-50/60 p-5">
              <p className="text-xs font-semibold text-[#d95c2d]">
                COMMUNITY CONTRIBUTION
              </p>
              <p className="mt-2 text-sm font-bold text-primary">
                Your observations can help others.
              </p>
              <p className="mt-1 text-xs leading-6 text-muted">
                Share a road update and contribute to local awareness.
              </p>
            </div>
          </div>
        </div>
      </section>
      {/* BUSINESS EXPERIENCE */}
      <section
        id="businesses"
        className="bg-[#17283d] px-6 py-20 text-white lg:px-10 lg:py-24"
      >
        <div className="mx-auto grid max-w-7xl gap-14 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-bold tracking-[0.22em] text-[#ff986f]">
              FOR DELIVERY OPERATIONS
            </p>
            <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
              Understand the roads behind your operations.
            </h2>
            <p className="mt-5 text-sm leading-7 text-slate-300">
              Give businesses a dedicated workspace to record delivery
              activity, manage operational areas and explore delivery analytics.
            </p>
            <div className="mt-9 space-y-7">
              {businessFeatures.map((feature) => (
                <div key={feature.number} className="flex items-start gap-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-xs font-bold text-[#ff986f]">
                    {feature.number}
                  </span>

                  <div>
                    <h3 className="font-semibold">{feature.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-slate-400">
                      {feature.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <a
              href="#business-overview"
              className="mt-9 inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-4 text-sm font-bold text-white transition hover:bg-[#e65b2b]"
            >
              Explore the business experience →
            </a>
          </div>
          <div
            id="business-overview"
            className="rounded-[28px] border border-white/10 bg-white/[0.06] p-8 sm:p-10"
          >
            <p className="text-xs font-semibold tracking-wider text-slate-400">
              BUSINESS WORKSPACE
            </p>
            <h3 className="mt-3 text-2xl font-bold">
              Delivery intelligence
            </h3>
            <p className="mt-3 text-sm leading-7 text-slate-300">
              Bring your delivery records and operational insights
              into one organized workspace.
            </p>
            <div className="mt-8 space-y-3">
              {[
                "Business and team workspace",
                "Operational area management",
                "Delivery partner activity",
                "Recorded trip analytics",
                "CSV data export",
              ].map((item, index) => (
                <div
                  key={item}
                  className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] p-4"
                >
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-400/15 text-xs font-bold text-[#ff986f]">
                    0{index + 1}
                  </span>
                  <span className="text-sm font-medium text-slate-200">
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      {/* FINAL CALL TO ACTION */}
      <section className="px-6 py-20 lg:px-10">
        <div className="mx-auto max-w-5xl rounded-[28px] bg-orange-50 px-7 py-14 text-center sm:px-14">
          <p className="text-xs font-bold tracking-[0.22em] text-accent">
            MOVE WITH CLARITY
          </p>
          <h2 className="mt-4 text-3xl font-bold tracking-tight text-primary sm:text-4xl">
            Better journeys begin with better awareness.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-muted">
            Be part of a community that makes local road information
            more useful for everyday journeys and delivery operations.
          </p>
          <Link
            href="/signup"
            className="mt-8 inline-flex items-center gap-3 rounded-xl bg-accent px-7 py-4 text-sm font-bold text-white shadow-lg shadow-orange-200/50 transition hover:-translate-y-0.5 hover:bg-[#e65b2b]"
          >
            Create your account →
          </Link>
        </div>
      </section>
      {/* FOOTER */}
      <footer className="border-t border-border bg-surface px-6 py-10 lg:px-10">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-7 sm:flex-row sm:items-center">
          <div>
            <TrafficLogo />
            <p className="mt-3 max-w-md text-xs leading-6 text-muted">
              Community-powered traffic awareness and delivery intelligence.
            </p>
          </div>
          <div className="flex flex-wrap gap-6 text-sm font-medium text-muted">
            <Link href="/login" className="hover:text-accent">
              Sign in
            </Link>
            <Link href="/signup" className="hover:text-accent">
              Create account
            </Link>
            <a href="#how-it-works" className="hover:text-accent">
              About TrafficSense
            </a>
          </div>
        </div>
        <div className="mx-auto mt-8 max-w-7xl border-t border-border pt-6">
          <p className="text-xs leading-6 text-muted">
            © 2026 TrafficSense. Community-submitted reports are
            observations and may not represent official traffic conditions
            or a live traffic feed. Always follow local traffic rules and
            official safety instructions.
          </p>
        </div>
      </footer>
    </main>
  );
}
