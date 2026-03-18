import { Inject, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Db } from '@paperclipai/db';
import {
  normalizeAgentUrlKey,
  type CompanyPortabilityImportResult,
  type CompanyPortabilityPreviewResult,
} from '@paperclipai/shared';
import { logActivity } from '@paperclipai/server/services/activity-log';

import { COMPANY_REPO, type ICompanyRepository } from '../../core/ports/company.repository.js';
import { AGENT_REPO, type IAgentRepository } from '../../core/ports/agent.repository.js';
import { ACCESS_REPO, type IAccessRepository } from '../../core/ports/access.repository.js';
import { DATABASE } from '../../infrastructure/database/index.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CompanyPortabilityPreviewDto, CompanyPortabilityImportDto } from './dto/company-portability-import.dto.js';
import {
  buildPreview,
  parseFrontmatterMarkdown,
  asString,
  type ImportPlanInternal,
} from './companies-portability-import.helpers.js';

@Injectable()
export class CompaniesPortabilityImportService {
  constructor(
    @Inject(COMPANY_REPO) private readonly companyRepo: ICompanyRepository,
    @Inject(AGENT_REPO) private readonly agentRepo: IAgentRepository,
    @Inject(ACCESS_REPO) private readonly accessRepo: IAccessRepository,
    @Inject(DATABASE) private readonly db: Db,
  ) {}

  async previewImport(input: CompanyPortabilityPreviewDto): Promise<CompanyPortabilityPreviewResult> {
    const plan = await this.doBuildPreview(input);
    return plan.preview;
  }

  async importBundle(input: CompanyPortabilityImportDto, actor: Actor): Promise<CompanyPortabilityImportResult> {
    const plan = await this.doBuildPreview(input);
    if (plan.preview.errors.length > 0) {
      throw new UnprocessableEntityException(`Import preview has errors: ${plan.preview.errors.join('; ')}`);
    }

    const sourceManifest = plan.source.manifest;
    const warnings = [...plan.preview.warnings];
    const include = plan.include;
    const actorUserId = actor.type === 'board' ? actor.userId : null;

    let targetCompany: { id: string; name: string } | null = null;
    let companyAction: 'created' | 'updated' | 'unchanged' = 'unchanged';

    if (input.target.mode === 'new_company') {
      const companyName =
        asString(input.target.newCompanyName) ??
        sourceManifest.company?.name ??
        sourceManifest.source?.companyName ??
        'Imported Company';
      const created = await this.companyRepo.create({
        name: companyName,
        description: include.company ? (sourceManifest.company?.description ?? null) : null,
        brandColor: include.company ? (sourceManifest.company?.brandColor ?? null) : null,
        requireBoardApprovalForNewAgents: include.company
          ? (sourceManifest.company?.requireBoardApprovalForNewAgents ?? true)
          : true,
      });
      await this.accessRepo.ensureMembership(created.id, 'user', actorUserId ?? 'board', 'owner', 'active');
      targetCompany = created;
      companyAction = 'created';
    } else {
      targetCompany = await this.companyRepo.findById(input.target.companyId);
      if (!targetCompany) throw new UnprocessableEntityException('Target company not found');
      if (include.company && sourceManifest.company) {
        const updated = await this.companyRepo.update(targetCompany.id, {
          name: sourceManifest.company.name,
          description: sourceManifest.company.description,
          brandColor: sourceManifest.company.brandColor,
          requireBoardApprovalForNewAgents: sourceManifest.company.requireBoardApprovalForNewAgents,
        });
        targetCompany = updated ?? targetCompany;
        companyAction = 'updated';
      }
    }

    if (!targetCompany) throw new UnprocessableEntityException('Target company not found');

    const resultAgents: CompanyPortabilityImportResult['agents'] = [];
    const importedSlugToAgentId = new Map<string, string>();
    const existingSlugToAgentId = new Map<string, string>();
    const existingAgents = await this.agentRepo.findByCompany(targetCompany.id);
    for (const existing of existingAgents) {
      existingSlugToAgentId.set(normalizeAgentUrlKey(existing.name) ?? existing.id, existing.id);
    }

    if (include.agents) {
      for (const planAgent of plan.preview.plan.agentPlans) {
        const manifestAgent = plan.selectedAgents.find((a) => a.slug === planAgent.slug);
        if (!manifestAgent) continue;
        if (planAgent.action === 'skip') {
          resultAgents.push({ slug: planAgent.slug, id: planAgent.existingAgentId, action: 'skipped', name: planAgent.plannedName, reason: planAgent.reason });
          continue;
        }

        const markdownRaw = plan.source.files[manifestAgent.path];
        if (!markdownRaw) warnings.push(`Missing AGENTS markdown for ${manifestAgent.slug}; imported without prompt template.`);
        const markdown = markdownRaw ? parseFrontmatterMarkdown(markdownRaw) : { frontmatter: {}, body: '' };
        const adapterConfig = {
          ...manifestAgent.adapterConfig,
          promptTemplate: markdown.body || asString((manifestAgent.adapterConfig as Record<string, unknown>).promptTemplate) || '',
        } as Record<string, unknown>;
        delete adapterConfig.instructionsFilePath;
        const patch = {
          name: planAgent.plannedName,
          role: manifestAgent.role,
          title: manifestAgent.title,
          icon: manifestAgent.icon,
          capabilities: manifestAgent.capabilities,
          reportsTo: null,
          adapterType: manifestAgent.adapterType,
          adapterConfig,
          runtimeConfig: manifestAgent.runtimeConfig,
          budgetMonthlyCents: manifestAgent.budgetMonthlyCents,
          permissions: manifestAgent.permissions,
          metadata: manifestAgent.metadata,
        };

        if (planAgent.action === 'update' && planAgent.existingAgentId) {
          const updated = await this.agentRepo.update(planAgent.existingAgentId, patch);
          if (!updated) {
            warnings.push(`Skipped update for missing agent ${planAgent.existingAgentId}.`);
            resultAgents.push({ slug: planAgent.slug, id: null, action: 'skipped', name: planAgent.plannedName, reason: 'Existing target agent not found.' });
            continue;
          }
          importedSlugToAgentId.set(planAgent.slug, updated.id);
          existingSlugToAgentId.set(normalizeAgentUrlKey(updated.name) ?? updated.id, updated.id);
          resultAgents.push({ slug: planAgent.slug, id: updated.id, action: 'updated', name: updated.name, reason: planAgent.reason });
          continue;
        }

        const created = await this.agentRepo.create(targetCompany.id, patch);
        importedSlugToAgentId.set(planAgent.slug, created.id);
        existingSlugToAgentId.set(normalizeAgentUrlKey(created.name) ?? created.id, created.id);
        resultAgents.push({ slug: planAgent.slug, id: created.id, action: 'created', name: created.name, reason: planAgent.reason });
      }

      // Apply reporting links once all imported agent ids are available.
      for (const manifestAgent of plan.selectedAgents) {
        const agentId = importedSlugToAgentId.get(manifestAgent.slug);
        if (!agentId) continue;
        const managerSlug = manifestAgent.reportsToSlug;
        if (!managerSlug) continue;
        const managerId = importedSlugToAgentId.get(managerSlug) ?? existingSlugToAgentId.get(managerSlug) ?? null;
        if (!managerId || managerId === agentId) continue;
        try { await this.agentRepo.update(agentId, { reportsTo: managerId }); } catch {
          warnings.push(`Could not assign manager ${managerSlug} for imported agent ${manifestAgent.slug}.`);
        }
      }
    }

    const result: CompanyPortabilityImportResult = {
      company: { id: targetCompany.id, name: targetCompany.name, action: companyAction },
      agents: resultAgents,
      requiredSecrets: sourceManifest.requiredSecrets ?? [],
      warnings,
    };

    await logActivity(this.db, {
      companyId: targetCompany.id,
      actorType: actor.type === 'agent' ? 'agent' : 'user',
      actorId: actor.agentId ?? actor.userId ?? 'board',
      action: 'company.imported',
      entityType: 'company',
      entityId: targetCompany.id,
      agentId: actor.agentId ?? null,
      runId: actor.runId ?? null,
      details: {
        include: input.include ?? null,
        agentCount: resultAgents.length,
        warningCount: warnings.length,
        companyAction,
      },
    });

    return result;
  }

  private doBuildPreview(input: CompanyPortabilityPreviewDto): Promise<ImportPlanInternal> {
    return buildPreview(input, {
      getCompanyById: (id) => this.companyRepo.findById(id),
      listAgents: (companyId) => this.agentRepo.findByCompany(companyId),
    });
  }
}
