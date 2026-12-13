"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MeView } from "@/lib/types";

/** The visitor's workshop (credit balance, deployment switches), shared across the page. */

interface MeState {
  me: MeView | null;
  /** Re-read the balance after something changed it. */
  refresh: () => Promise<MeView | null>;
  /** Make sure this browser has a workshop (grants starter credits the first time). */
  open: () => Promise<MeView | null>;
}

const Ctx = createContext<MeState>({ me: null, refresh: async () => null, open: async () => null });

async function call(method: "GET" | "POST"): Promise<MeView | null> {
  try {
    const res = await fetch("/api/me", { method, cache: "no-store" });
    return res.ok ? ((await res.json()) as MeView) : null;
  } catch {
    return null;
  }
}

export function MeProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<MeView | null>(null);

  const refresh = useCallback(async () => {
    const next = await call("GET");
    if (next) setMe(next);
    return next;
  }, []);

  const open = useCallback(async () => {
    const next = await call("POST");
    if (next) setMe(next);
    return next;
  }, []);

  useEffect(() => {
    let live = true;
    call("GET").then((next) => {
      if (live && next) setMe(next);
    });
    return () => {
      live = false;
    };
  }, []);

  const value = useMemo(() => ({ me, refresh, open }), [me, refresh, open]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useMe = () => useContext(Ctx);
