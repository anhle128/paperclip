/**
 * Resolve the agent manager for new join requests.
 * Ported from server/src/routes/access.ts — pure function, no DB dependency.
 */

/** Find CEO agent to be manager for newly joined agents */
export function resolveJoinRequestAgentManagerId(
  candidates: Array<{ id: string; role: string; reportsTo: string | null }>,
): string | null {
  const ceoCandidates = candidates.filter((c) => c.role === 'ceo');
  if (ceoCandidates.length === 0) return null;
  const rootCeo = ceoCandidates.find((c) => c.reportsTo === null);
  return (rootCeo ?? ceoCandidates[0] ?? null)?.id ?? null;
}
