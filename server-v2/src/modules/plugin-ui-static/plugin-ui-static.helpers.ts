import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Default plugin installation directory (~/.paperclip/plugins/). */
export const DEFAULT_LOCAL_PLUGIN_DIR = path.join(os.homedir(), '.paperclip', 'plugins');

/** Regex to detect content-hashed filenames (at least 8 hex chars before ext). */
const CONTENT_HASH_PATTERN = /[.-][a-fA-F0-9]{8,}\.\w+$/;

/** 1 year in seconds — standard for content-hashed immutable resources. */
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;
export const CACHE_CONTROL_IMMUTABLE = `public, max-age=${ONE_YEAR_SECONDS}, immutable`;
export const CACHE_CONTROL_REVALIDATE = 'public, max-age=0, must-revalidate';

/** MIME types for common plugin UI bundle file extensions. */
export const MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Check if a filename has a content hash pattern. */
export function isContentHashed(filename: string): boolean {
  return CONTENT_HASH_PATTERN.test(filename);
}

/** Compute an ETag from file stat (size + mtime). */
export function computeETag(size: number, mtimeMs: number): string {
  const ETAG_VERSION = 'v2';
  const hash = crypto
    .createHash('md5')
    .update(`${ETAG_VERSION}:${size}-${mtimeMs}`)
    .digest('hex')
    .slice(0, 16);
  return `"${hash}"`;
}

/**
 * Resolve a plugin's UI directory from its package location.
 * Copied verbatim from old server plugin-ui-static.ts.
 */
export function resolvePluginUiDir(
  localPluginDir: string,
  packageName: string,
  entrypointsUi: string,
  packagePath?: string | null,
): string | null {
  if (packagePath) {
    const resolvedPackagePath = path.resolve(packagePath);
    if (fs.existsSync(resolvedPackagePath)) {
      const uiDirFromPackagePath = path.resolve(resolvedPackagePath, entrypointsUi);
      if (
        uiDirFromPackagePath.startsWith(resolvedPackagePath)
        && fs.existsSync(uiDirFromPackagePath)
      ) {
        return uiDirFromPackagePath;
      }
    }
  }

  let packageRoot: string;
  if (packageName.startsWith('@')) {
    packageRoot = path.join(localPluginDir, 'node_modules', ...packageName.split('/'));
  } else {
    packageRoot = path.join(localPluginDir, 'node_modules', packageName);
  }

  if (!fs.existsSync(packageRoot)) {
    const directPath = path.join(localPluginDir, packageName);
    if (fs.existsSync(directPath)) {
      packageRoot = directPath;
    } else {
      return null;
    }
  }

  const uiDir = path.resolve(packageRoot, entrypointsUi);
  if (!fs.existsSync(uiDir)) return null;

  return uiDir;
}
