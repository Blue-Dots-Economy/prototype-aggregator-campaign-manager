import { createContext, useContext } from "react";

/**
 * True only inside the pilot login's layout. Number explanations (meaning lines, (i) definitions,
 * page purpose lines) show only when this is true; every other login sees the dashboard as before.
 */
export const ExplainContext = createContext(false);
export const useExplain = () => useContext(ExplainContext);
