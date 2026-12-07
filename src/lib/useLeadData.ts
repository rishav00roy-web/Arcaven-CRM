"use client";

import { api } from "@convex/_generated/api";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { useQuery } from "convex/react";
import { useMemo } from "react";

export type Client = Doc<"clients">;
export type TeamMemberOption = { _id: Id<"teamMembers">; fullName: string; email: string; active: boolean };
export type LeadList = { _id: Id<"leadLists">; name: string };

/**
 * Clients, team and lists, shared by the sidebar and the pages.
 * Convex keeps one live subscription per query, so calling this in several
 * places doesn't load the data twice, and every screen updates instantly
 * when anyone on the team changes something.
 */
export function useLeadData() {
  const clients = useQuery(api.clients.list);
  const team = useQuery(api.team.list);
  const lists = useQuery(api.lists.list);

  return useMemo(() => {
    const teamById = new Map((team ?? []).map((m) => [m._id as string, m]));
    const listById = new Map((lists ?? []).map((l) => [l._id as string, l]));
    const countByList = new Map<string, number>();
    for (const c of clients ?? []) {
      const key = c.listId ?? "none";
      countByList.set(key, (countByList.get(key) ?? 0) + 1);
    }
    return {
      loading: clients === undefined || team === undefined || lists === undefined,
      clients: clients ?? [],
      team: (team ?? []) as TeamMemberOption[],
      lists: (lists ?? []) as LeadList[],
      ownerName: (id: string | undefined) => (id ? (teamById.get(id)?.fullName ?? "Former member") : ""),
      listName: (id: string | undefined) => (id ? (listById.get(id)?.name ?? "Deleted list") : "No list"),
      countByList,
    };
  }, [clients, team, lists]);
}
