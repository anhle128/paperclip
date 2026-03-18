import { normalizeAgentUrlKey } from '@paperclipai/shared';
import type { CompanyPortabilityInclude, CompanyPortabilityManifest } from '@paperclipai/shared';

export { buildMarkdown, renderCompanyAgentsSection } from './companies-portability-markdown.helpers.js';
export { readAgentInstructions } from './companies-portability-agent-instructions.helpers.js';

/* ── defaults ── */

export const DEFAULT_INCLUDE: CompanyPortabilityInclude = {
  company: true,
  agents: true,
};

const SENSITIVE_ENV_KEY_RE =
  /(api[-_]?key|access[-_]?token|auth(?:_?token)?|authorization|bearer|secret|passwd|password|credential|jwt|private[-_]?key|cookie|connectionstring)/i;

export const RUNTIME_DEFAULT_RULES: Array<{ path: string[]; value: unknown }> = [
  { path: ['heartbeat', 'cooldownSec'], value: 10 },
  { path: ['heartbeat', 'intervalSec'], value: 3600 },
  { path: ['heartbeat', 'wakeOnOnDemand'], value: true },
  { path: ['heartbeat', 'wakeOnAssignment'], value: true },
  { path: ['heartbeat', 'wakeOnAutomation'], value: true },
  { path: ['heartbeat', 'wakeOnDemand'], value: true },
  { path: ['heartbeat', 'maxConcurrentRuns'], value: 3 },
];

export const ADAPTER_DEFAULT_RULES_BY_TYPE: Record<string, Array<{ path: string[]; value: unknown }>> = {
  codex_local: [
    { path: ['timeoutSec'], value: 0 },
    { path: ['graceSec'], value: 15 },
  ],
  gemini_local: [
    { path: ['timeoutSec'], value: 0 },
    { path: ['graceSec'], value: 15 },
  ],
  opencode_local: [
    { path: ['timeoutSec'], value: 0 },
    { path: ['graceSec'], value: 15 },
  ],
  cursor: [
    { path: ['timeoutSec'], value: 0 },
    { path: ['graceSec'], value: 15 },
  ],
  claude_local: [
    { path: ['timeoutSec'], value: 0 },
    { path: ['graceSec'], value: 15 },
    { path: ['maxTurnsPerRun'], value: 300 },
  ],
  openclaw_gateway: [
    { path: ['timeoutSec'], value: 120 },
    { path: ['waitTimeoutMs'], value: 120000 },
    { path: ['sessionKeyStrategy'], value: 'fixed' },
    { path: ['sessionKey'], value: 'paperclip' },
    { path: ['role'], value: 'operator' },
    { path: ['scopes'], value: ['operator.admin'] },
  ],
};

/* ── plain utilities ── */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toSafeSlug(input: string, fallback: string) {
  return normalizeAgentUrlKey(input) ?? fallback;
}

export function uniqueSlug(base: string, used: Set<string>) {
  if (!used.has(base)) { used.add(base); return base; }
  let idx = 2;
  while (true) {
    const candidate = `${base}-${idx}`;
    if (!used.has(candidate)) { used.add(candidate); return candidate; }
    idx += 1;
  }
}

export function normalizeInclude(input?: Partial<CompanyPortabilityInclude>): CompanyPortabilityInclude {
  return {
    company: input?.company ?? DEFAULT_INCLUDE.company,
    agents: input?.agents ?? DEFAULT_INCLUDE.agents,
  };
}

/* ── env / config normalization ── */

function normalizePortableEnv(
  agentSlug: string,
  envValue: unknown,
  requiredSecrets: CompanyPortabilityManifest['requiredSecrets'],
) {
  if (typeof envValue !== 'object' || envValue === null || Array.isArray(envValue)) return {};
  const env = envValue as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const [key, binding] of Object.entries(env)) {
    if (SENSITIVE_ENV_KEY_RE.test(key)) {
      requiredSecrets.push({ key, description: `Set ${key} for agent ${agentSlug}`, agentSlug, providerHint: null });
      continue;
    }
    next[key] = binding;
  }
  return next;
}

export function normalizePortableConfig(
  value: unknown,
  agentSlug: string,
  requiredSecrets: CompanyPortabilityManifest['requiredSecrets'],
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(input)) {
    if (key === 'cwd' || key === 'instructionsFilePath') continue;
    if (key === 'env') { next[key] = normalizePortableEnv(agentSlug, entry, requiredSecrets); continue; }
    next[key] = entry;
  }
  return next;
}

/* ── default pruning ── */

function jsonEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function isPathDefault(pathSegments: string[], value: unknown, rules: Array<{ path: string[]; value: unknown }>) {
  return rules.some((rule) => jsonEqual(rule.path, pathSegments) && jsonEqual(rule.value, value));
}

export function pruneDefaultLikeValue(
  value: unknown,
  opts: { dropFalseBooleans: boolean; path?: string[]; defaultRules?: Array<{ path: string[]; value: unknown }> },
): unknown {
  const pathSegments = opts.path ?? [];
  if (opts.defaultRules && isPathDefault(pathSegments, value, opts.defaultRules)) return undefined;
  if (Array.isArray(value)) {
    return value.map((entry) => pruneDefaultLikeValue(entry, { ...opts, path: pathSegments }));
  }
  if (isPlainRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      const next = pruneDefaultLikeValue(entry, { ...opts, path: [...pathSegments, key] });
      if (next === undefined) continue;
      out[key] = next;
    }
    return out;
  }
  if (value === undefined) return undefined;
  if (opts.dropFalseBooleans && value === false) return undefined;
  return value;
}

/* ── deduplication ── */

export function dedupeRequiredSecrets(values: CompanyPortabilityManifest['requiredSecrets']) {
  const seen = new Set<string>();
  const out: CompanyPortabilityManifest['requiredSecrets'] = [];
  for (const value of values) {
    const key = `${value.agentSlug ?? ''}:${value.key.toUpperCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

