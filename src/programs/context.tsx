import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { registry, type ProgramConfig, type ProgramId } from "./registry";

interface Ctx {
  programId: ProgramId;
  config: ProgramConfig;
  setProgramId: (id: ProgramId) => void;
}

const ProgramCtx = createContext<Ctx | null>(null);

// Kept for this tab, so a page refresh stays on the program that was picked. Sign-out clears it.
export const PROGRAM_KEY = "bd_program";
export function readProgram(): ProgramId {
  try { return window.sessionStorage.getItem(PROGRAM_KEY) === "dkb" ? "dkb" : "kkb"; } catch { return "kkb"; }
}

export function ProgramProvider({ children }: { children: ReactNode }) {
  const [programId, setProgram] = useState<ProgramId>(readProgram);
  const setProgramId = useCallback((id: ProgramId) => {
    setProgram(id);
    try { window.sessionStorage.setItem(PROGRAM_KEY, id); } catch { /* storage blocked */ }
  }, []);
  return (
    <ProgramCtx.Provider value={{ programId, config: registry[programId], setProgramId }}>
      {children}
    </ProgramCtx.Provider>
  );
}

export function useProgram() {
  const ctx = useContext(ProgramCtx);
  if (!ctx) throw new Error("useProgram must be used inside ProgramProvider");
  return ctx;
}
