import { Module } from '@nestjs/common';

import { PROJECT_REPO } from '../../core/ports/index.js';
import { DrizzleProjectRepository } from '../../infrastructure/database/index.js';
import { ProjectsController } from './projects.controller.js';
import { ProjectsService } from './projects.service.js';

@Module({
  controllers: [ProjectsController],
  providers: [
    ProjectsService,
    { provide: PROJECT_REPO, useClass: DrizzleProjectRepository },
  ],
  exports: [ProjectsService],
})
export class ProjectsModule {}
