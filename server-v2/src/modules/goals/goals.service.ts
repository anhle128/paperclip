import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { GOAL_REPO, type IGoalRepository } from '../../core/ports/index.js';
import type { Goal } from '../../core/entities/goal.entity.js';
import type { CreateGoalDto } from './dto/create-goal.dto.js';
import type { UpdateGoalDto } from './dto/update-goal.dto.js';

@Injectable()
export class GoalsService {
  constructor(
    @Inject(GOAL_REPO) private readonly goalRepo: IGoalRepository,
  ) {}

  async list(companyId: string): Promise<Goal[]> {
    return this.goalRepo.findByCompany(companyId);
  }

  async getById(id: string): Promise<Goal> {
    const goal = await this.goalRepo.findById(id);
    if (!goal) throw new NotFoundException('Goal not found');
    return goal;
  }

  async create(companyId: string, dto: CreateGoalDto): Promise<Goal> {
    return this.goalRepo.create({
      companyId,
      title: dto.title,
      description: dto.description ?? null,
      level: dto.level ?? 'task',
      status: dto.status ?? 'planned',
      parentId: dto.parentId ?? null,
      ownerAgentId: dto.ownerAgentId ?? null,
    });
  }

  async update(id: string, dto: UpdateGoalDto): Promise<Goal> {
    const goal = await this.goalRepo.update(id, dto);
    if (!goal) throw new NotFoundException('Goal not found');
    return goal;
  }

  async remove(id: string): Promise<Goal> {
    const goal = await this.goalRepo.findById(id);
    if (!goal) throw new NotFoundException('Goal not found');
    const deleted = await this.goalRepo.delete(id);
    if (!deleted) throw new NotFoundException('Goal not found');
    return goal;
  }
}
