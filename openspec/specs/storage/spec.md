# Storage Specification

## Purpose
Pluggable file/object storage for uploaded images, attachments, and assets.

## Requirements

### Requirement: Storage Providers
The system SHALL support:
- `local_disk`: Default, persists at `~/.paperclip/instances/default/data/storage`
- `s3`: S3-compatible object storage

### Requirement: Asset Metadata
Assets store provider-backed object metadata (not inline bytes): provider, object_key, content_type, byte_size, sha256, original_filename.

### Requirement: Issue Attachments
Assets link to issues/comments via `issue_attachments` join table. Multipart upload supported.

### Requirement: Configuration
Storage provider configured via `paperclipai configure --section storage`.
