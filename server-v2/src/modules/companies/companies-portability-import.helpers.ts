import { UnprocessableEntityException } from '@nestjs/common';
import {
  portabilityManifestSchema,
  normalizeAgentUrlKey,
  type CompanyPortabilityManifest,
  type CompanyPortabilityPreview,
  type CompanyPortabilityCollisionStrategy,
  type CompanyPortabilityInclude,
  type CompanyPortabilityAgentManifestEntry,
  type CompanyPortabilityPreviewResult,
  type CompanyPortabilityPreviewAgentPlan,
} from '@paperclipai/shared';

import { normalizeInclude } from './companies-portability.helpers.js';

/* ── types ── */

export type ResolvedSource = {
  manifest: CompanyPortabilityManifest;
  files: Record<string, string>;
  warnings: string[];
};

type MarkdownDoc = {
  frontmatter: Record<string, unknown>;
  body: string;
};

export type ImportPlanInternal = {
  preview: CompanyPortabilityPreviewResult;
  source: ResolvedSource;
  include: CompanyPortabilityInclude;
  collisionStrategy: CompanyPortabilityCollisionStrategy;
  selectedAgents: CompanyPortabilityAgentManifestEntry[];
};

export const DEFAULT_COLLISION_STRATEGY: CompanyPortabilityCollisionStrategy = 'rename';

/* ── fetch helpers ── */

async function fetchJson(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new UnprocessableEntityException(`Failed to fetch ${url}: ${response.status}`);
  return response.json();
}

async function fetchText(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new UnprocessableEntityException(`Failed to fetch ${url}: ${response.status}`);
  return response.text();
}

/* ── markdown parsing ── */

function ensureMarkdownPath(pathValue: string) {
  const normalized = pathValue.replace(/\\/g, '/');
  if (!normalized.endsWith('.md')) throw new UnprocessableEntityException(`Manifest file path must end in .md: ${pathValue}`);
  return normalized;
}

export function parseFrontmatterMarkdown(raw: string): MarkdownDoc {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return { frontmatter: {}, body: normalized.trim() };
  const closing = normalized.indexOf('\n---\n', 4);
  if (closing < 0) return { frontmatter: {}, body: normalized.trim() };
  const frontmatterRaw = normalized.slice(4, closing).trim();
  const body = normalized.slice(closing + 5).trim();
  const frontmatter: Record<string, unknown> = {};
  for (const line of frontmatterRaw.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const rawValue = line.slice(idx + 1).trim();
    if (!key) continue;
    if (rawValue === 'null') { frontmatter[key] = null; continue; }
    if (rawValue === 'true' || rawValue === 'false') { frontmatter[key] = rawValue === 'true'; continue; }
    if (/^-?\d+(\.\d+)?$/.test(rawValue)) { frontmatter[key] = Number(rawValue); continue; }
    try { frontmatter[key] = JSON.parse(rawValue); continue; } catch { frontmatter[key] = rawValue; }
  }
  return { frontmatter, body };
}

/* ── slug helpers ── */

export function uniqueNameBySlug(baseName: string, existingSlugs: Set<string>) {
  const baseSlug = normalizeAgentUrlKey(baseName) ?? 'agent';
  if (!existingSlugs.has(baseSlug)) return baseName;
  let idx = 2;
  while (true) {
    const candidateName = `${baseName} ${idx}`;
    const candidateSlug = normalizeAgentUrlKey(candidateName) ?? `agent-${idx}`;
    if (!existingSlugs.has(candidateSlug)) return candidateName;
    idx += 1;
  }
}

function asString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export { asString };

/* ── GitHub URL parsing ── */

function parseGitHubTreeUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  if (url.hostname !== 'github.com') throw new UnprocessableEntityException('GitHub source must use github.com URL');
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) throw new UnprocessableEntityException('Invalid GitHub URL');
  const owner = parts[0]!;
  const repo = parts[1]!.replace(/\.git$/i, '');
  let ref = 'main';
  let basePath = '';
  if (parts[2] === 'tree') {
    ref = parts[3] ?? 'main';
    basePath = parts.slice(4).join('/');
  }
  return { owner, repo, ref, basePath };
}

function resolveRawGitHubUrl(owner: string, repo: string, ref: string, filePath: string) {
  return `https://raw.githubusercontent.com/${owner}/${repo}/${ref}/${filePath.replace(/^\/+/, '')}`;
}

/* ── source resolution ── */

export async function resolveSource(source: CompanyPortabilityPreview['source']): Promise<ResolvedSource> {
  if (source.type === 'inline') {
    return { manifest: portabilityManifestSchema.parse(source.manifest), files: source.files, warnings: [] };
  }

  if (source.type === 'url') {
    const manifestJson = await fetchJson(source.url);
    const manifest = portabilityManifestSchema.parse(manifestJson);
    const base = new URL('.', source.url);
    const files: Record<string, string> = {};
    if (manifest.company?.path) {
      const companyPath = ensureMarkdownPath(manifest.company.path);
      files[companyPath] = await fetchText(new URL(companyPath, base).toString());
    }
    for (const agent of manifest.agents) {
      const filePath = ensureMarkdownPath(agent.path);
      files[filePath] = await fetchText(new URL(filePath, base).toString());
    }
    return { manifest, files, warnings: [] };
  }

  // GitHub source
  const parsed = parseGitHubTreeUrl(source.url);
  let ref = parsed.ref;
  const manifestRelativePath = [parsed.basePath, 'paperclip.manifest.json'].filter(Boolean).join('/');
  let manifest: CompanyPortabilityManifest | null = null;
  const warnings: string[] = [];
  try {
    manifest = portabilityManifestSchema.parse(
      await fetchJson(resolveRawGitHubUrl(parsed.owner, parsed.repo, ref, manifestRelativePath)),
    );
  } catch (err) {
    if (ref === 'main') {
      ref = 'master';
      warnings.push('GitHub ref main not found; falling back to master.');
      manifest = portabilityManifestSchema.parse(
        await fetchJson(resolveRawGitHubUrl(parsed.owner, parsed.repo, ref, manifestRelativePath)),
      );
    } else {
      throw err;
    }
  }

  const files: Record<string, string> = {};
  if (manifest!.company?.path) {
    files[manifest!.company.path] = await fetchText(
      resolveRawGitHubUrl(parsed.owner, parsed.repo, ref, [parsed.basePath, manifest!.company.path].filter(Boolean).join('/')),
    );
  }
  for (const agent of manifest!.agents) {
    files[agent.path] = await fetchText(
      resolveRawGitHubUrl(parsed.owner, parsed.repo, ref, [parsed.basePath, agent.path].filter(Boolean).join('/')),
    );
  }
  return { manifest: manifest!, files, warnings };
}

/* ── preview builder ── */

export async function buildPreview(
  input: CompanyPortabilityPreview,
  deps: {
    getCompanyById: (id: string) => Promise<{ id: string; name: string } | null>;
    listAgents: (companyId: string) => Promise<Array<{ id: string; name: string }>>;
  },
): Promise<ImportPlanInternal> {
  const include = normalizeInclude(input.include);
  const source = await resolveSource(input.source);
  const manifest = source.manifest;
  const collisionStrategy = input.collisionStrategy ?? DEFAULT_COLLISION_STRATEGY;
  const warnings = [...source.warnings];
  const errors: string[] = [];

  if (include.company && !manifest.company) errors.push('Manifest does not include company metadata.');

  const selectedSlugs = input.agents && input.agents !== 'all'
    ? Array.from(new Set(input.agents))
    : manifest.agents.map((a) => a.slug);
  const selectedAgents = manifest.agents.filter((a) => selectedSlugs.includes(a.slug));
  for (const missing of selectedSlugs.filter((s) => !manifest.agents.some((a) => a.slug === s))) {
    errors.push(`Selected agent slug not found in manifest: ${missing}`);
  }

  if (include.agents && selectedAgents.length === 0) warnings.push('No agents selected for import.');

  for (const agent of selectedAgents) {
    const filePath = ensureMarkdownPath(agent.path);
    const markdown = source.files[filePath];
    if (typeof markdown !== 'string') { errors.push(`Missing markdown file for agent ${agent.slug}: ${filePath}`); continue; }
    const parsed = parseFrontmatterMarkdown(markdown);
    if (parsed.frontmatter.kind !== 'agent') warnings.push(`Agent markdown ${filePath} does not declare kind: agent in frontmatter.`);
  }

  let targetCompanyId: string | null = null;
  let targetCompanyName: string | null = null;

  if (input.target.mode === 'existing_company') {
    const targetCompany = await deps.getCompanyById(input.target.companyId);
    if (!targetCompany) throw new UnprocessableEntityException('Target company not found');
    targetCompanyId = targetCompany.id;
    targetCompanyName = targetCompany.name;
  }

  const agentPlans: CompanyPortabilityPreviewAgentPlan[] = [];
  const existingSlugToAgent = new Map<string, { id: string; name: string }>();
  const existingSlugs = new Set<string>();

  if (input.target.mode === 'existing_company') {
    const existingAgents = await deps.listAgents(input.target.companyId);
    for (const existing of existingAgents) {
      const slug = normalizeAgentUrlKey(existing.name) ?? existing.id;
      if (!existingSlugToAgent.has(slug)) existingSlugToAgent.set(slug, existing);
      existingSlugs.add(slug);
    }
  }

  for (const manifestAgent of selectedAgents) {
    const existing = existingSlugToAgent.get(manifestAgent.slug) ?? null;
    if (!existing) {
      agentPlans.push({ slug: manifestAgent.slug, action: 'create', plannedName: manifestAgent.name, existingAgentId: null, reason: null });
      continue;
    }
    if (collisionStrategy === 'replace') {
      agentPlans.push({ slug: manifestAgent.slug, action: 'update', plannedName: existing.name, existingAgentId: existing.id, reason: 'Existing slug matched; replace strategy.' });
      continue;
    }
    if (collisionStrategy === 'skip') {
      agentPlans.push({ slug: manifestAgent.slug, action: 'skip', plannedName: existing.name, existingAgentId: existing.id, reason: 'Existing slug matched; skip strategy.' });
      continue;
    }
    const renamed = uniqueNameBySlug(manifestAgent.name, existingSlugs);
    existingSlugs.add(normalizeAgentUrlKey(renamed) ?? manifestAgent.slug);
    agentPlans.push({ slug: manifestAgent.slug, action: 'create', plannedName: renamed, existingAgentId: existing.id, reason: 'Existing slug matched; rename strategy.' });
  }

  const preview: CompanyPortabilityPreviewResult = {
    include,
    targetCompanyId,
    targetCompanyName,
    collisionStrategy,
    selectedAgentSlugs: selectedAgents.map((a) => a.slug),
    plan: {
      companyAction: input.target.mode === 'new_company' ? 'create' : include.company ? 'update' : 'none',
      agentPlans,
    },
    requiredSecrets: manifest.requiredSecrets ?? [],
    warnings,
    errors,
  };

  return { preview, source, include, collisionStrategy, selectedAgents };
}
