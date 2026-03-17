import fs from 'node:fs';
import path from 'node:path';
import { Injectable, NotFoundException } from '@nestjs/common';

const KNOWN_SKILLS = ['paperclip', 'para-memory-files', 'paperclip-create-agent'] as const;

@Injectable()
export class SkillsService {
  listSkills() {
    return {
      skills: KNOWN_SKILLS.map((name) => ({
        name,
        path: `/api/skills/${name}`,
      })),
    };
  }

  getSkillMarkdown(skillName: string): string {
    const normalized = skillName.trim().toLowerCase();
    if (!KNOWN_SKILLS.includes(normalized as (typeof KNOWN_SKILLS)[number])) {
      throw new NotFoundException('Skill not found');
    }
    const candidates = [
      path.resolve(process.cwd(), 'skills', normalized, 'SKILL.md'),
      path.resolve(process.cwd(), '..', 'skills', normalized, 'SKILL.md'),
    ];
    for (const skillPath of candidates) {
      try {
        return fs.readFileSync(skillPath, 'utf8');
      } catch {
        // Continue to next candidate.
      }
    }
    throw new NotFoundException('Skill not found');
  }
}
