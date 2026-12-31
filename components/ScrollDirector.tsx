"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scrollStore } from "@/lib/store";
import { loadStore, subscribeLoad } from "@/lib/loadstore";

export default function ScrollDirector() {
  useEffect(() => {
    const reduce =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      new URLSearchParams(location.search).has("static");
    gsap.registerPlugin(ScrollTrigger);

    let lenis: Lenis | null = null;
    let raf: ((time: number) => void) | null = null;

    if (!reduce) {
      lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 1.05, smoothWheel: true });
      lenis.on("scroll", ScrollTrigger.update);
      raf = (time: number) => lenis?.raf(time * 1000);
      gsap.ticker.add(raf);
      gsap.ticker.lagSmoothing(0);
    }

    const ctx = gsap.context(() => {
      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: (self) => {
          scrollStore.target = self.progress;
        },
      });

      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.fromTo(
          el,
          { yPercent: 200 },
          {
            yPercent: 0,
            duration: 1.15,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 92%", toggleActions: "play none none reverse" },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-side]").forEach((el) => {
        gsap.fromTo(
          el,
          { xPercent: -4, opacity: 0 },
          {
            xPercent: 0,
            opacity: 1,
            duration: 1.2,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 88%", toggleActions: "play none none reverse" },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-fade]").forEach((el) => {
        gsap.fromTo(
          el,
          { y: 26, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 1,
            ease: "power2.out",
            scrollTrigger: { trigger: el, start: "top 92%", toggleActions: "play none none reverse" },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>("[data-stagger]").forEach((group) => {
        const items = group.querySelectorAll<HTMLElement>("[data-stagger-item]");
        gsap.fromTo(
          items,
          { y: 30, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.9,
            stagger: 0.09,
            ease: "power2.out",
            scrollTrigger: { trigger: group, start: "top 85%", toggleActions: "play none none reverse" },
          }
        );
      });

      // the hero's entrance waits for the preloader: played underneath it, the
      // first thing the visitor saw was the end of an animation they never got
      const tl = gsap.timeline({ paused: true, delay: 0.15 });
      tl.fromTo(
        "[data-hero-line]",
        { yPercent: 200 },
        { yPercent: 0, duration: 1.25, ease: "power4.out", stagger: 0.1 }
      )
        .fromTo(
          "[data-hero-meta]",
          { opacity: 0, y: 18 },
          { opacity: 1, y: 0, duration: 0.9, ease: "power2.out", stagger: 0.08 },
          0.35
        )
        .fromTo("[data-nav]", { opacity: 0, y: -14 }, { opacity: 1, y: 0, duration: 0.8, ease: "power2.out" }, 0.1);

      if (loadStore.revealed) tl.play();
      else {
        const off = subscribeLoad(() => {
          if (!loadStore.revealed) return;
          off();
          tl.play();
        });
      }
    });

    return () => {
      ctx.revert();
      if (raf) gsap.ticker.remove(raf);
      lenis?.destroy();
    };
  }, []);

  return null;
}
