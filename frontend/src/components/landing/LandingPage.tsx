"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import NetworkField from "@/components/Networkfield";

const faqs: { q: string; a: ReactNode }[] = [
  { q: "How accurate are the citations?", a: "Sykra links claims to papers retrieved from your library or the open literature, so you can inspect the source behind every answer. Always review important conclusions before publishing." },
  { q: "Is my research data private?", a: <>Your workspace is private to you. We do not sell your data, and we do not use your uploaded documents or reports to train public models. Read the full <Link href="/privacy" className="font-semibold text-forest underline underline-offset-4">Privacy Policy</Link> for details.</> },
  { q: "Where does Sykra search?", a: "Literature mode searches OpenAlex, arXiv and Europe PMC. Uploaded documents mode stays inside your own PDFs, and Blend mode combines both." },
  { q: "What file types can I upload?", a: "PDF is supported today, with more research formats planned. You can also search the open literature without uploading anything." },
  { q: "Can I edit the generated report?", a: "Yes. Reports stream into a dedicated Research Paper Editor, where you can edit by hand or ask Sykra to rewrite, shorten or restructure any section." },
  { q: "Is there a free tier?", a: "You can try Sykra without a credit card. Current plan limits are shown inside the app." },
  { q: "How is this different from a general chatbot?", a: "Sykra is built around evidence: your papers, scholarly search, visible sources, and exportable answers, not confident-sounding guesses." },
  { q: "What can I export?", a: "Reports export as a standard PDF or an academic PDF typeset in LaTeX, with references included." },
  { q: "Who is Sykra for?", a: <>Researchers, graduate students, analysts, and anyone who needs to move from a question to defensible evidence faster. See our <Link href="/terms" className="font-semibold text-forest underline underline-offset-4">Terms and Conditions</Link> for how the service can be used.</> },
];

const steps = [
  { num: "01", title: "Ask & Research", text: "Ask using your uploaded documents, the open literature, or both. Choose a normal answer for speed or a researched answer for a detailed, cited response. References always come last." },
  { num: "02", title: "Live Report", text: "Watch your report take shape in the Research Paper Editor, then refine it by hand or with AI and export it as a standard or LaTeX academic PDF." },
  { num: "03", title: "Knowledge Graph", text: "Explore how papers connect through methods, datasets, authors and concepts. Spot relationships between studies and gaps worth researching." },
  { num: "04", title: "Sykra Studio", text: "Create graphs, data flow diagrams, flowcharts, research frameworks and system architecture diagrams on a dedicated canvas." },
];

const pipeline: { title: string; text: string }[] = [
  { title: "Planning", text: "Breaks your question into focused sub-queries and a research plan." },
  { title: "Retrieval", text: "Searches OpenAlex, arXiv, Europe PMC and your own documents." },
  { title: "Ranking", text: "Orders sources by how well they answer each sub-question." },
  { title: "Synthesis", text: "Writes the answer from the evidence that was actually retrieved." },
  { title: "Validation", text: "Checks claims against their sources before you see them. Anything unsupported goes back for revision." },
  { title: "Citation", text: "Adds full citations and a reference list at the end." },
];

const capabilities = [
  { label: "Cited answers" },
  { label: "Three research modes" },
  { label: "Live reports" },
  { label: "Knowledge graph" },
  { label: "Sykra Studio" },
];

const RULE = "border-[#163832]/15";
const STAGE_H = 880;
const stepPositions = [
  { x: 100, y: 320 },
  { x: 370, y: 485 },
  { x: 640, y: 650 },
  { x: 910, y: 815 },
] as const;
const WAVE_SATS: { x: number; y: number; to: number[] }[] = [
  { x: 40, y: 440, to: [0] }, { x: 60, y: 600, to: [0] }, { x: 200, y: 470, to: [0, 1] },
  { x: 300, y: 640, to: [1, 2] }, { x: 470, y: 560, to: [1, 2] }, { x: 560, y: 780, to: [2, 3] },
  { x: 760, y: 700, to: [2, 3] }, { x: 1000, y: 860, to: [3] }, { x: 1060, y: 700, to: [3] }, { x: 1150, y: 780, to: [3] },
];
const PATH_D = "M0 240 C45 240 55 320 100 320 C235 320 235 485 370 485 C505 485 505 650 640 650 C775 650 775 815 910 815 C985 815 1010 840 1090 845";
const GRAIN = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .1  0 0 0 0 .22  0 0 0 0 .15  0 0 0 .55 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;

const css = `.sk-page{background:#F0F7F2;color:#0B2B26}
.sk-hero-bg{background:radial-gradient(52% 42% at 10% 0%,#FBFEFB 0%,transparent 62%),radial-gradient(58% 48% at 92% 6%,#DAF1DE 0%,transparent 66%),radial-gradient(72% 60% at 50% 100%,#C4DFCC 0%,transparent 72%),linear-gradient(180deg,#EFF7F1 0%,#E6F2E9 100%)}
.sk-soft-a{background:radial-gradient(50% 70% at 100% 0%,#F3FAF5 0%,transparent 70%),radial-gradient(45% 65% at 0% 100%,#DCEDE1 0%,transparent 70%),#EBF5EE}
.sk-soft-b{background:radial-gradient(50% 70% at 0% 0%,#F3FAF5 0%,transparent 68%),radial-gradient(50% 70% at 100% 100%,#D8EADF 0%,transparent 70%),#E9F4EC}
.sk-panel{background:radial-gradient(70% 70% at 12% 8%,#F4FBF6 0%,transparent 60%),radial-gradient(75% 75% at 92% 92%,#A9C9B4 0%,transparent 70%),#D5E8DB}
.sk-grain::after{content:"";position:absolute;inset:0;pointer-events:none;opacity:.26;mix-blend-mode:multiply;background-image:${GRAIN}}
.sk-blob{position:absolute;border-radius:9999px;filter:blur(70px);animation:sk-drift 22s ease-in-out infinite alternate;will-change:transform}
.sk-eyebrow{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#235347}
.sk-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;border-radius:9999px;padding:.75rem 1.3rem;font-size:.9rem;font-weight:600;line-height:1;transition:background-color .2s,border-color .2s;cursor:pointer}
.sk-btn:focus-visible{outline:2px solid #235347;outline-offset:2px}
.sk-btn-primary{background:#C8643F;color:#FDF6F1;border:1px solid #C8643F}
.sk-btn-primary:hover{background:#B3562F;border-color:#B3562F}
.sk-btn-secondary{background:rgba(255,255,255,.55);color:#0B2B26;border:1px solid rgba(18,40,29,.28)}
.sk-btn-secondary:hover{background:rgba(255,255,255,.85);border-color:rgba(18,40,29,.5)}
.sk-btn-sm{padding:.6rem 1.05rem;font-size:.85rem}
@keyframes sk-drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(60px,40px,0) scale(1.15)}}
.sk-flow{stroke-dasharray:5 7;animation:sk-flow .9s linear infinite}
.sk-ping{transform-box:fill-box;transform-origin:center;animation:sk-ping 1.8s ease-out infinite}
@keyframes sk-flow{to{stroke-dashoffset:-12}}
@keyframes sk-ping{0%{transform:scale(1);opacity:.55}100%{transform:scale(1.9);opacity:0}}
@media (prefers-reduced-motion:reduce){.sk-blob,.sk-flow,.sk-ping{animation:none}}`;

function LandingStyles() {
  return <style>{css}</style>;
}

function BrandLogo({ size }: { size: "navbar" | "footer" }) {
  return <span className="inline-flex items-center gap-2.5">
    <img src="/sykra-logo.svg" alt="" width={size === "navbar" ? 30 : 34} height={size === "navbar" ? 30 : 34} className={`${size === "navbar" ? "h-[30px] w-[30px]" : "h-[34px] w-[34px]"} shrink-0 object-contain`} />
    <span className="font-serif text-[20px] font-medium tracking-tight text-ink max-[400px]:hidden">Sykra Research</span>
  </span>;
}

function LogoLink({ size }: { size: "navbar" | "footer" }) {
  return <Link href="/" aria-label="Sykra Research home" className="inline-flex items-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><BrandLogo size={size} /></Link>;
}

function Container({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  return <div id={id} className={`mx-auto w-full max-w-7xl px-6 lg:px-8 ${className}`}>{children}</div>;
}

function Eyebrow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`sk-eyebrow ${className}`}>{children}</p>;
}

function GradientBackdrop({ network }: { network?: "hero" | "section" | "banner" }) {
  return <div aria-hidden="true" className="sk-hero-bg sk-grain absolute inset-0 -z-10 overflow-hidden">
    <div className="sk-blob" style={{ left: "-8%", top: "-10%", width: "46vw", height: "46vw", background: "rgba(218,241,222,.9)" }} />
    <div className="sk-blob" style={{ right: "-10%", top: "4%", width: "44vw", height: "44vw", background: "rgba(142,182,155,.45)", animationDelay: "-7s" }} />
    <div className="sk-blob" style={{ left: "28%", bottom: "-18%", width: "52vw", height: "40vw", background: "rgba(35,83,71,.16)", animationDelay: "-13s" }} />
    {network && <NetworkField variant={network} />}
  </div>;
}

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#pipeline", label: "Pipeline" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#faq", label: "FAQ" },
];

function Navbar() {
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const base = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:8000/api").replace(/\/$/, "");
    fetch(`${base}/auth/me`, { credentials: "include" })
      .then((response) => setSignedIn(response.ok))
      .catch(() => setSignedIn(false));

    const handleScroll = () => setScrolled(window.scrollY > 8);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const appHref = signedIn ? "/app/dashboard" : "/app";

  return (
    <header
      className={`sticky top-0 z-50 transition-colors ${
        scrolled
          ? "border-b border-[#163832]/15 bg-[#eef7f0]/95 backdrop-blur-md"
          : "border-b border-transparent bg-transparent"
      }`}
    >
      <Container className="grid h-[72px] grid-cols-[1fr_auto_1fr] items-center gap-4">
        <LogoLink size="navbar" />
        
        <nav className="hidden items-center gap-1 rounded-full border border-[#163832]/15 bg-white/60 p-1.5 md:flex">
          {NAV_LINKS.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              className="rounded-full px-4 py-1.5 text-[13px] font-medium text-[#40584C] transition hover:bg-[#163832]/10 hover:text-ink"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-5 justify-self-end md:flex">
          {signedIn ? (
            <Link href="/app/dashboard" className="text-sm font-semibold text-[#40584C] hover:text-ink">
              Dashboard
            </Link>
          ) : (
            <Link href="/login" className="text-sm font-semibold text-[#40584C] hover:text-ink">
              Login
            </Link>
          )}
          <Link href={appHref} className="sk-btn sk-btn-primary sk-btn-sm">
            Open App <span aria-hidden="true">→</span>
          </Link>
        </div>
        
        <button
          className="justify-self-end rounded-md p-2 text-sm font-semibold text-ink md:hidden"
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen(!open)}
        >
          {open ? "Close" : "Menu"}
        </button>
      </Container>

      {open && (
        <div className="border-t border-[#163832]/15 bg-[#eef7f0] md:hidden">
          <Container className="py-4">
            <nav className="flex flex-col gap-4 text-sm font-semibold text-ink">
              {NAV_LINKS.map(({ href, label }) => (
                <a key={href} href={href} onClick={() => setOpen(false)}>
                  {label}
                </a>
              ))}
              {!signedIn && <Link href="/login">Login</Link>}
              {signedIn && <Link href="/app/dashboard">Dashboard</Link>}
              <Link href={appHref} className="sk-btn sk-btn-primary sk-btn-sm w-fit">
                Open App <span aria-hidden="true">→</span>
              </Link>
            </nav>
          </Container>
        </div>
      )}
    </header>
  );
}

function Hero() {
  return <section className="relative isolate -mt-[68px] overflow-hidden pt-[68px]">
    <GradientBackdrop network="hero" />
    <Container className="relative pb-16 pt-14 text-center sm:pb-20 sm:pt-16">
      <Eyebrow className="inline-flex items-center gap-2.5"><span className="h-1.5 w-1.5 bg-accent-landing" aria-hidden="true" />Agentic research workspace</Eyebrow>
      <h1 className="mx-auto mt-6 max-w-4xl font-serif text-[34px] leading-[1.1] tracking-[-0.03em] text-ink sm:text-5xl lg:text-[56px]">
        Your Entire Research Journey, <em className="italic text-accent">Reimagined.</em>
      </h1>
      <p className="mx-auto mt-5 max-w-xl font-serif text-lg text-forest sm:text-xl">One intelligent workspace. Every step of research.</p>
      <p className="mx-auto mt-4 max-w-lg text-sm leading-6 text-[#40584C] sm:text-base sm:leading-7">Discover literature, ground every answer in real papers, watch your report write itself, and map it all with citations you can check.</p>
      <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Link href="/app" className="sk-btn sk-btn-primary px-6 py-3.5">Open App <span aria-hidden="true">→</span></Link>
        <a href="#demo" className="sk-btn sk-btn-secondary px-6 py-3.5"><span aria-hidden="true">▶</span> Watch demo</a>
      </div>
      <p className="mt-4 text-xs font-medium text-[#40584C]">No credit card <span className="mx-2 text-forest">/</span> Every answer cited</p>
      <DemoPreview />
    </Container>
  </section>;
}

function DemoPreview() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const start = () => {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    video.muted = false;
    video.play().catch(() => { video.muted = true; video.play().catch(() => undefined); });
  };
  return <div id="demo" className="relative mx-auto mt-14 max-w-5xl scroll-mt-24 text-left">
    <div className="rounded-xl border border-[#163832]/20 bg-white/50 p-2 backdrop-blur-md">
      <div className="relative overflow-hidden rounded-lg bg-[#D5E8DB]">
        <video ref={videoRef} className="block aspect-video w-full object-cover" controls={started} muted playsInline preload="metadata" onEnded={() => setStarted(false)}><source src="/demo.mp4#t=0.1" type="video/mp4" />Your browser does not support embedded video.</video>
        {!started && <button type="button" aria-label="Play demo video" onClick={start} className="group absolute inset-0 grid place-items-center bg-transparent transition-colors hover:bg-[#0B2B26]/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"><span className="grid h-14 w-14 place-items-center rounded-full border border-[#FDF6F1]/60 bg-[#0B2B26]/85 text-[#FDF6F1] backdrop-blur-sm transition-transform group-hover:scale-105"><svg viewBox="0 0 24 24" className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg></span></button>}
      </div>
    </div>
  </div>;
}

function Band() {
  return <section className={`border-b ${RULE} bg-[#EBF5EE]`}>
    <Container className="flex flex-wrap items-center justify-between gap-x-10 gap-y-3 py-5">
      <Eyebrow>Built for research</Eyebrow>
      <ul className="flex flex-wrap gap-x-7 gap-y-2 text-[13px] font-medium text-ink">
        {capabilities.map(({ label }) => <li key={label} className="inline-flex items-center gap-2.5"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-forest/60" />{label}</li>)}
      </ul>
    </Container>
    <div className={`border-t ${RULE}`}>
      <Container className="py-3 text-center text-[11px] font-medium uppercase tracking-[0.18em] text-[#40584C]">
        Searching <span className="text-forest">OpenAlex</span> <span className="mx-2">/</span> <span className="text-forest">arXiv</span> <span className="mx-2">/</span> <span className="text-forest">Europe PMC</span> <span className="mx-2">/</span> <span className="text-forest">Your PDFs</span>
      </Container>
    </div>
  </section>;
}

function Problem() {
  const rows = [
    ["Scattered PDFs", "The answer is somewhere in six tabs, three folders, and an old download.", "Hours disappear before the real work begins."],
    ["Unclear citations", "A polished answer with a source that doesn’t quite say it.", "Your credibility takes the hit."],
    ["Missed connections", "The important paper never made it into your search results.", "Good ideas arrive too late."],
  ];
  return <section className="sk-soft-a py-16 sm:py-24">
    <Container className="grid gap-10 lg:grid-cols-[5fr_7fr] lg:gap-16">
      <div>
        <Eyebrow>The hidden cost of scattered research</Eyebrow>
        <h2 className="mt-4 font-serif text-3xl leading-[1.1] tracking-tight text-ink sm:text-4xl">Your best thinking shouldn’t get lost in the hunt.</h2>
      </div>
      <ol className={`border-t ${RULE}`}>
        {rows.map(([title, text, cost], i) => <li key={title} className={`grid gap-3 border-b ${RULE} py-6 sm:grid-cols-[3.5rem_1fr]`}>
          <span className="font-mono text-xs font-semibold text-forest">0{i + 1}</span>
          <div>
            <h3 className="font-serif text-xl text-ink">{title}</h3>
            <p className="mt-1.5 text-sm leading-6 text-[#40584C]">{text}</p>
            <p className="mt-2.5 text-sm font-semibold text-forest">{cost}</p>
          </div>
        </li>)}
      </ol>
    </Container>
  </section>;
}

type FeatureItem = { title: string; text: string };

function FeatureRow({ title, subtitle, items, flip = false, children }: { title: string; subtitle: string; items: FeatureItem[]; flip?: boolean; children: ReactNode }) {
  return <div className={`grid items-center gap-8 lg:gap-14 ${flip ? "lg:grid-cols-[7fr_5fr]" : "lg:grid-cols-[5fr_7fr]"}`}>
    <div className={flip ? "lg:order-2" : ""}>
      <h3 className="font-serif text-2xl leading-tight tracking-tight text-ink sm:text-3xl">{title}</h3>
      <p className="mt-2.5 text-sm leading-6 text-[#40584C] sm:text-base sm:leading-7">{subtitle}</p>
      <ul className={`relative mt-6 border-y ${RULE}`}>
        <span aria-hidden="true" className="absolute bottom-5 left-[3px] top-5 w-px bg-[#163832]/20" />
        {items.map(({ title: itemTitle, text }) => <li key={itemTitle} className={`relative border-b ${RULE} py-3.5 pl-7 last:border-b-0`}>
          <span aria-hidden="true" className="absolute left-0 top-[1.15rem] h-[7px] w-[7px] rounded-full border border-forest bg-[#EBF5EE]" />
          <p className="text-sm font-semibold text-ink">{itemTitle}</p><p className="mt-1 text-sm leading-6 text-[#40584C]">{text}</p>
        </li>)}
      </ul>
      <Link href="/app" className="mt-6 inline-flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-forest transition hover:text-accent-landing">Try it in the app <span aria-hidden="true">→</span></Link>
    </div>
    <div className={`sk-panel sk-grain relative overflow-hidden rounded-xl border ${RULE} p-4 sm:p-6 ${flip ? "lg:order-1" : ""}`}><div className="relative z-10">{children}</div></div>
  </div>;
}

function Shot({ src, alt, width, height }: { src: string; alt: string; width: number; height: number }) {
  return <figure className={`overflow-hidden rounded-lg border ${RULE} bg-[#EBF5EE]`}>
    <div aria-hidden="true" className={`flex h-6 items-center gap-1.5 border-b ${RULE} bg-[#DDEEE2] px-3`}><span className="h-1.5 w-1.5 rounded-full bg-[#A9C9B4]" /><span className="h-1.5 w-1.5 rounded-full bg-[#A9C9B4]" /><span className="h-1.5 w-1.5 rounded-full bg-[#A9C9B4]" /></div>
    <img src={src} alt={alt} width={width} height={height} loading="lazy" className="block h-auto w-full" />
  </figure>;
}

function Solution() {
  return <section id="features" className="sk-soft-b scroll-mt-24"><Container className="py-16 sm:py-24">
    <div className="max-w-2xl">
      <Eyebrow>One workspace</Eyebrow>
      <h2 className="mt-4 font-serif text-3xl leading-[1.1] tracking-tight text-ink sm:text-4xl">From first question to <span className="underline decoration-accent-landing decoration-[1.5px] underline-offset-8">finished paper.</span></h2>
      <p className="mt-4 text-sm leading-6 text-[#40584C] sm:text-base sm:leading-7">Discover, write, visualize and present without leaving Sykra. Every step shares the same sources, so nothing gets lost between tools.</p>
    </div>
    <div className="mt-14 space-y-16 sm:space-y-24">
      <FeatureRow title="Ask your papers or the open literature." subtitle="Three research modes, each in normal or researched depth." items={[
        { title: "Literature", text: "Search OpenAlex, arXiv and Europe PMC with full citations." },
        { title: "Uploaded documents", text: "Ground every answer in your own PDFs." },
        { title: "Blend", text: "Combine your library with the open literature." },
        { title: "Normal or researched", text: "A concise answer, or a detailed cited write-up. References always come last." },
      ]}><Shot src="/chat.webp" alt="Sykra chat showing a direct answer next to a library of cited papers" width={1600} height={910} /></FeatureRow>
      <FeatureRow flip title="Watch your report take shape." subtitle="Live generation in a dedicated Research Paper Editor." items={[
        { title: "Live generation", text: "Sections stream into the editor as they are written." },
        { title: "Edit by hand", text: "Format and rewrite directly in a familiar paper editor." },
        { title: "Edit with AI", text: "Ask Sykra to shorten a section, fix a heading or remove a table." },
        { title: "Standard or LaTeX PDF", text: "Export for sharing, or typeset for papers and theses." },
      ]}><Shot src="/report.png" alt="Sykra Research Paper Editor with a live report and an AI editing panel" width={1600} height={910} /></FeatureRow>
      <FeatureRow title="See how papers connect." subtitle="An explorable graph of papers, methods and datasets." items={[
        { title: "Methods and datasets", text: "See how papers connect and which methods and datasets they use." },
        { title: "Topic clusters", text: "Related papers are grouped by subject and sized by influence." },
        { title: "Ask the graph", text: "Search the graph in plain language." },
        { title: "Trace paths", text: "Follow a route between any two papers." },
      ]}><Shot src="/graph.webp" alt="Sykra knowledge graph linking papers, topics, methods and datasets" width={1600} height={911} /></FeatureRow>
      <FeatureRow flip title="Build diagrams in Sykra Studio." subtitle="A drag-and-drop canvas for flowcharts, DFDs and architecture." items={[
        { title: "Flowcharts and DFDs", text: "Draw processes and data flows as you think them through." },
        { title: "Graphs and architecture", text: "Research frameworks and system architecture diagrams." },
        { title: "By hand or with AI", text: "Place shapes yourself, or describe a change and let Sykra apply it." },
        { title: "Saved history", text: "Reopen and continue earlier diagrams." },
      ]}><Shot src="/studio.png" alt="Sykra Studio diagram canvas with a shape library" width={1600} height={909} /></FeatureRow>
    </div>
  </Container></section>;
}

const ACCENT = "#C8643F";
const NET_MAIN = [
  { x: 70, y: 340, ly: 48 }, { x: 205, y: 200, ly: 48 }, { x: 340, y: 350, ly: 48 },
  { x: 470, y: 210, ly: -34 }, { x: 570, y: 350, ly: 48 }, { x: 640, y: 150, ly: -34 },
] as const;
const NET_SOURCES = [
  { x: 95, y: 70, label: "OpenAlex" }, { x: 250, y: 40, label: "arXiv" },
  { x: 345, y: 105, label: "Europe PMC" }, { x: 60, y: 185, label: "Your PDFs" },
] as const;
const NET_SATS: { x: number; y: number; to: number[] }[] = [
  { x: 30, y: 260, to: [0] }, { x: 140, y: 410, to: [0, 2] }, { x: 150, y: 300, to: [0, 1] },
  { x: 300, y: 270, to: [1, 2] }, { x: 260, y: 425, to: [2] }, { x: 410, y: 425, to: [2, 4] },
  { x: 410, y: 300, to: [2, 3] }, { x: 525, y: 110, to: [3, 5] }, { x: 570, y: 235, to: [3, 4, 5] },
  { x: 665, y: 290, to: [4, 5] }, { x: 665, y: 60, to: [5] }, { x: 590, y: 60, to: [5] },
];

function PipelineNetwork({ active, onSelect }: { active: number; onSelect: (i: number) => void }) {
  return <svg viewBox="0 0 700 470" className="block h-auto w-full" role="img" aria-label="Network of the six stages every question passes through">
    {NET_SATS.map((p, i) => p.to.map((t) => <line key={`${i}-${t}`} x1={p.x} y1={p.y} x2={NET_MAIN[t].x} y2={NET_MAIN[t].y} stroke="rgba(22,56,50,.12)" strokeWidth="1" />))}
    {NET_SATS.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r="3.5" fill="rgba(22,56,50,.24)" />)}
    {NET_SOURCES.map((p) => <line key={p.label} x1={p.x} y1={p.y} x2={NET_MAIN[1].x} y2={NET_MAIN[1].y} stroke={active === 1 ? ACCENT : "rgba(22,56,50,.25)"} strokeWidth="1.25" className={active === 1 ? "sk-flow" : ""} />)}
    {NET_MAIN.slice(0, -1).map((a, i) => {
      const b = NET_MAIN[i + 1];
      const reached = active >= i + 1;
      return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={reached ? ACCENT : "rgba(22,56,50,.25)"} strokeWidth={reached ? 2.25 : 1.5} className={active === i + 1 ? "sk-flow" : ""} />;
    })}
    <path d="M548 344 C480 352 448 300 458 234" fill="none" stroke={active >= 4 ? ACCENT : "rgba(22,56,50,.3)"} strokeWidth="1.5" strokeDasharray="4 5" />
    {NET_SOURCES.map((p) => <g key={p.label}>
      <circle cx={p.x} cy={p.y} r="6" fill={active === 1 ? ACCENT : "#EBF5EE"} stroke={active === 1 ? ACCENT : "rgba(22,56,50,.4)"} strokeWidth="1.5" />
      <text x={p.x} y={p.y - 15} textAnchor="middle" fontSize="13" className="font-mono max-sm:hidden" fill="#235347">{p.label}</text>
    </g>)}
    {NET_MAIN.map((n, i) => {
      const on = active === i, reached = active >= i;
      return <g key={i} className="cursor-pointer" onMouseEnter={() => onSelect(i)} onClick={() => onSelect(i)}>
        {on && <circle cx={n.x} cy={n.y} r="22" fill="none" stroke={ACCENT} strokeWidth="2" className="sk-ping" />}
        <circle cx={n.x} cy={n.y} r="22" fill={on ? ACCENT : "#EBF5EE"} stroke={reached ? ACCENT : "rgba(22,56,50,.35)"} strokeWidth="1.75" />
        <text x={n.x} y={n.y} dy=".35em" textAnchor="middle" fontSize="12" fontWeight="600" className="font-mono" fill={on ? "#FDF6F1" : "#235347"}>0{i + 1}</text>
        <text x={n.x} y={n.y + n.ly} textAnchor="middle" fontSize="20" className="font-serif" fill={on ? "#0B2B26" : "rgba(18,40,29,.55)"}>{pipeline[i].title}</text>
      </g>;
    })}
  </svg>;
}

function Pipeline() {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (paused || !inView || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setActive((a) => (a + 1) % pipeline.length), 2800);
    return () => clearInterval(t);
  }, [paused, inView]);
  const pick = (i: number) => setActive(i);
  return <section ref={ref} id="pipeline" className="sk-soft-a scroll-mt-24">
    <Container className="py-16 sm:py-24">
      <div className="grid items-center gap-10 lg:grid-cols-[5fr_7fr] lg:gap-16" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <div>
          <Eyebrow>Under the hood</Eyebrow>
          <h2 className="mt-4 font-serif text-3xl leading-[1.1] tracking-tight text-ink sm:text-4xl">From one question to a checked, cited answer.</h2>
          <p className="mt-4 text-sm leading-6 text-[#40584C] sm:text-base sm:leading-7">Six connected stages run behind every question. Follow the signal from your first query to the final reference.</p>
          <ol className={`mt-8 border-t ${RULE}`}>
            {pipeline.map(({ title, text }, i) => {
              const on = active === i;
              return <li key={title} className={`border-b ${RULE}`}>
                <button type="button" onClick={() => pick(i)} onFocus={() => pick(i)} aria-current={on} className="grid w-full grid-cols-[2.25rem_1fr] items-baseline py-3.5 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                  <span className={`font-mono text-xs font-semibold transition-colors ${on ? "text-accent-landing" : "text-forest"}`}>0{i + 1}</span>
                  <span>
                    <span className={`block font-serif text-xl transition-colors ${on ? "text-ink" : "text-ink/55"}`}>{title}</span>
                    <span className={`grid transition-[grid-template-rows,opacity] duration-500 ${on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}><span className="overflow-hidden"><span className="block pt-1.5 text-sm leading-6 text-[#40584C]">{text}</span></span></span>
                  </span>
                </button>
              </li>;
            })}
          </ol>
        </div>
        <div className={`sk-panel sk-grain relative overflow-hidden rounded-xl border ${RULE} p-4 sm:p-6`}>
          <div className="relative z-10">
            <PipelineNetwork active={active} onSelect={pick} />
            <div className="mt-2 flex justify-between font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-forest"><span>Stage 0{active + 1} / 06</span><span>{pipeline[active].title}</span></div>
          </div>
        </div>
      </div>
    </Container>
  </section>;
}

function useScrollProgress<T extends HTMLElement>(ref: { current: T | null }, anchor = 0.65) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.height === 0) { setProgress(0); return; }
      const next = Math.min(1, Math.max(0, (window.innerHeight * anchor - rect.top) / rect.height));
      setProgress((prev) => (Math.abs(prev - next) < 0.002 ? prev : next));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, anchor]);
  return progress;
}

function StepNode({ active }: { active: boolean }) {
  return <span className={`block h-5 w-5 rounded-full border-2 transition-colors duration-500 ${active ? "border-accent-landing bg-accent-landing shadow-[0_0_0_4px_rgba(200,100,63,.14)]" : "border-[#163832]/25 bg-white"}`} />;
}

function WavePath() {
  const stageRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const progress = useScrollProgress(stageRef);
  const [stops, setStops] = useState<number[]>([0.1, 0.36, 0.62, 0.88]);
  useEffect(() => {
    const measure = () => {
      const path = pathRef.current;
      if (!path) return;
      try {
        const total = path.getTotalLength();
        if (!total) return;
        const samples = 500;
        setStops(stepPositions.map(({ x, y }) => {
          let best = 0;
          let bestDist = Infinity;
          for (let i = 0; i <= samples; i++) {
            const pt = path.getPointAtLength((total * i) / samples);
            const dist = (pt.x - x) ** 2 + (pt.y - y) ** 2;
            if (dist < bestDist) { bestDist = dist; best = i / samples; }
          }
          return best;
        }));
      } catch { /* path not rendered yet */ }
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return <div ref={stageRef} className="relative mt-12 hidden xl:block" style={{ height: STAGE_H }}>
    <svg className="absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 1216 ${STAGE_H}`} aria-hidden="true">
      {WAVE_SATS.map((p, i) => p.to.map((t) => <line key={`l${i}-${t}`} x1={p.x} y1={p.y} x2={stepPositions[t].x} y2={stepPositions[t].y} stroke="rgba(22,56,50,.11)" strokeWidth="1" />))}
      {WAVE_SATS.map((p, i) => <circle key={`c${i}`} cx={p.x} cy={p.y} r="3.5" fill="rgba(22,56,50,.18)" />)}
      <path ref={pathRef} d={PATH_D} fill="none" stroke="rgba(22,56,50,.22)" strokeWidth="2.5" strokeLinecap="round" />
      <path d={PATH_D} pathLength={1} fill="none" stroke="var(--accent-landing)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="1 1" strokeDashoffset={1 - progress} style={{ opacity: progress > 0.004 ? 1 : 0 }} />
    </svg>
    {steps.map((step, i) => {
      const { x, y } = stepPositions[i];
      const active = progress >= stops[i] - 0.01;
      return <div key={step.num}>
        <div className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }}><StepNode active={active} /></div>
        <div className={`absolute w-[236px] transition-all duration-500 ${active ? "translate-y-0 opacity-100" : "translate-y-2 opacity-40"}`} style={{ left: x + 22, bottom: STAGE_H - y + 14 }}>
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-6 right-0 select-none font-serif text-[88px] leading-none text-[#163832]/10">{step.num}</span>
          <div className="relative"><h3 className="text-[15px] font-semibold text-ink">{step.title}</h3><p className="mt-1.5 text-sm leading-6 text-[#40584C]">{step.text}</p></div>
        </div>
      </div>;
    })}
  </div>;
}

function VerticalPath() {
  const listRef = useRef<HTMLOListElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const progress = useScrollProgress(trackRef);
  const [stops, setStops] = useState<number[]>([0, 0.33, 0.66, 1]);
  useEffect(() => {
    const measure = () => {
      const list = listRef.current;
      const track = trackRef.current;
      if (!list || !track || !track.offsetHeight) return;
      const items = Array.from(list.querySelectorAll<HTMLElement>("[data-step]"));
      setStops(items.map((el) => el.offsetTop / track.offsetHeight));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return <ol ref={listRef} className="relative mx-auto mt-10 max-w-xl space-y-8 xl:hidden">
    <span ref={trackRef} aria-hidden="true" className="absolute bottom-[14px] left-[10px] top-[14px] w-0.5 -translate-x-1/2 bg-[#163832]/20">
      <span className="block h-full w-full origin-top bg-accent-landing" style={{ transform: `scaleY(${progress})` }} />
    </span>
    {steps.map((step, i) => {
      const active = progress >= stops[i] - 0.01;
      return <li key={step.num} data-step className="relative flex gap-4">
        <div className="relative z-10 shrink-0 pt-0.5"><StepNode active={active} /></div>
        <div className={`relative pt-0.5 transition-opacity duration-500 ${active ? "opacity-100" : "opacity-50"}`}>
          <span aria-hidden="true" className="pointer-events-none absolute -top-2 right-0 select-none font-serif text-6xl leading-none text-[#163832]/10">{step.num}</span>
          <h3 className="relative text-[15px] font-semibold text-ink">{step.title}</h3><p className="relative mt-1.5 text-sm leading-6 text-[#40584C]">{step.text}</p>
        </div>
      </li>;
    })}
  </ol>;
}

function HowItWorks() {
  return <section id="how-it-works" className={`sk-soft-b scroll-mt-24 overflow-hidden border-y ${RULE}`}><Container className="py-16 sm:py-24">
    <div className="text-center">
      <Eyebrow>How it works</Eyebrow>
      <h2 className="mt-4 font-serif text-3xl tracking-tight text-ink sm:text-4xl">How Sykra Research works.</h2>
      <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-[#40584C] sm:text-base sm:leading-7">From your first question to a finished, citable piece of research.</p>
    </div>
    <WavePath />
    <VerticalPath />
  </Container></section>;
}

function FAQ() {
  const [active, setActive] = useState<number | null>(0);
  return <section id="faq" className="scroll-mt-24 bg-[#EBF5EE]"><Container className="py-16 sm:py-24"><div className="mx-auto max-w-3xl">
    <div className="text-center"><Eyebrow>Questions, answered</Eyebrow><h2 className="mt-4 font-serif text-3xl tracking-tight text-ink sm:text-4xl">Before you begin.</h2></div>
    <div className={`mt-10 divide-y divide-[#163832]/15 border-y ${RULE}`}>{faqs.map(({ q, a }, i) => <div key={q}>
      <button className="flex w-full items-center justify-between gap-6 py-4 text-left text-[15px] font-semibold text-ink" onClick={() => setActive(active === i ? null : i)} aria-expanded={active === i}>{q}<span aria-hidden="true" className="shrink-0 font-mono text-lg leading-none text-[#40584C]">{active === i ? "−" : "+"}</span></button>
      {active === i && <p className="max-w-2xl pb-4 pr-10 text-sm leading-6 text-[#40584C]">{a}</p>}
    </div>)}</div>
  </div></Container></section>;
}

function Footer() {
  const product: [string, string][] = [["Features", "#features"], ["Pipeline", "#pipeline"], ["How it works", "#how-it-works"], ["Open app", "/app"]];
  const legal: [string, string][] = [["Privacy Policy", "/privacy"], ["Terms and Conditions", "/terms"]];
  return <footer className="relative isolate overflow-hidden text-ink">
    <GradientBackdrop network="banner" />
    <Container id="final-cta" className={`relative border-b ${RULE} py-16 text-center sm:py-24`}>
      <Eyebrow>Make the next question count</Eyebrow>
      <h2 className="mx-auto mt-5 max-w-3xl font-serif text-3xl leading-[1.08] tracking-tight sm:text-5xl lg:text-[52px]">Your entire research journey, <em className="italic text-accent">one intelligent workspace.</em></h2>
      <Link href="/app" className="sk-btn sk-btn-primary mt-8 px-6 py-3.5">Open App <span aria-hidden="true">→</span></Link>
    </Container>
    <Container className="relative grid gap-10 py-10 lg:grid-cols-[1.6fr_1fr_1fr]">
      <div><LogoLink size="footer" /><p className="mt-3 max-w-xs text-sm leading-6 text-[#40584C]">A calmer, more credible way to move through research.</p></div>
      <div>
        <h3 className="sk-eyebrow">Product</h3>
        <div className="mt-3 space-y-2.5 text-sm text-[#40584C]">{product.map(([label, href]) => <a key={label} href={href} className="block transition hover:text-ink">{label}</a>)}</div>
      </div>
      <div>
        <h3 className="sk-eyebrow">Legal</h3>
        <div className="mt-3 space-y-2.5 text-sm text-[#40584C]">{legal.map(([label, href]) => <Link key={label} href={href} className="block transition hover:text-ink">{label}</Link>)}</div>
      </div>
    </Container>
    <Container className={`relative flex flex-col gap-3 border-t ${RULE} py-4 text-xs text-[#40584C] sm:flex-row sm:justify-between`}>
      <span>© 2026 Sykra Research. All rights reserved.</span><span>Built for evidence-led work.</span>
    </Container>
  </footer>;
}

export default function LandingPage() {
  return <main className="sk-page">
    <LandingStyles />
    <Navbar />
    <Hero />
    <Band />
    <Problem />
    <Solution />
    <Pipeline />
    <HowItWorks />
    <FAQ />
    <Footer />
  </main>;
}