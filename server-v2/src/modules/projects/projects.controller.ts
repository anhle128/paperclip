import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UsePipes,
} from '@nestjs/common';
import type { Response } from 'express';

import { ZodValidationPipe } from '../../common/pipes/index.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import type { Actor } from '../../common/types/actor.types.js';
import { ProjectsService } from './projects.service.js';
import {
  createProjectSchema,
  updateProjectSchema,
  createProjectWorkspaceSchema,
  updateProjectWorkspaceSchema,
} from './dto/index.js';
import type { CreateProjectDto, UpdateProjectDto, CreateWorkspaceDto, UpdateWorkspaceDto } from './dto/index.js';

@Controller()
export class ProjectsController {
  constructor(@Inject(ProjectsService) private readonly projectsService: ProjectsService) {}

  @Get('companies/:companyId/projects')
  list(@Param('companyId') companyId: string) {
    return this.projectsService.list(companyId);
  }

  @Get('projects/:id')
  async getById(
    @Param('id') rawId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    return this.projectsService.getById(id);
  }

  @Post('companies/:companyId/projects')
  @UsePipes(new ZodValidationPipe(createProjectSchema))
  async create(
    @Param('companyId') companyId: string,
    @Body() dto: CreateProjectDto,
    @Res() res: Response,
  ) {
    const { project } = await this.projectsService.create(companyId, dto);
    res.status(201).json(project);
  }

  @Patch('projects/:id')
  @UsePipes(new ZodValidationPipe(updateProjectSchema))
  async update(
    @Param('id') rawId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
    @Body() dto: UpdateProjectDto,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    return this.projectsService.update(id, dto);
  }

  @Get('projects/:id/workspaces')
  async listWorkspaces(
    @Param('id') rawId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    // Verify project exists
    await this.projectsService.getById(id);
    return this.projectsService.listWorkspaces(id);
  }

  @Post('projects/:id/workspaces')
  @UsePipes(new ZodValidationPipe(createProjectWorkspaceSchema))
  async createWorkspace(
    @Param('id') rawId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
    @Body() dto: CreateWorkspaceDto,
    @Res() res: Response,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    await this.projectsService.getById(id);
    const workspace = await this.projectsService.createWorkspace(id, dto);
    res.status(201).json(workspace);
  }

  @Patch('projects/:id/workspaces/:workspaceId')
  @UsePipes(new ZodValidationPipe(updateProjectWorkspaceSchema))
  async updateWorkspace(
    @Param('id') rawId: string,
    @Param('workspaceId') workspaceId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
    @Body() dto: UpdateWorkspaceDto,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    await this.projectsService.getById(id);
    // Verify workspace exists
    const workspaces = await this.projectsService.listWorkspaces(id);
    if (!workspaces.some((w) => w.id === workspaceId)) {
      throw new NotFoundException('Project workspace not found');
    }
    return this.projectsService.updateWorkspace(id, workspaceId, dto);
  }

  @Delete('projects/:id/workspaces/:workspaceId')
  async removeWorkspace(
    @Param('id') rawId: string,
    @Param('workspaceId') workspaceId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    await this.projectsService.getById(id);
    return this.projectsService.removeWorkspace(id, workspaceId);
  }

  @Delete('projects/:id')
  async remove(
    @Param('id') rawId: string,
    @Query('companyId') queryCompanyId: string | undefined,
    @CurrentActor() actor: Actor,
  ) {
    const companyId = queryCompanyId?.trim() || (actor.type === 'agent' ? actor.companyId : null) || null;
    const id = await this.projectsService.resolveId(rawId, companyId);
    return this.projectsService.remove(id);
  }
}
