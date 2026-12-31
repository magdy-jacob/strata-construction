import Scene from "@/components/Scene";
import ScrollDirector from "@/components/ScrollDirector";
import Hud from "@/components/Hud";
import FloorChooser from "@/components/FloorChooser";
import TourFade from "@/components/TourFade";
import Preload from "@/components/Preload";

const nav = [
  { label: "The build", href: "#build" },
  { label: "Engineering", href: "#engineering" },
  { label: "Projects", href: "#projects" },
  { label: "Contact", href: "#contact" },
];

const specs = [
  ["Structure", "Post-tensioned flat slabs, 20 levels, 3.2 m floor to floor"],
  ["Core", "Cast in place, C60/75, slipformed to level 20"],
  ["Facade", "Unitised curtain wall, 1.4 kN/m² wind load"],
  ["Crane", "Luffing jib, 76 m mast, 8 t at the tip"],
  ["Programme", "Nine-day floor cycle, 26 months to handover"],
];

const services = [
  ["01", "Groundworks", "Piling, retaining walls, dewatering and the first 4 m of everything."],
  ["02", "Structure", "Frames, cores, slabs and precast, cast and checked level by level."],
  ["03", "Envelope", "Curtain wall, stone, roofing and the detailing that keeps water out."],
  ["04", "Fit-out", "Partitions, services, joinery and the snagging list nobody sees."],
];

const projects = [
  { name: "Meridian House", year: "2024", levels: "18 levels", type: "Residential · 21,000 m²" },
  { name: "North Quay", year: "2023", levels: "12 levels", type: "Mixed use · 14,500 m²" },
  { name: "Salt Works", year: "2022", levels: "9 levels", type: "Adaptive reuse · 8,200 m²" },
  { name: "Level Nine", year: "2025", levels: "24 levels", type: "Offices · 32,000 m²" },
];

export default function Page() {
  return (
    <>
      <Scene />
      <Preload />
      <ScrollDirector />
      <FloorChooser />
      <TourFade />

      <header
        data-nav
        className="fixed inset-x-0 top-0 z-40 border-b border-bone/10 bg-ink/40 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-[1500px] items-center justify-between px-6 py-4 md:px-8">
          <a href="#top" className="flex items-center gap-2">
            <span className="display text-2xl tracking-tight text-bone">STRATA</span>
            <span className="mb-2 block h-1.5 w-1.5 bg-ember" />
          </a>
          <nav className="hidden items-center gap-8 md:flex">
            {nav.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="mono text-bone/60 transition-colors hover:text-ember"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="mono hidden text-bone/40 lg:block">31.20° N / 29.92° E</div>
          <a
            href="#contact"
            className="mono border border-bone/20 px-3 py-2 text-bone/80 transition-colors hover:border-ember hover:text-ember md:hidden"
          >
            Contact
          </a>
        </div>
      </header>

      <div data-shade className="pointer-events-none fixed inset-0 z-[5] bg-[radial-gradient(ellipse_120%_80%_at_0%_50%,rgba(8,8,10,0.92)_0%,rgba(8,8,10,0.55)_38%,rgba(8,8,10,0)_72%)] md:bg-[radial-gradient(ellipse_80%_70%_at_0%_50%,rgba(8,8,10,0.9)_0%,rgba(8,8,10,0.45)_42%,rgba(8,8,10,0)_75%)]" />
      <div data-shade className="pointer-events-none fixed inset-x-0 bottom-0 z-[5] h-56 bg-gradient-to-t from-ink via-ink/80 to-transparent" />

      <main id="top" className="relative z-10">
        {/* ------------------------------- hero ------------------------------- */}
        <section className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink via-ink/25 to-transparent" />
          <div className="relative mx-auto w-full max-w-[1500px] px-6 pb-24 pt-32 md:px-8 md:pb-28">
            <p data-hero-meta className="mono mb-6 text-ember drop-shadow-[0_1px_8px_rgba(0,0,0,0.55)]">
              Construction group — est. 1998
            </p>
            <h1 className="display text-[19vw] leading-[0.82] text-bone md:text-[13vw]">
              <span className="line-mask">
                <span data-hero-line className="block">
                  Built
                </span>
              </span>
              <span className="line-mask">
                <span data-hero-line className="block text-ember">
                  upward
                </span>
              </span>
            </h1>
            <div className="mt-10 grid gap-8 md:grid-cols-[1.1fr_0.9fr] md:items-end">
              <p data-hero-meta className="max-w-md text-sm leading-relaxed text-bone/60 md:text-base">
                Twenty levels of post-tensioned concrete, one luffing crane, and a programme
                that does not move. Scroll to raise the tower.
              </p>
              <div data-hero-meta className="flex flex-wrap items-end gap-x-10 gap-y-4 md:justify-end">
                {[
                  ["Levels", "20"],
                  ["Height", "64 m"],
                  ["Handover", "2027"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <div className="mono text-bone/40">{k}</div>
                    <div className="display text-3xl text-bone">{v}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="pointer-events-none absolute bottom-6 right-6 hidden items-center gap-3 md:flex">
            <span className="mono text-bone/40">Scroll to build</span>
            <span className="block h-10 w-[1px] animate-pulse bg-gradient-to-b from-ember to-transparent" />
          </div>
        </section>

        {/* ----------------------------- statement ---------------------------- */}
        <section className="relative py-28 md:py-40">
          <div className="mx-auto max-w-[1500px] px-6 md:px-8">
            <div className="grid gap-12 md:grid-cols-[0.32fr_0.68fr]">
              <div data-side>
                <p className="mono text-ember">01 — The method</p>
                <div className="mt-6 hidden h-[1px] w-full bg-bone/15 md:block" />
              </div>
              <div>
                <h2 className="display text-[13vw] leading-[0.86] text-bone md:text-[7.4vw]">
                  <span className="line-mask">
                    <span data-reveal className="block">
                      Concrete is patient.
                    </span>
                  </span>
                  <span className="line-mask">
                    <span data-reveal className="block text-bone/40">
                      We are not.
                    </span>
                  </span>
                </h2>
                <div className="mt-10 grid gap-8 border-t border-bone/10 pt-8 md:grid-cols-2">
                  <p data-fade className="text-sm leading-relaxed text-bone/65 md:text-base">
                    Every level is cast, cured and signed off before the next one climbs. The
                    crane moves when the plan says it moves. The glass goes in when the structure
                    has stopped moving.
                  </p>
                  <p data-fade className="text-sm leading-relaxed text-bone/45 md:text-base">
                    The handover date is set on day one, not the week before. That is the whole
                    method — and it is why the tower on this page assembles one floor at a time
                    as you scroll.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------- build ------------------------------ */}
        <section id="build" className="relative">
          <div className="mx-auto max-w-[1500px] px-6 md:px-8">
            {[
              {
                n: "Stage 01",
                t: "Foundations",
                d: "Piles driven to 24 m, pile caps poured, and the tower crane erected before the first slab goes down.",
                side: "left",
              },
              {
                n: "Stage 02",
                t: "Structure",
                d: "One level every nine days. Post-tensioned slabs, cast-in-place core, no props left behind.",
                side: "right",
              },
              {
                n: "Stage 03",
                t: "Envelope",
                d: "Unitised glass hung from the slab edge. The tower closes before the fit-out crews arrive.",
                side: "left",
              },
            ].map((stage) => (
              <div
                key={stage.n}
                className={`flex min-h-[100svh] items-end pb-24 pt-40 ${
                  stage.side === "right" ? "justify-end text-right" : "justify-start text-left"
                }`}
              >
                <div className="panel max-w-sm border-l-2 border-ember/70 px-5 py-4 md:px-6 md:py-5">
                  <p className="mono text-ember">{stage.n}</p>
                  <h3 className="display mt-2 text-4xl text-bone md:text-5xl">{stage.t}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-bone/55">{stage.d}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------------------------- engineering --------------------------- */}
        <section id="engineering" className="relative py-28 md:py-40">
          <div className="mx-auto max-w-[1500px] px-6 md:px-8">
            <div className="grid gap-14 md:grid-cols-[0.45fr_0.55fr]">
              <div>
                <p data-side className="mono text-ember">
                  02 — Engineering
                </p>
                <h2 className="display mt-6 text-[12vw] leading-[0.88] text-bone md:text-[5.4vw]">
                  <span className="line-mask">
                    <span data-reveal className="block">
                      Load path,
                    </span>
                  </span>
                  <span className="line-mask">
                    <span data-reveal className="block">
                      wind and water.
                    </span>
                  </span>
                </h2>
                <p data-fade className="mt-8 max-w-sm text-sm leading-relaxed text-bone/55">
                  Three things decide whether a tower stands for a century. We draw all three
                  before anyone pours anything.
                </p>
              </div>
              <div data-stagger className="panel border border-bone/10 p-6 md:p-8">
                <div className="mono mb-6 flex items-center justify-between text-bone/40">
                  <span>Technical schedule</span>
                  <span className="text-ember">Rev. C</span>
                </div>
                {specs.map(([k, v], i) => (
                  <div
                    key={k}
                    data-stagger-item
                    className={`grid grid-cols-[0.32fr_0.68fr] gap-4 py-4 ${
                      i === 0 ? "" : "border-t border-bone/10"
                    }`}
                  >
                    <div className="mono pt-1 text-bone/40">{k}</div>
                    <div className="text-sm leading-relaxed text-bone/80">{v}</div>
                  </div>
                ))}
                <p className="mono mt-6 border-t border-bone/10 pt-4 text-bone/30">
                  Figures describe the model on this page
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------ services ---------------------------- */}
        <section className="relative py-24 md:py-32">
          <div className="mx-auto max-w-[1500px] px-6 md:px-8">
            <div className="flex items-baseline justify-between border-b border-bone/10 pb-6">
              <p data-side className="mono text-ember">
                03 — What we do
              </p>
              <p className="mono hidden text-bone/30 md:block">Four disciplines, one contract</p>
            </div>
            <div data-stagger className="mt-2">
              {services.map(([n, title, desc]) => (
                <div
                  key={n}
                  data-stagger-item
                  className="group grid grid-cols-[auto_1fr] items-baseline gap-6 border-b border-bone/10 py-7 transition-colors hover:border-ember/60 md:grid-cols-[auto_0.4fr_0.6fr] md:gap-10 md:py-9"
                >
                  <span className="mono text-bone/30 transition-colors group-hover:text-ember">
                    {n}
                  </span>
                  <h3 className="display text-3xl text-bone transition-transform duration-500 group-hover:translate-x-2 md:text-4xl">
                    {title}
                  </h3>
                  <p className="col-span-2 max-w-md text-sm leading-relaxed text-bone/45 md:col-span-1">
                    {desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------ projects ---------------------------- */}
        <section id="projects" className="relative py-24 md:py-36">
          <div className="mx-auto max-w-[1500px] px-6 md:px-8">
            <div className="grid gap-6 md:grid-cols-[0.6fr_0.4fr] md:items-end">
              <h2 className="display text-[13vw] leading-[0.86] text-bone md:text-[6vw]">
                <span className="line-mask">
                  <span data-reveal className="block">
                    Selected work
                  </span>
                </span>
              </h2>
              <p data-fade className="pb-2 text-sm leading-relaxed text-bone/50 md:text-right">
                Four projects, four cities. Sample data — the real portfolio is elsewhere.
              </p>
            </div>

            <div data-stagger className="mt-14 grid gap-6 md:grid-cols-2">
              {projects.map((p, i) => (
                <article
                  key={p.name}
                  data-stagger-item
                  className={`group relative border border-bone/10 bg-ink/80 p-6 transition-colors hover:border-ember/70 md:p-8 ${
                    i % 2 === 1 ? "md:translate-y-14" : ""
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <span className="mono text-bone/30">{p.year}</span>
                    <span className="mono text-ember">{p.levels}</span>
                  </div>
                  <h3 className="display mt-16 text-4xl leading-none text-bone md:mt-24 md:text-5xl">
                    {p.name}
                  </h3>
                  <div className="mt-4 flex items-center justify-between border-t border-bone/10 pt-4">
                    <span className="mono text-bone/45">{p.type}</span>
                    <span className="text-ember opacity-0 transition-opacity group-hover:opacity-100">
                      ↗
                    </span>
                  </div>
                </article>
              ))}
            </div>
            <div className="md:h-14" />
          </div>
        </section>

        {/* ------------------------------- the walk ---------------------------- */}
        {/* A band of page that is nothing but the tour. Its height is the length
            of the walk, so a level takes as long to walk as it should however
            tall the rest of the site measures, and the pacing does not change
            when a section is added. The canvas is fixed behind it. */}
        <div data-walk-track aria-hidden="true" className="h-[1300vh] md:h-[2600vh]" />

        {/* ------------------------------ contact ----------------------------- */}
        <section id="contact" className="relative pb-16 pt-24 md:pt-36">
          <div className="mx-auto max-w-[1500px] px-6 md:px-8">
            <p data-side className="mono text-ember">
              04 — Next
            </p>
            <h2 className="display mt-6 text-[17vw] leading-[0.84] text-bone md:text-[11vw]">
              <span className="line-mask">
                <span data-reveal className="block">
                  Let&rsquo;s build.
                </span>
              </span>
            </h2>
            <div className="mt-12 grid gap-10 border-t border-bone/10 pt-8 md:grid-cols-3">
              <div data-fade>
                <div className="mono text-bone/40">Email</div>
                <a
                  href="mailto:build@strata.group"
                  className="mt-2 block text-lg text-bone underline decoration-ember decoration-2 underline-offset-4 transition-colors hover:text-ember"
                >
                  build@strata.group
                </a>
              </div>
              <div data-fade>
                <div className="mono text-bone/40">Studio</div>
                <p className="mt-2 text-lg text-bone/80">
                  14 El Horreya Ave
                  <br />
                  Alexandria, Egypt
                </p>
              </div>
              <div data-fade>
                <div className="mono text-bone/40">Hours</div>
                <p className="mt-2 text-lg text-bone/80">
                  Sun–Thu, 08:00–18:00
                  <br />
                  Site visits by appointment
                </p>
              </div>
            </div>

            <footer className="mt-20 flex flex-col gap-4 border-t border-bone/10 pt-6 md:flex-row md:items-center md:justify-between">
              <p className="mono text-bone/30">
                STRATA is a fictional company — a demo, not a client list
              </p>
              <p className="mono text-bone/30">
                Built by{" "}
                <a
                  href="https://magdy-frontend-portfolio.vercel.app/"
                  className="text-bone/60 transition-colors hover:text-ember"
                >
                  Magdy Jacob
                </a>{" "}
                · three.js + GSAP
              </p>
            </footer>
          </div>
        </section>
      </main>

      <Hud />
    </>
  );
}
