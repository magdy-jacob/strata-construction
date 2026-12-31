"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { scrollStore, trackStore } from "@/lib/store";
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
      // The walk has a track of its own: a tall band of page that is nothing
      // but the tour. Its length is the length of the walk, so a level takes
      // as long as it should however tall the rest of the site happens to be,
      // and the pacing does not change when a section is added or removed.
      const track = document.querySelector<HTMLElement>("[data-walk-track]");
      let top = 0;
      let span = 1;
      const measure = () => {
        if (!track) return;
        top = Math.max(1, track.getBoundingClientRect().top + window.scrollY);
        span = Math.max(1, track.offsetHeight - window.innerHeight);
      };
      const sync = () => {
        const y = window.scrollY;
        scrollStore.target = Math.min(1, Math.max(0, y / top));
        trackStore.live = y >= top - 1;
        trackStore.target = Math.min(1, Math.max(0, (y - top) / span));
      };
      measure();
      sync();
      ScrollTrigger.addEventListener("refresh", () => {
        measure();
        sync();
      });
      window.addEventListener("resize", measure);

      ScrollTrigger.create({
        start: 0,
        end: "max",
        onUpdate: sync,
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
