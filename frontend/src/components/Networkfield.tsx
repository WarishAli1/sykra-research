"use client";

import { useEffect, useRef } from "react";

export default function NetworkField({ variant = "hero" }: { variant?: "hero" | "section" | "banner" }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    type P = { x: number; y: number; vx: number; vy: number; bx: number; by: number; r: number; hub: boolean };
    const pts: P[] = [];
    let w = 0, h = 0, link = 150, raf = 0, last = 0;
    const FRAME = 1000 / 60;
    const R = 200;
    const m = { cx: -1e4, cy: -1e4, x: -1e4, y: -1e4, s: 0, on: 0 };

    // 0..1 visibility: soft hole behind the headline, revealed again around the cursor
    const reveal = (x: number, y: number) => {
      const t = Math.min(1, Math.max(0, (Math.hypot((x - w * 0.5) / (w * 0.5), (y - h * 0.42) / (h * 0.46)) - 0.15) / 0.85));
      const base = variant === "section" ? 0.3 : variant === "banner" ? 0.12 + 0.5 * (x / w) : 0.1 + 0.9 * t * t * (3 - 2 * t);
      if (m.s < 0.01) return base;
      return Math.max(base, m.s * Math.max(0, 1 - Math.hypot(x - m.x, y - m.y) / (R * 1.3)));
    };

    const draw = (dt: number) => {
      const ease = (rate: number) => 1 - (1 - rate) ** dt;
      const rect = canvas.getBoundingClientRect();
      const tx = m.cx - rect.left, ty = m.cy - rect.top;
      m.on = tx >= 0 && tx <= w && ty >= 0 && ty <= h ? 1 : 0;
      if (m.on && m.s < 0.02) { m.x = tx; m.y = ty; }
      m.s += (m.on - m.s) * ease(0.08);
      if (m.on) { m.x += (tx - m.x) * ease(0.2); m.y += (ty - m.y) * ease(0.2); }

      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        if (m.s > 0.01) {
          const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy);
          if (d < R && d > 0.1) { const f = (1 - d / R) ** 2 * 0.09 * m.s * dt; p.vx += (dx / d) * f * 10; p.vy += (dy / d) * f * 10; }
        }
        p.vx += (p.bx - p.vx) * ease(0.05); p.vy += (p.by - p.vy) * ease(0.05);
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < 0 || p.x > w) { p.vx *= -1; p.bx *= -1; p.x = Math.min(w, Math.max(0, p.x)); }
        if (p.y < 0 || p.y > h) { p.vy *= -1; p.by *= -1; p.y = Math.min(h, Math.max(0, p.y)); }
      }
      ctx.lineWidth = 0.9;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j];
          const dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy;
          if (d2 > link * link) continue;
          const t = (1 - Math.sqrt(d2) / link) * reveal((a.x + b.x) / 2, (a.y + b.y) / 2);
          if (t < 0.01) continue;
          ctx.strokeStyle = a.hub || b.hub ? `rgba(200,100,63,${t * 0.42})` : `rgba(31,90,63,${t * 0.34})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      if (m.s > 0.02) {
        ctx.lineWidth = 1.1;
        for (const p of pts) {
          const d = Math.hypot(p.x - m.x, p.y - m.y);
          if (d > R * 1.1) continue;
          ctx.strokeStyle = `rgba(200,100,63,${(1 - d / (R * 1.1)) * 0.6 * m.s})`;
          ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        }
        ctx.fillStyle = `rgba(200,100,63,${0.8 * m.s})`;
        ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, 6.2832); ctx.fill();
      }
      for (const p of pts) {
        const f = reveal(p.x, p.y);
        if (f < 0.02) continue;
        const r = p.r * (1 + 0.5 * Math.max(0, f - 0.5));
        if (p.hub) { ctx.fillStyle = `rgba(200,100,63,${0.16 * f})`; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.6, 0, 6.2832); ctx.fill(); }
        ctx.fillStyle = p.hub ? `rgba(200,100,63,${0.9 * f})` : `rgba(31,90,63,${0.55 * f})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
      }
    };

    const spawn = (i: number): P => {
      const a = Math.random() * Math.PI * 2, sp = 0.12 + Math.random() * 0.25, hub = i % 9 === 0;
      const bx = Math.cos(a) * sp, by = Math.sin(a) * sp;
      return { x: Math.random() * w, y: Math.random() * h, vx: bx, vy: by, bx, by, r: hub ? 3.2 : 1.4 + Math.random() * 1.4, hub };
    };

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const sx = w ? rect.width / w : 1, sy = h ? rect.height / h : 1;
      w = rect.width; h = rect.height;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(16, Math.min(140, Math.round((w * h) / (variant === "section" ? 45000 : variant === "banner" ? 16000 : 22000))));
      link = Math.max(110, Math.min(190, Math.sqrt((w * h) / n) * 1.15));
      for (const p of pts) { p.x *= sx; p.y *= sy; }
      pts.length = Math.min(pts.length, n);
      while (pts.length < n) pts.push(spawn(pts.length));
      draw(0);
    };

    const onMove = (e: PointerEvent) => { m.cx = e.clientX; m.cy = e.clientY; };
    const onLeave = () => { m.cx = -1e4; m.cy = -1e4; };
    const loop = (now: number) => {
      draw(last ? Math.min((now - last) / FRAME, 3) : 1);
      last = now;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; };
    build();
    const ro = new ResizeObserver(build); ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) stop();
      else if (!raf && !reduce) raf = requestAnimationFrame(loop);
    });
    io.observe(canvas);
    if (!reduce) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("mouseleave", onLeave);
    }
    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
    };
  }, [variant]);
  return <canvas ref={ref} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}