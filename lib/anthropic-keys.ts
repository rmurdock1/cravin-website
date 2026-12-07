// Which Claude API key each feature uses. Cravin's keys live in their own
// Claude Console workspace, one key per job, so the Console shows usage and
// cost per feature and a leaked key can be revoked without touching the others.
// ANTHROPIC_API_KEY is the shared fallback when a feature has no key of its own.
//
//   ANTHROPIC_API_KEY_CATERING  email intake (and later call transcripts)
//   ANTHROPIC_API_KEY_HR        scanning staff documents into a profile draft

export type ClaudeFeature = 'catering' | 'hr';

const ENV: Record<ClaudeFeature, string> = {
  catering: 'ANTHROPIC_API_KEY_CATERING',
  hr: 'ANTHROPIC_API_KEY_HR',
};

export const claudeKey = (feature: ClaudeFeature): string | undefined =>
  process.env[ENV[feature]] || process.env.ANTHROPIC_API_KEY || undefined;
