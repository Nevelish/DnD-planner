"use client";

import { createContext, useContext } from "react";

import { GAME_SYSTEMS, type GameTerms } from "@/features/campaigns/gameSystem";

const Terms = createContext<GameTerms>(GAME_SYSTEMS.DND5E);

/** Set by the campaign layout, so anything inside a campaign says "GM" or "DM" to match its game. */
export function GameTermsProvider({ terms, children }: { terms: GameTerms; children: React.ReactNode }) {
  return <Terms.Provider value={terms}>{children}</Terms.Provider>;
}

/** The current campaign's words for its game ("DM" or "GM", …). D&D's outside a campaign. */
export const useGameTerms = () => useContext(Terms);
