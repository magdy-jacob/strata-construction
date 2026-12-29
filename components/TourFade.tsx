"use client";

import { useEffect } from "react";
import { walkStore, subscribeWalk } from "@/lib/store";

// Puts the page in tour mode while the camera is inside a level, so the rooms
// are not read through the site's own text and project cards.
export default function TourFade() {
  useEffect(() => {
    const sync = () => {
      document.body.dataset.tour = walkStore.phase;
    };
    sync();
    return subscribeWalk(sync);
  }, []);

  return null;
}
