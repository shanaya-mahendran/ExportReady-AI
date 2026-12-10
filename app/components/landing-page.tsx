"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  FileTextIcon,
  FilesIcon,
  MagnifyingGlassIcon,
  ShieldCheckIcon,
  UserCircleIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { Manrope } from "next/font/google";

const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });

const REVEAL_CLASS = "landing-reveal";

function useReveal() {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      node.classList.add("is-visible");
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return ref;
}

function Reveal({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  const ref = useReveal();
  return (
    <div ref={ref} className={`${REVEAL_CLASS} ${className}`}>
      {children}
    </div>
  );
}

const BENEFITS = [
  {
    Icon: MagnifyingGlassIcon,
    title: "Read every document with evidence",
    body: "AI reads the invoice, packing list and bill of lading and records where each value came from: document, page and snippet.",
  },
  {
    Icon: ShieldCheckIcon,
    title: "Compare with rules, not guesses",
    body: "Nine deterministic checks on quantities, weights, dates and parties. Code decides. The model never does.",
  },
  {
    Icon: FileTextIcon,
    title: "Know which document is likely wrong",
    body: "Issues group failed checks by cause and name the document most likely to be wrong, with a suggested fix.",
  },
  {
    Icon: EnvelopeSimpleIcon,
    title: "Draft the clarification email",
    body: "AI drafts an email to the supplier or buyer. A person approves it before anything is sent.",
  },
  {
    Icon: CheckCircleIcon,
    title: "Track the pack to ready",
    body: "Owners, due dates, overrides with written reasons and an audit trail. A readiness gate before the pack goes to the CHA.",
  },
];

const STEPS = [
  { n: "01", title: "Upload the pack", body: "Invoice, packing list and bill of lading. PDF, PNG or JPEG." },
  { n: "02", title: "Review extracted values", body: "Confirm or correct each value. The system compares and lists issues." },
  { n: "03", title: "Resolve and hand off", body: "Assign owners, draft emails, approve, export the readiness report." },
];

const FAQ = [
  {
    q: "What is an internal document-readiness check?",
    a: "A review of your shipment documents for mismatches before the pack goes to the Customs House Agent. It is not a customs approval.",
  },
  {
    q: "Does it send documents to customs?",
    a: "No. It prepares a pack for your own review. Nothing is submitted to customs by the system.",
  },
  {
    q: "Does AI decide whether documents match?",
    a: "No. AI reads and explains. Deterministic rules compare values. People confirm, override and approve.",
  },
  {
    q: "Which file types are supported?",
    a: "PDF, PNG and JPEG. PDFs with a text layer work best. Images are read with OCR.",
  },
  {
    q: "Can I edit extracted values?",
    a: "Yes. Each value can be confirmed or corrected. Corrections are stored with who made them.",
  },
  {
    q: "Who can approve or override?",
    a: "The Exporter Manager role. Overrides need a written reason and are audited.",
  },
  {
    q: "Is my data private?",
    a: "Files sit in a private storage bucket reached through short lived signed links. Organisations are isolated by row level security.",
  },
  {
    q: "Can I use it without Gemini?",
    a: "Yes. Path B reads the PDF text layer with OCR and manual entry covers the rest.",
  },
  {
    q: "Is it free?",
    a: "It is a prototype built on zero cost tooling with synthetic data only. No real customer data.",
  },
];

const TAGLINE_WORDS = ["Find", "the", "inconsistency.", "Name", "the", "document.", "Draft", "the", "email.", "People", "decide."];

export default function LandingPage() {
  const [taglineActive, setTaglineActive] = useState(0);
  const taglineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = taglineRef.current;
    if (!node) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setTaglineActive(TAGLINE_WORDS.length);
      return;
    }
    let started = false;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !started) {
            started = true;
            let i = 0;
            const step = () => {
              i += 1;
              setTaglineActive(i);
              if (i < TAGLINE_WORDS.length) {
                const delay = Math.min(i * 120, 800);
                window.setTimeout(step, 120);
              }
            };
            window.setTimeout(step, 120);
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(node);
    // Mount-trigger: animate in even if already visible
    window.setTimeout(() => {
      if (!started) {
        started = true;
        let i = 0;
        const step = () => {
          i += 1;
          setTaglineActive(i);
          if (i < TAGLINE_WORDS.length) {
            const delay = Math.min(i * 60, 400);
            window.setTimeout(step, 60);
          }
        };
        window.setTimeout(step, 60);
      }
    }, 300);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={manrope.className} style={{ fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif" }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#101828]">Skip to content</a>
      <style>{`
        .landing-reveal { opacity: 0; transform: translateY(32px); transition: opacity 700ms cubic-bezier(0.22,1,0.36,1), transform 700ms cubic-bezier(0.22,1,0.36,1); }
        .landing-reveal.is-visible { opacity: 1; transform: translateY(0); }
        .landing-tagline-word { color: rgba(16,24,40,0.3); transition: color 500ms cubic-bezier(0.22,1,0.36,1); }
        .landing-tagline-word.is-active { color: #101828; }
        @media (prefers-reduced-motion: reduce) {
          .landing-reveal { opacity: 1; transform: none; transition: none; }
          .landing-tagline-word { color: #101828; transition: none; }
          .group-open .text-[#667085] { transition: none; }
        }
      `}</style>

      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-[#eaecf0] bg-white/80 backdrop-blur">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="ExportReady AI" className="h-8 w-auto" />
          </Link>
          <nav className="hidden items-center gap-8 md:flex">
            <a href="#benefits" className="text-sm font-medium text-[#344054] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#101828]">Benefits</a>
            <a href="#how" className="text-sm font-medium text-[#344054] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#101828]">How it works</a>
            <a href="#faq" className="text-sm font-medium text-[#344054] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#101828]">FAQ</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link href="/login" className="text-sm font-semibold text-[#344054] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-[#101828]">Sign in</Link>
            <Link href="/login" className="inline-flex items-center gap-2 rounded-lg bg-[#2563eb] px-4 py-2 text-sm font-semibold text-white transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#1d4ed8] active:scale-[0.98]">
              Open workspace <ArrowRightIcon size={16} />
            </Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="mx-auto max-w-[1200px] px-6 pb-8 pt-8">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
            <div className="max-w-[680px]">
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#dbe4ff] bg-[#eef3ff] px-3 py-1 text-xs font-semibold text-[#175cd3]">
                <ShieldCheckIcon size={14} /> Internal document-readiness check
              </p>
                              <h1 className="text-6xl font-semibold leading-[1.15] tracking-tight text-transparent bg-gradient-to-r from-black to-[#666666] bg-clip-text">
                Ship clean document packs<br className="hidden sm:block" /> without the last minute scramble
              </h1>
              <p className="mt-6 max-w-[680px] text-lg font-medium leading-8 text-[#344054]">
                ExportReady AI checks your invoice, packing list and bill of lading side by side, flags mismatches with evidence, and drafts the clarification email. Built for small exporters and their documentation teams.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-4">
                <Link href="/login" className="inline-flex items-center gap-2 rounded-lg bg-[#2563eb] px-6 py-3 text-base font-semibold text-white transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#1d4ed8] active:scale-[0.98]">
                  Sign in to your workspace <ArrowRightIcon size={18} />
                </Link>
                <a href="#how" className="inline-flex items-center gap-2 rounded-lg border border-[#e4e5e7] bg-white px-6 py-3 text-base font-semibold text-[#1e293b] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#f8fafc] active:scale-[0.98]">
                  See how it works
                </a>
              </div>
              <p className="mt-6 text-sm font-medium text-[#667085]">
                Demo accounts for officer, manager and researcher. No credit card.
              </p>
            </div>
            <div className="relative">
              <div className="overflow-hidden rounded-2xl border border-[#e4e5e7] bg-white shadow-[0_20px_25px_rgba(0,0,0,0.15)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/login-hero.jpg" alt="ExportReady AI workspace" className="h-auto w-full aspect-[16/9] object-cover" />
              </div>
              <div className="mt-4 flex items-center gap-3 rounded-xl border border-[#e4e5e7] bg-white p-4 shadow-[0_4px_6px_rgba(0,0,0,0.1)]">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#ecfdf3] text-[#067647]">
                  <CheckCircleIcon size={22} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#101828]">Pack status: ready for review</p>
                  <p className="text-xs font-medium text-[#667085]">All critical checks pass. One warning remains.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Tagline reveal */}
        <section className="border-y border-[#eaecf0] bg-white py-10">
          <div className="mx-auto max-w-[900px] px-6">
            <div ref={taglineRef} className="text-5xl font-semibold leading-[1.1] tracking-tight">
              {TAGLINE_WORDS.map((word, i) => (
                <span
                  key={i}
                  className={`landing-tagline-word mr-3 inline-block ${i < taglineActive ? "is-active" : ""}`}
                >
                  {word}
                </span>
              ))}
            </div>
            <p className="mt-6 max-w-[680px] text-base font-medium text-[#667085]">
              The system reads and compares. You decide what ships.
            </p>
          </div>
        </section>

        {/* Benefits */}
        <section id="benefits" className="mx-auto max-w-[1200px] px-6 py-10">
          <Reveal>
            <div className="max-w-[680px]">
              <p className="text-sm font-semibold text-[#2563eb]">Benefits</p>
              <h2 className="mt-3 text-4xl font-semibold leading-tight text-[#101828]">One workspace for the whole document pack</h2>
              <p className="mt-4 text-lg font-medium leading-8 text-[#344054]">From upload to hand off, every value carries its source and every mismatch carries a cause.</p>
            </div>
          </Reveal>
          <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map(({ Icon, title, body }) => (
              <Reveal key={title}>
                <div className="h-full rounded-2xl border border-[#e4e5e7] bg-white p-6 transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:shadow-[0_10px_15px_rgba(0,0,0,0.1)]">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#eef3ff] text-[#2563eb]">
                    <Icon size={24} />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-[#101828]">{title}</h3>
                  <p className="mt-2 text-sm font-medium text-[#344054]">{body}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="border-y border-[#eaecf0] bg-[#f8fafc] py-10">
          <div className="mx-auto max-w-[1200px] px-6">
            <Reveal>
              <div className="max-w-[680px]">
                <p className="text-sm font-semibold text-[#2563eb]">How it works</p>
                <h2 className="mt-3 text-4xl font-semibold leading-tight text-[#101828]">Three steps from upload to hand off</h2>
              </div>
            </Reveal>
            <div className="mt-6 grid gap-8 md:grid-cols-3">
              {STEPS.map(({ n, title, body }) => (
                <Reveal key={n}>
                  <div className="rounded-2xl border border-[#e4e5e7] bg-white p-8">
                    <p className="text-5xl font-semibold text-[#dbe4ff]">{n}</p>
                    <h3 className="mt-4 text-xl font-semibold text-[#101828]">{title}</h3>
                    <p className="mt-2 text-sm font-medium text-[#344054]">{body}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Roles */}
        <section className="mx-auto max-w-[1200px] px-6 py-10">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
              <div className="max-w-[680px]">
                <p className="text-sm font-semibold text-[#2563eb]">Roles</p>
                <h2 className="mt-3 text-4xl font-semibold leading-tight text-[#101828]">Built for the people who own the pack</h2>
                <p className="mt-4 text-lg font-medium leading-8 text-[#344054]">Three roles, three levels of authority. Nothing is sent or overridden without the right person.</p>
              </div>
              <div className="space-y-4">
                {[
                  { Icon: UsersIcon, title: "Documentation Officer", body: "Uploads, confirms values, resolves issues, requests approval." },
                  { Icon: UserCircleIcon, title: "Exporter Manager", body: "Approves, overrides with a written reason, deletes data." },
                  { Icon: MagnifyingGlassIcon, title: "Researcher", body: "Read only access plus the evaluation page." },
                ].map(({ Icon, title, body }) => (
                  <div key={title} className="flex gap-4 rounded-2xl border border-[#e4e5e7] bg-white p-6">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#eef3ff] text-[#2563eb]">
                      <Icon size={24} />
                    </div>
                    <div>
                      <h3 className="text-lg font-semibold text-[#101828]">{title}</h3>
                      <p className="mt-1 text-sm font-medium text-[#344054]">{body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-y border-[#eaecf0] bg-[#f8fafc] py-10">
          <div className="mx-auto max-w-[900px] px-6">
            <Reveal>
              <div className="max-w-[680px]">
                <p className="text-sm font-semibold text-[#2563eb]">FAQ</p>
                <h2 className="mt-3 text-4xl font-semibold leading-tight text-[#101828]">Questions before you start</h2>
              </div>
            </Reveal>
            <div className="mt-6 space-y-4">
              {FAQ.map(({ q, a }) => (
                <Reveal key={q}>
                  <details className="group rounded-2xl border border-[#e4e5e7] bg-white p-6">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-[#101828]">
                      {q}
                      <span className="text-[#667085] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 text-sm font-medium text-[#344054]">{a}</p>
                  </details>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-[1200px] px-6 py-10">
          <Reveal>
            <div className="rounded-3xl border border-[#dbe4ff] bg-[#eef3ff] p-12 text-center">
              <h2 className="text-4xl font-semibold leading-tight text-[#101828]">Ready to check your next pack?</h2>
              <p className="mx-auto mt-4 max-w-[680px] text-lg font-medium leading-8 text-[#344054]">Sign in with a demo account and open the demo shipment.</p>
              <div className="mt-6 flex flex-wrap justify-center gap-4">
                <Link href="/login" className="inline-flex items-center gap-2 rounded-lg bg-[#2563eb] px-6 py-3 text-base font-semibold text-white transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#1d4ed8] active:scale-[0.98]">
                  Sign in to your workspace <ArrowRightIcon size={18} />
                </Link>
                <Link href="/login" className="inline-flex items-center gap-2 rounded-lg border border-[#dbe4ff] bg-white px-6 py-3 text-base font-semibold text-[#1e293b] transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-[#f8fafc] active:scale-[0.98]">
                  View demo
                </Link>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#eaecf0] bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-4 px-6 py-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.webp" alt="ExportReady AI" className="h-7 w-auto" />
          </div>
          <p className="text-sm font-medium text-[#667085]">Internal document-readiness check. Not customs approval.</p>
          <p className="text-sm font-medium text-[#667085]">Privacy and terms available on request.</p>
        </div>
      </footer>
    </div>
  );
}
