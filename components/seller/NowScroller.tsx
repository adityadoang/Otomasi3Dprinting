"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Di layar sempit, papan jadwal langsung digeser ke penanda jam sekarang. */
export function NowScroller({
  startsAt,
  children,
}: {
  startsAt: string;
  children: ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) {
      return;
    }
    const marker = box.querySelector("[data-now]");
    // Kolom nama mesin menempel di kiri, jadi penanda ditaruh di tengah sisanya.
    const labelWidth =
      box.querySelector<HTMLElement>("[data-label]")?.offsetWidth ?? 0;
    box.scrollLeft = marker
      ? box.scrollLeft +
        marker.getBoundingClientRect().left -
        box.getBoundingClientRect().left -
        (box.clientWidth + labelWidth) / 2
      : 0;
  }, [startsAt]);

  return (
    <div ref={boxRef} className="overflow-x-auto">
      {children}
    </div>
  );
}
