import { Inject, Injectable, NotFoundException, ConflictException, UnprocessableEntityException } from '@nestjs/common';
import { isUuidLike } from '@paperclipai/shared';

import { PROJECT_REPO, type IProjectRepository } from '../../core/ports/index.js';
import type { ProjectWithGoals, ProjectWorkspace } from '../../core/entities/project.entity.js';
import type { Actor } from '../../common/types/actor.types.js';
import type { CreateProjectDto } from './dto/create-project.dto.js';
import type { UpdateProjectDto } from './dto/update-project.dto.js';
import type { CreateWorkspaceDto, UpdateWorkspaceDto } from './dto/workspace.dto.js';

@Injectable()
export class ProjectsService {
  constructor(
    @Inject(PROJECT_REPO) private readonly projectRepo: IProjectRepository,
  ) {}

  async list(companyId: string): Promise<ProjectWithGoals[]> {
    return this.projectRepo.findByCompany(companyId);
  }

  async getById(id: string): Promise<ProjectWithGoals> {
    const project = await this.projectRepo.findById(id);
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  /** Resolve shortname or UUID to canonical project ID. */
  async resolveId(rawId: string, companyId: string | null): Promise<string> {
    if (isUuidLike(rawId)) return rawId;
    if (!companyId) return rawId;
    const resolved = await this.projectRepo.resolveByReference(companyId, rawId);
    if (resolved.ambiguous) {
      throw new ConflictException('Project shortname is ambiguous in this company. Use the project ID.');
    }
    return resolved.project?.id ?? rawId;
  }

  async create(companyId: string, dto: CreateProjectDto): Promise<{ project: ProjectWithGoals; workspaceId: string | null }> {
    const { workspace: workspaceData, ...projectData } = dto;
    const project = await this.projectRepo.create(companyId, projectData as any);

    let createdWorkspaceId: string | null = null;
    if (workspaceData) {
      const ws = await this.projectRepo.createWorkspace(project.id, workspaceData);
      if (!ws) {
        // Rollback project
        await this.projectRepo.delete(project.id);
        throw new UnprocessableEntityException('Invalid project workspace payload');
      }
      createdWorkspaceId = ws.id;
    }

    // Re-hydrate if workspace was created
    const hydrated = workspaceData ? (await this.projectRepo.findById(project.id)) ?? project : project;
    return { project: hydrated, workspaceId: createdWorkspaceId };
  }

  async update(id: string, dto: UpdateProjectDto): Promise<ProjectWithGoals> {
    const project = await this.projectRepo.update(id, dto as any);
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async remove(id: string): Promise<ProjectWithGoals> {
    const project = await this.projectRepo.delete(id);
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async listWorkspaces(projectId: string): Promise<ProjectWorkspace[]> {
    return this.projectRepo.listWorkspaces(projectId);
  }

  async createWorkspace(projectId: string, dto: CreateWorkspaceDto): Promise<ProjectWorkspace> {
    const ws = await this.projectRepo.createWorkspace(projectId, dto);
    if (!ws) throw new UnprocessableEntityException('Invalid project workspace payload');
    return ws;
  }

  async updateWorkspace(projectId: string, workspaceId: string, dto: UpdateWorkspaceDto): Promise<ProjectWorkspace> {
    const ws = await this.projectRepo.updateWorkspace(projectId, workspaceId, dto);
    if (!ws) throw new UnprocessableEntityException('Invalid project workspace payload');
    return ws;
  }

  async removeWorkspace(projectId: string, workspaceId: string): Promise<ProjectWorkspace> {
    const ws = await this.projectRepo.removeWorkspace(projectId, workspaceId);
    if (!ws) throw new NotFoundException('Project workspace not found');
    return ws;
  }
}
