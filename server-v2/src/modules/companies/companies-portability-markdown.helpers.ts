/* ── YAML / markdown rendering helpers for company portability export ── */

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function renderYamlScalar(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  return JSON.stringify(value);
}

function isEmptyObject(value: unknown): boolean {
  return isPlainRecord(value) && Object.keys(value).length === 0;
}

function renderYamlBlock(value: unknown, indentLevel: number): string[] {
  const indent = '  '.repeat(indentLevel);
  if (Array.isArray(value)) {
    if (value.length === 0) return [`${indent}[]`];
    const lines: string[] = [];
    for (const entry of value) {
      const scalar =
        entry === null || typeof entry === 'string' || typeof entry === 'boolean' || typeof entry === 'number' ||
        (Array.isArray(entry) && entry.length === 0) || isEmptyObject(entry);
      if (scalar) { lines.push(`${indent}- ${renderYamlScalar(entry)}`); continue; }
      lines.push(`${indent}-`);
      lines.push(...renderYamlBlock(entry, indentLevel + 1));
    }
    return lines;
  }
  if (isPlainRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return [`${indent}{}`];
    const lines: string[] = [];
    for (const [key, entry] of entries) {
      const scalar =
        entry === null || typeof entry === 'string' || typeof entry === 'boolean' || typeof entry === 'number' ||
        (Array.isArray(entry) && entry.length === 0) || isEmptyObject(entry);
      if (scalar) { lines.push(`${indent}${key}: ${renderYamlScalar(entry)}`); continue; }
      lines.push(`${indent}${key}:`);
      lines.push(...renderYamlBlock(entry, indentLevel + 1));
    }
    return lines;
  }
  return [`${indent}${renderYamlScalar(value)}`];
}

function renderFrontmatter(frontmatter: Record<string, unknown>) {
  const lines: string[] = ['---'];
  for (const [key, value] of Object.entries(frontmatter)) {
    const scalar =
      value === null || typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' ||
      (Array.isArray(value) && value.length === 0) || isEmptyObject(value);
    if (scalar) { lines.push(`${key}: ${renderYamlScalar(value)}`); continue; }
    lines.push(`${key}:`);
    lines.push(...renderYamlBlock(value, 1));
  }
  lines.push('---');
  return `${lines.join('\n')}\n`;
}

export function buildMarkdown(frontmatter: Record<string, unknown>, body: string) {
  const cleanBody = body.replace(/\r\n/g, '\n').trim();
  if (!cleanBody) return `${renderFrontmatter(frontmatter)}\n`;
  return `${renderFrontmatter(frontmatter)}\n${cleanBody}\n`;
}

export function renderCompanyAgentsSection(agentSummaries: Array<{ slug: string; name: string }>) {
  const lines = ['# Agents', ''];
  if (agentSummaries.length === 0) { lines.push('- _none_'); return lines.join('\n'); }
  for (const agent of agentSummaries) { lines.push(`- ${agent.slug} - ${agent.name}`); }
  return lines.join('\n');
}
