import path from 'node:path';
import { UnprocessableEntityException } from '@nestjs/common';

/** Default adapter config keys for instructions file paths by adapter type */
export const DEFAULT_INSTRUCTIONS_PATH_KEYS: Record<string, string> = {
  claude_local: 'instructionsFilePath',
  codex_local: 'instructionsFilePath',
  gemini_local: 'instructionsFilePath',
  opencode_local: 'instructionsFilePath',
  cursor: 'instructionsFilePath',
};

/** Safely cast unknown to a Record, returning null for non-objects */
export function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** Trim string and return null if empty */
export function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Resolve candidate instructions path (absolute or relative to adapterConfig.cwd) */
export function resolveInstructionsFilePath(candidatePath: string, adapterConfig: Record<string, unknown>) {
  const trimmed = candidatePath.trim();
  if (path.isAbsolute(trimmed)) return trimmed;
  const cwd = asNonEmptyString(adapterConfig.cwd);
  if (!cwd) {
    throw new UnprocessableEntityException(
      'Relative instructions path requires adapterConfig.cwd to be set to an absolute path',
    );
  }
  if (!path.isAbsolute(cwd)) {
    throw new UnprocessableEntityException(
      'adapterConfig.cwd must be an absolute path to resolve relative instructions path',
    );
  }
  return path.resolve(cwd, trimmed);
}
