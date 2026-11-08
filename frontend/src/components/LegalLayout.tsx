import Link from "next/link";
import NetworkField from "@/components/Networkfield";

export const LEGAL_CONTACT_EMAIL = "contact@your-domain.com";
export type LegalBlock = string | { list: string[] };
export type LegalSection = { heading: string; blocks: LegalBlock[] };

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const css = `.lg-page{background:#EDF6EF;color:#12281D;min-height:100vh}
.lg-bg{background:radial-gradient(55% 50% at 8% 0%,#F4FBF5 0%,transparent 65%),radial-gradient(55% 50% at 95% 6%,#CFE7D6 0%,transparent 65%),radial-gradient(70% 50% at 50% 100%,#D9ECDF 0%,transparent 70%),#E6F2E8}
.lg-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;border-radius:9999px;padding:.6rem 1.05rem;font-size:.85rem;font-weight:600;line-height:1;background:#C8643F;color:#FDF6F1;border:1px solid #C8643F;transition:background-color .2s}
.lg-btn:hover{background:#B3562F}
.lg-eyebrow{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:#1F5A3F}
.lg-prose p{margin-top:1rem;line-height:1.75;color:#3D5246}
.lg-prose ul{margin-top:1rem;padding-left:1.25rem;list-style:square;color:#3D5246;line-height:1.75}
.lg-prose li{margin-top:.5rem}
.lg-prose a{color:#1F5A3F;text-decoration:underline;text-underline-offset:3px}`;

export default function LegalLayout({
  title, updated, intro, sections, otherHref, otherLabel,
}: {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
  otherHref: string;
  otherLabel: string;
}) {
  return <div className="lg-page">
    <style>{css}</style>
    
    {/* Added sticky top-0 z-50 and a persistent backdrop blur/border for inner pages */}
    <header className="sticky top-0 z-50 border-b border-[#163832]/15 bg-[#EDF6EF]/95 backdrop-blur-md">
      <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-6 lg:px-8">
        <Link href="/" aria-label="Sykra Research home" className="inline-flex items-center gap-2.5">
          <img src="/sykra-logo.svg" alt="" width={30} height={30} className="h-[30px] w-[30px] object-contain" />
          <span className="font-serif text-[20px] font-medium tracking-tight">Sykra Research</span>
        </Link>
        <div className="flex items-center gap-5">
          <Link href="/" className="text-sm font-semibold text-[#40584C] hover:text-[#12281D]">Back to home</Link>
          <Link href="/app" className="lg-btn">Open App</Link>
        </div>
      </div>
    </header>

    <section className="lg-bg relative isolate overflow-hidden border-b border-[#163832]/12">
      <div aria-hidden="true" className="absolute inset-0 -z-10"><NetworkField variant="banner" /></div>
      <div className="mx-auto max-w-6xl px-6 py-16 sm:py-20 lg:px-8">
        <p className="lg-eyebrow">Legal</p>
        <h1 className="mt-4 font-serif text-4xl leading-[1.08] tracking-tight sm:text-5xl">{title}</h1>
        <p className="mt-4 text-sm font-medium text-[#3D5246]">Last updated: {updated}</p>
        <p className="mt-4 max-w-2xl text-base leading-7 text-[#3D5246]">{intro}</p>
      </div>
    </section>
    
    <div className="mx-auto grid max-w-6xl gap-10 px-6 py-12 lg:grid-cols-[16rem_1fr] lg:gap-16 lg:px-8">
      <aside className="hidden lg:block">
        <nav aria-label="On this page" className="sticky top-24">
          <p className="lg-eyebrow">On this page</p>
          <ol className="mt-3 space-y-2 border-l border-[#163832]/18 pl-4 text-sm">
            {sections.map((s, i) => <li key={s.heading}><a href={`#${slug(s.heading)}`} className="text-[#3D5246] transition hover:text-[#12281D]">{i + 1}. {s.heading}</a></li>)}
          </ol>
        </nav>
      </aside>
      <article className="lg-prose max-w-3xl">
        {sections.map((s, i) => <section key={s.heading} id={slug(s.heading)} className="scroll-mt-24 border-t border-[#163832]/18 pb-8 pt-6 first:border-t-0 first:pt-0">
          <h2 className="font-serif text-2xl text-[#12281D] sm:text-[26px]">{i + 1}. {s.heading}</h2>
          {s.blocks.map((b, j) => typeof b === "string"
            ? <p key={j}>{b}</p>
            : <ul key={j}>{b.list.map((item) => <li key={item}>{item}</li>)}</ul>)}
        </section>)}
      </article>
    </div>
    
    <footer className="border-t border-[#163832]/12 bg-[#E2F0E5]">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-5 text-xs text-[#3D5246] sm:flex-row sm:justify-between lg:px-8">
        <span>© 2026 Sykra Research. All rights reserved.</span>
        <span className="flex gap-6">
          <Link href={otherHref} className="hover:text-[#12281D]">{otherLabel}</Link>
          <Link href="/" className="hover:text-[#12281D]">Home</Link>
        </span>
      </div>
    </footer>
  </div>;
}