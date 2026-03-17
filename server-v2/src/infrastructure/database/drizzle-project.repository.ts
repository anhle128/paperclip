import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '@paperclipai/db';
import {
  projects,
  projectGoals,
  goals,
  projectWorkspaces,
  workspaceRuntimeServices,
} from '@paperclipai/db';
import {
  PROJECT_COLORS,
  deriveProjectUrlKey,
  isUuidLike,
  normalizeProjectUrlKey,
  type ProjectExecutionWorkspacePolicy,
  type ProjectGoalRef,
  type ProjectWorkspace as SharedProjectWorkspace,
  type WorkspaceRuntimeService,
} from '@paperclipai/shared';

import { DATABASE } from './database.module.js';
import type { IProjectRepository, CreateWorkspaceInput } from '../../core/ports/project.repository.js';
import type { ProjectWithGoals, ProjectWorkspace } from '../../core/entities/project.entity.js';

type ProjectRow = typeof projects.$inferSelect;
type ProjectWorkspaceRow = typeof projectWorkspaces.$inferSelect;
type WorkspaceRuntimeServiceRow = typeof workspaceRuntimeServices.$inferSelect;

const REPO_ONLY_CWD_SENTINEL = '/__paperclip_repo_only__';

/* ---------- helpers ---------- */

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeWorkspaceCwd(value: unknown): string | null {
  const cwd = readNonEmptyString(value);
  if (!cwd) return null;
  return cwd === REPO_ONLY_CWD_SENTINEL ? null : cwd;
}

function deriveNameFromCwd(cwd: string): string {
  const normalized = cwd.replace(/[\\/]+$/, '');
  const segments = normalized.split(/[\\/]/).filter(Boolean);
  return segments[segments.length - 1] ?? 'Local folder';
}

function deriveNameFromRepoUrl(repoUrl: string): string {
  try {
    const url = new URL(repoUrl);
    const cleanedPath = url.pathname.replace(/\/+$/, '');
    const lastSegment = cleanedPath.split('/').filter(Boolean).pop() ?? '';
    return lastSegment.replace(/\.git$/i, '') || repoUrl;
  } catch {
    return repoUrl;
  }
}

function deriveWorkspaceName(input: { name?: string | null; cwd?: string | null; repoUrl?: string | null }) {
  const explicit = readNonEmptyString(input.name);
  if (explicit) return explicit;
  const cwd = readNonEmptyString(input.cwd);
  if (cwd) return deriveNameFromCwd(cwd);
  const repoUrl = readNonEmptyString(input.repoUrl);
  if (repoUrl) return deriveNameFromRepoUrl(repoUrl);
  return 'Workspace';
}

function parseExecutionWorkspacePolicy(raw: unknown): ProjectExecutionWorkspacePolicy | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const parsed = raw as Record<string, unknown>;
  if (Object.keys(parsed).length === 0) return null;
  return parsed as unknown as ProjectExecutionWorkspacePolicy;
}

function toRuntimeService(row: WorkspaceRuntimeServiceRow): WorkspaceRuntimeService {
  return {
    id: row.id,
    companyId: row.companyId,
    projectId: row.projectId ?? null,
    projectWorkspaceId: row.projectWorkspaceId ?? null,
    issueId: row.issueId ?? null,
    scopeType: row.scopeType as WorkspaceRuntimeService['scopeType'],
    scopeId: row.scopeId ?? null,
    serviceName: row.serviceName,
    status: row.status as WorkspaceRuntimeService['status'],
    lifecycle: row.lifecycle as WorkspaceRuntimeService['lifecycle'],
    reuseKey: row.reuseKey ?? null,
    command: row.command ?? null,
    cwd: row.cwd ?? null,
    port: row.port ?? null,
    url: row.url ?? null,
    provider: row.provider as WorkspaceRuntimeService['provider'],
    providerRef: row.providerRef ?? null,
    ownerAgentId: row.ownerAgentId ?? null,
    startedByRunId: row.startedByRunId ?? null,
    lastUsedAt: row.lastUsedAt,
    startedAt: row.startedAt,
    stoppedAt: row.stoppedAt ?? null,
    stopPolicy: (row.stopPolicy as Record<string, unknown> | null) ?? null,
    healthStatus: row.healthStatus as WorkspaceRuntimeService['healthStatus'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toWorkspace(row: ProjectWorkspaceRow, runtimeServices: WorkspaceRuntimeService[] = []): ProjectWorkspace {
  return {
    id: row.id,
    companyId: row.companyId,
    projectId: row.projectId,
    name: row.name,
    cwd: row.cwd,
    repoUrl: row.repoUrl ?? null,
    repoRef: row.repoRef ?? null,
    metadata: (row.metadata as Record<string, unknown> | null) ?? null,
    isPrimary: row.isPrimary,
    runtimeServices,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function pickPrimaryWorkspace(
  rows: ProjectWorkspaceRow[],
  runtimeMap?: Map<string, WorkspaceRuntimeService[]>,
): ProjectWorkspace | null {
  if (rows.length === 0) return null;
  const primary = rows.find((r) => r.isPrimary) ?? rows[0];
  return toWorkspace(primary, runtimeMap?.get(primary.id) ?? []);
}

function resolveGoalIds(data: { goalIds?: string[]; goalId?: string | null }): string[] | undefined {
  if (data.goalIds !== undefined) return data.goalIds;
  if (data.goalId !== undefined) return data.goalId ? [data.goalId] : [];
  return undefined;
}

function resolveProjectNameForUniqueShortname(
  requestedName: string,
  existingProjects: { id: string; name: string }[],
  options?: { excludeProjectId?: string | null },
): string {
  const requestedShortname = normalizeProjectUrlKey(requestedName);
  if (!requestedShortname) return requestedName;

  const usedShortnames = new Set(
    existingProjects
      .filter((p) => !(options?.excludeProjectId && p.id === options.excludeProjectId))
      .map((p) => normalizeProjectUrlKey(p.name))
      .filter((v): v is string => v !== null),
  );
  if (!usedShortnames.has(requestedShortname)) return requestedName;

  for (let suffix = 2; suffix < 10_000; suffix += 1) {
    const candidateName = `${requestedName} ${suffix}`;
    const candidateShortname = normalizeProjectUrlKey(candidateName);
    if (candidateShortname && !usedShortnames.has(candidateShortname)) return candidateName;
  }
  return `${requestedName} ${Date.now()}`;
}

/* ---------- repository ---------- */

@Injectable()
export class DrizzleProjectRepository implements IProjectRepository {
  constructor(@Inject(DATABASE) private readonly db: Db) {}

  /* --- goal enrichment --- */

  private async attachGoals(rows: ProjectRow[]): Promise<ProjectWithGoals[]> {
    if (rows.length === 0) return [];
    const projectIds = rows.map((r) => r.id);
    const links = await this.db
      .select({ projectId: projectGoals.projectId, goalId: projectGoals.goalId, goalTitle: goals.title })
      .from(projectGoals)
      .innerJoin(goals, eq(projectGoals.goalId, goals.id))
      .where(inArray(projectGoals.projectId, projectIds));

    const map = new Map<string, ProjectGoalRef[]>();
    for (const link of links) {
      let arr = map.get(link.projectId);
      if (!arr) { arr = []; map.set(link.projectId, arr); }
      arr.push({ id: link.goalId, title: link.goalTitle });
    }

    return rows.map((r) => {
      const g = map.get(r.id) ?? [];
      return {
        ...r,
        urlKey: deriveProjectUrlKey(r.name, r.id),
        goalIds: g.map((x) => x.id),
        goals: g,
        executionWorkspacePolicy: parseExecutionWorkspacePolicy(r.executionWorkspacePolicy),
        workspaces: [],
        primaryWorkspace: null,
      } as ProjectWithGoals;
    });
  }

  /* --- workspace enrichment --- */

  private async loadRuntimeServicesMap(companyId: string, workspaceIds: string[]) {
    if (workspaceIds.length === 0) return new Map<string, WorkspaceRuntimeService[]>();
    const rows = await this.db
      .select()
      .from(workspaceRuntimeServices)
      .where(and(eq(workspaceRuntimeServices.companyId, companyId), inArray(workspaceRuntimeServices.projectWorkspaceId, workspaceIds)))
      .orderBy(desc(workspaceRuntimeServices.updatedAt), desc(workspaceRuntimeServices.createdAt));
    const grouped = new Map<string, WorkspaceRuntimeService[]>();
    for (const row of rows) {
      if (!row.projectWorkspaceId) continue;
      const existing = grouped.get(row.projectWorkspaceId);
      if (existing) existing.push(toRuntimeService(row));
      else grouped.set(row.projectWorkspaceId, [toRuntimeService(row)]);
    }
    return grouped;
  }

  private async attachWorkspaces(rows: ProjectWithGoals[]): Promise<ProjectWithGoals[]> {
    if (rows.length === 0) return [];
    const projectIds = rows.map((r) => r.id);
    const wsRows = await this.db
      .select()
      .from(projectWorkspaces)
      .where(inArray(projectWorkspaces.projectId, projectIds))
      .orderBy(desc(projectWorkspaces.isPrimary), asc(projectWorkspaces.createdAt), asc(projectWorkspaces.id));

    const runtimeMap = await this.loadRuntimeServicesMap(
      rows[0]!.companyId,
      wsRows.map((w) => w.id),
    );

    const map = new Map<string, ProjectWorkspaceRow[]>();
    for (const row of wsRows) {
      let arr = map.get(row.projectId);
      if (!arr) { arr = []; map.set(row.projectId, arr); }
      arr.push(row);
    }

    return rows.map((row) => {
      const pwRows = map.get(row.id) ?? [];
      const workspaces = pwRows.map((w) => toWorkspace(w, runtimeMap.get(w.id) ?? []));
      return { ...row, workspaces, primaryWorkspace: pickPrimaryWorkspace(pwRows, runtimeMap) };
    });
  }

  private async enrichProject(row: ProjectRow): Promise<ProjectWithGoals | null> {
    const [withGoals] = await this.attachGoals([row]);
    if (!withGoals) return null;
    const [enriched] = await this.attachWorkspaces([withGoals]);
    return enriched ?? null;
  }

  /* --- goal sync --- */

  private async syncGoalLinks(projectId: string, companyId: string, goalIds: string[]) {
    await this.db.delete(projectGoals).where(eq(projectGoals.projectId, projectId));
    if (goalIds.length > 0) {
      await this.db.insert(projectGoals).values(goalIds.map((goalId) => ({ projectId, goalId, companyId })));
    }
  }

  /* --- primary workspace invariant --- */

  private async ensureSinglePrimary(tx: any, companyId: string, projectId: string, keepId: string) {
    await tx
      .update(projectWorkspaces)
      .set({ isPrimary: false, updatedAt: new Date() })
      .where(and(eq(projectWorkspaces.companyId, companyId), eq(projectWorkspaces.projectId, projectId)));
    await tx
      .update(projectWorkspaces)
      .set({ isPrimary: true, updatedAt: new Date() })
      .where(and(eq(projectWorkspaces.companyId, companyId), eq(projectWorkspaces.projectId, projectId), eq(projectWorkspaces.id, keepId)));
  }

  /* --- IProjectRepository --- */

  async findByCompany(companyId: string): Promise<ProjectWithGoals[]> {
    const rows = await this.db.select().from(projects).where(eq(projects.companyId, companyId));
    const withGoals = await this.attachGoals(rows);
    return this.attachWorkspaces(withGoals);
  }

  async findById(id: string): Promise<ProjectWithGoals | null> {
    const row = await this.db.select().from(projects).where(eq(projects.id, id)).then((r) => r[0] ?? null);
    if (!row) return null;
    return this.enrichProject(row);
  }

  async create(companyId: string, data: Record<string, any> & { name: string; goalIds?: string[] }): Promise<ProjectWithGoals> {
    const { goalIds: inputGoalIds, ...projectData } = data;
    const ids = resolveGoalIds({ goalIds: inputGoalIds, goalId: projectData.goalId });

    // Auto-assign color
    if (!projectData.color) {
      const existing = await this.db.select({ color: projects.color }).from(projects).where(eq(projects.companyId, companyId));
      const usedColors = new Set(existing.map((r) => r.color).filter(Boolean));
      projectData.color = PROJECT_COLORS.find((c) => !usedColors.has(c)) ?? PROJECT_COLORS[existing.length % PROJECT_COLORS.length];
    }

    // Resolve unique shortname
    const existingProjects = await this.db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.companyId, companyId));
    projectData.name = resolveProjectNameForUniqueShortname(projectData.name, existingProjects);

    const legacyGoalId = ids && ids.length > 0 ? ids[0] : projectData.goalId ?? null;
    const row = await this.db
      .insert(projects)
      .values({ ...projectData, goalId: legacyGoalId, companyId } as typeof projects.$inferInsert)
      .returning()
      .then((r) => r[0]);

    if (ids && ids.length > 0) {
      await this.syncGoalLinks(row.id, companyId, ids);
    }

    return (await this.enrichProject(row))!;
  }

  async update(id: string, data: Record<string, any> & { goalIds?: string[] }): Promise<ProjectWithGoals | null> {
    const { goalIds: inputGoalIds, ...projectData } = data;
    const ids = resolveGoalIds({ goalIds: inputGoalIds, goalId: projectData.goalId });

    const existing = await this.db
      .select({ id: projects.id, companyId: projects.companyId, name: projects.name })
      .from(projects)
      .where(eq(projects.id, id))
      .then((r) => r[0] ?? null);
    if (!existing) return null;

    // Check shortname collision on name change
    if (projectData.name !== undefined) {
      const existingShortname = normalizeProjectUrlKey(existing.name);
      const nextShortname = normalizeProjectUrlKey(projectData.name);
      if (existingShortname !== nextShortname) {
        const allProjects = await this.db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.companyId, existing.companyId));
        projectData.name = resolveProjectNameForUniqueShortname(projectData.name, allProjects, { excludeProjectId: id });
      }
    }

    const updates: Record<string, any> = { ...projectData, updatedAt: new Date() };
    if (ids !== undefined) {
      updates.goalId = ids.length > 0 ? ids[0] : null;
    }

    const row = await this.db
      .update(projects)
      .set(updates)
      .where(eq(projects.id, id))
      .returning()
      .then((r) => r[0] ?? null);
    if (!row) return null;

    if (ids !== undefined) {
      await this.syncGoalLinks(id, row.companyId, ids);
    }

    return this.enrichProject(row);
  }

  async delete(id: string): Promise<ProjectWithGoals | null> {
    const existing = await this.findById(id);
    if (!existing) return null;
    await this.db.delete(projects).where(eq(projects.id, id));
    return existing;
  }

  async resolveByReference(companyId: string, reference: string) {
    const raw = reference.trim();
    if (raw.length === 0) return { project: null, ambiguous: false };

    if (isUuidLike(raw)) {
      const row = await this.db
        .select({ id: projects.id, companyId: projects.companyId, name: projects.name })
        .from(projects)
        .where(and(eq(projects.id, raw), eq(projects.companyId, companyId)))
        .then((r) => r[0] ?? null);
      if (!row) return { project: null, ambiguous: false };
      return { project: { id: row.id, companyId: row.companyId, urlKey: deriveProjectUrlKey(row.name, row.id) }, ambiguous: false };
    }

    const urlKey = normalizeProjectUrlKey(raw);
    if (!urlKey) return { project: null, ambiguous: false };

    const rows = await this.db
      .select({ id: projects.id, companyId: projects.companyId, name: projects.name })
      .from(projects)
      .where(eq(projects.companyId, companyId));
    const matches = rows.filter((r) => deriveProjectUrlKey(r.name, r.id) === urlKey);

    if (matches.length === 1) {
      const m = matches[0]!;
      return { project: { id: m.id, companyId: m.companyId, urlKey: deriveProjectUrlKey(m.name, m.id) }, ambiguous: false };
    }
    if (matches.length > 1) return { project: null, ambiguous: true };
    return { project: null, ambiguous: false };
  }

  /* --- workspace operations --- */

  async listWorkspaces(projectId: string): Promise<ProjectWorkspace[]> {
    const rows = await this.db
      .select()
      .from(projectWorkspaces)
      .where(eq(projectWorkspaces.projectId, projectId))
      .orderBy(desc(projectWorkspaces.isPrimary), asc(projectWorkspaces.createdAt), asc(projectWorkspaces.id));
    if (rows.length === 0) return [];
    const runtimeMap = await this.loadRuntimeServicesMap(rows[0]!.companyId, rows.map((w) => w.id));
    return rows.map((r) => toWorkspace(r, runtimeMap.get(r.id) ?? []));
  }

  async createWorkspace(projectId: string, data: CreateWorkspaceInput): Promise<ProjectWorkspace | null> {
    const project = await this.db.select().from(projects).where(eq(projects.id, projectId)).then((r) => r[0] ?? null);
    if (!project) return null;

    const cwd = normalizeWorkspaceCwd(data.cwd);
    const repoUrl = readNonEmptyString(data.repoUrl);
    if (!cwd && !repoUrl) return null;

    const name = deriveWorkspaceName({ name: data.name, cwd, repoUrl });
    const existing = await this.db.select().from(projectWorkspaces).where(eq(projectWorkspaces.projectId, projectId));
    const shouldBePrimary = data.isPrimary === true || existing.length === 0;

    const created = await this.db.transaction(async (tx) => {
      if (shouldBePrimary) {
        await tx
          .update(projectWorkspaces)
          .set({ isPrimary: false, updatedAt: new Date() })
          .where(and(eq(projectWorkspaces.companyId, project.companyId), eq(projectWorkspaces.projectId, projectId)));
      }
      return tx
        .insert(projectWorkspaces)
        .values({
          companyId: project.companyId,
          projectId,
          name,
          cwd: cwd ?? null,
          repoUrl: repoUrl ?? null,
          repoRef: readNonEmptyString(data.repoRef),
          metadata: (data.metadata as Record<string, unknown> | null | undefined) ?? null,
          isPrimary: shouldBePrimary,
        })
        .returning()
        .then((r) => r[0] ?? null);
    });

    return created ? toWorkspace(created) : null;
  }

  async updateWorkspace(projectId: string, workspaceId: string, data: Partial<CreateWorkspaceInput>): Promise<ProjectWorkspace | null> {
    const existing = await this.db
      .select()
      .from(projectWorkspaces)
      .where(and(eq(projectWorkspaces.id, workspaceId), eq(projectWorkspaces.projectId, projectId)))
      .then((r) => r[0] ?? null);
    if (!existing) return null;

    const nextCwd = data.cwd !== undefined ? normalizeWorkspaceCwd(data.cwd) : normalizeWorkspaceCwd(existing.cwd);
    const nextRepoUrl = data.repoUrl !== undefined ? readNonEmptyString(data.repoUrl) : readNonEmptyString(existing.repoUrl);
    if (!nextCwd && !nextRepoUrl) return null;

    const patch: Record<string, any> = { updatedAt: new Date() };
    if (data.name !== undefined) patch.name = deriveWorkspaceName({ name: data.name, cwd: nextCwd, repoUrl: nextRepoUrl });
    if (data.name === undefined && (data.cwd !== undefined || data.repoUrl !== undefined)) {
      patch.name = deriveWorkspaceName({ cwd: nextCwd, repoUrl: nextRepoUrl });
    }
    if (data.cwd !== undefined) patch.cwd = nextCwd ?? null;
    if (data.repoUrl !== undefined) patch.repoUrl = nextRepoUrl ?? null;
    if (data.repoRef !== undefined) patch.repoRef = readNonEmptyString(data.repoRef);
    if (data.metadata !== undefined) patch.metadata = data.metadata;

    const updated = await this.db.transaction(async (tx) => {
      if (data.isPrimary === true) {
        await tx
          .update(projectWorkspaces)
          .set({ isPrimary: false, updatedAt: new Date() })
          .where(and(eq(projectWorkspaces.companyId, existing.companyId), eq(projectWorkspaces.projectId, projectId)));
        patch.isPrimary = true;
      } else if (data.isPrimary === false) {
        patch.isPrimary = false;
      }

      const row = await tx
        .update(projectWorkspaces)
        .set(patch)
        .where(eq(projectWorkspaces.id, workspaceId))
        .returning()
        .then((r) => r[0] ?? null);
      if (!row) return null;

      if (row.isPrimary) return row;

      // Ensure at least one primary exists
      const hasPrimary = await tx
        .select({ id: projectWorkspaces.id })
        .from(projectWorkspaces)
        .where(and(eq(projectWorkspaces.companyId, row.companyId), eq(projectWorkspaces.projectId, row.projectId), eq(projectWorkspaces.isPrimary, true)))
        .then((r) => r[0] ?? null);

      if (!hasPrimary) {
        const alternate = await tx
          .select({ id: projectWorkspaces.id })
          .from(projectWorkspaces)
          .where(and(eq(projectWorkspaces.companyId, row.companyId), eq(projectWorkspaces.projectId, row.projectId)))
          .orderBy(asc(projectWorkspaces.createdAt), asc(projectWorkspaces.id))
          .then((r) => r.find((c) => c.id !== row.id) ?? null);
        await this.ensureSinglePrimary(tx, row.companyId, row.projectId, alternate?.id ?? row.id);
        return tx.select().from(projectWorkspaces).where(eq(projectWorkspaces.id, row.id)).then((r) => r[0] ?? row);
      }

      return row;
    });

    return updated ? toWorkspace(updated) : null;
  }

  async removeWorkspace(projectId: string, workspaceId: string): Promise<ProjectWorkspace | null> {
    const existing = await this.db
      .select()
      .from(projectWorkspaces)
      .where(and(eq(projectWorkspaces.id, workspaceId), eq(projectWorkspaces.projectId, projectId)))
      .then((r) => r[0] ?? null);
    if (!existing) return null;

    const removed = await this.db.transaction(async (tx) => {
      const row = await tx.delete(projectWorkspaces).where(eq(projectWorkspaces.id, workspaceId)).returning().then((r) => r[0] ?? null);
      if (!row) return null;

      if (!row.isPrimary) return row;

      // Promote next workspace if deleted was primary
      const next = await tx
        .select()
        .from(projectWorkspaces)
        .where(and(eq(projectWorkspaces.companyId, row.companyId), eq(projectWorkspaces.projectId, row.projectId)))
        .orderBy(asc(projectWorkspaces.createdAt), asc(projectWorkspaces.id))
        .limit(1)
        .then((r) => r[0] ?? null);
      if (next) {
        await this.ensureSinglePrimary(tx, row.companyId, row.projectId, next.id);
      }

      return row;
    });

    return removed ? toWorkspace(removed) : null;
  }
}
