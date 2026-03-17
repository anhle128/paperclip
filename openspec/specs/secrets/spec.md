# Secrets Specification

## Purpose
Secure storage and management of sensitive values (API keys, tokens) used in agent configurations.

## Requirements

### Requirement: Secret References
Agent env vars SHALL use secret references instead of inline plain values. Secret refs point to `company_secrets` entries.

### Requirement: Local Encrypted Provider
Default provider is `local_encrypted`. Master key stored at `~/.paperclip/instances/default/secrets/master.key`. Override via `PAPERCLIP_SECRETS_MASTER_KEY` or `PAPERCLIP_SECRETS_MASTER_KEY_FILE`.

### Requirement: Strict Mode
When `PAPERCLIP_SECRETS_STRICT_MODE=true`, sensitive env keys (`*_API_KEY`, `*_TOKEN`, `*_SECRET`) MUST use secret references instead of inline plain values.

### Requirement: Redaction
Config read APIs SHALL redact sensitive plain values. Activity and approval payloads SHALL NOT persist raw sensitive values. Run logs SHALL redact secrets.

### Requirement: Versioned Secrets
`company_secret_versions` stores encrypted material per version, allowing secret rotation.

## API Endpoints
- `GET /api/companies/:companyId/secrets`
- Secrets provider configuration via CLI: `paperclipai configure --section secrets`
