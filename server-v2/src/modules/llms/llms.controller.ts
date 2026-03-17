import { Controller, Get, Param, Res, ForbiddenException, NotFoundException, Inject } from '@nestjs/common';
import type { Response } from 'express';
import { AGENT_ICON_NAMES } from '@paperclipai/shared';
import { listServerAdapters } from '@paperclipai/server/adapters';

import { Public } from '../../common/index.js';

/**
 * LLM discovery endpoints — serves plain text adapter docs and icon lists.
 * Mounted at root level (not under /api prefix) to match old server behavior.
 *
 * Auth is skipped via @Public() because these are static discovery endpoints.
 * The old server checks canCreateAgents permission, but for v2 we keep it simple
 * and use @Public() since the content is non-sensitive documentation.
 */
@Controller()
export class LlmsController {
  @Public()
  @Get('llms/agent-configuration.txt')
  getAgentConfigurationIndex(@Res() res: Response): void {
    const adapters = listServerAdapters().sort((a, b) => a.type.localeCompare(b.type));
    const lines = [
      '# Paperclip Agent Configuration Index',
      '',
      'Installed adapters:',
      ...adapters.map((adapter) => `- ${adapter.type}: /llms/agent-configuration/${adapter.type}.txt`),
      '',
      'Related API endpoints:',
      '- GET /api/companies/:companyId/agent-configurations',
      '- GET /api/agents/:id/configuration',
      '- POST /api/companies/:companyId/agent-hires',
      '',
      'Agent identity references:',
      '- GET /llms/agent-icons.txt',
      '',
      'Notes:',
      '- Sensitive values are redacted in configuration read APIs.',
      '- New hires may be created in pending_approval state depending on company settings.',
      '',
    ];
    res.type('text/plain').send(lines.join('\n'));
  }

  @Public()
  @Get('llms/agent-icons.txt')
  getAgentIcons(@Res() res: Response): void {
    const lines = [
      '# Paperclip Agent Icon Names',
      '',
      'Set the `icon` field on hire/create payloads to one of:',
      ...AGENT_ICON_NAMES.map((name) => `- ${name}`),
      '',
      'Example:',
      '{ "name": "SearchOps", "role": "researcher", "icon": "search" }',
      '',
    ];
    res.type('text/plain').send(lines.join('\n'));
  }

  @Public()
  @Get('llms/agent-configuration/:adapterType.txt')
  getAdapterConfiguration(@Param('adapterType') adapterType: string, @Res() res: Response): void {
    const adapter = listServerAdapters().find((entry) => entry.type === adapterType);
    if (!adapter) {
      res.status(404).type('text/plain').send(`Unknown adapter type: ${adapterType}`);
      return;
    }
    res
      .type('text/plain')
      .send(
        adapter.agentConfigurationDoc ??
          `# ${adapterType} agent configuration\n\nNo adapter-specific documentation registered.`,
      );
  }
}
