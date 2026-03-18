import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CompanyMemberGuard } from '../../common/guards/company-member.guard.js';
import { CurrentActor } from '../../common/decorators/current-actor.decorator.js';
import type { Actor } from '../../common/types/actor.types.js';
import { AgentsConfigService } from './agents-config.service.js';

@Controller()
export class AgentsConfigController {
  constructor(@Inject(AgentsConfigService) private readonly configService: AgentsConfigService) {}

  /** GET /agents/me — current agent identity with chain of command */
  @Get('agents/me')
  getMe(@CurrentActor() actor: Actor) {
    return this.configService.getMe(actor);
  }

  /** GET /agents/me/inbox-lite — lightweight issue inbox for current agent */
  @Get('agents/me/inbox-lite')
  getInboxLite(@CurrentActor() actor: Actor) {
    return this.configService.getInboxLite(actor);
  }

  /** GET /agents/:id/configuration — redacted configuration view */
  @Get('agents/:id/configuration')
  getConfiguration(@Param('id') id: string) {
    return this.configService.getConfiguration(id);
  }

  /** GET /agents/:id/config-revisions — list all config revisions */
  @Get('agents/:id/config-revisions')
  listConfigRevisions(@Param('id') id: string) {
    return this.configService.listConfigRevisions(id);
  }

  /** GET /agents/:id/config-revisions/:revisionId — single revision detail */
  @Get('agents/:id/config-revisions/:revisionId')
  getConfigRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
  ) {
    return this.configService.getConfigRevision(id, revisionId);
  }

  /** POST /agents/:id/config-revisions/:revisionId/rollback — rollback config */
  @Post('agents/:id/config-revisions/:revisionId/rollback')
  rollbackConfigRevision(
    @Param('id') id: string,
    @Param('revisionId') revisionId: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.configService.rollbackConfigRevision(id, revisionId, actor);
  }

  /** GET /companies/:companyId/agent-configurations — all agent configs for a company */
  @Get('companies/:companyId/agent-configurations')
  @UseGuards(CompanyMemberGuard)
  listCompanyAgentConfigurations(@Param('companyId') companyId: string) {
    return this.configService.listCompanyAgentConfigurations(companyId);
  }
}
