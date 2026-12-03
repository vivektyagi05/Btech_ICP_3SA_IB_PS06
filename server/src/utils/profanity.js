const BANNED_WORDS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'dick',
  'cunt',
  'slut',
  'whore',
  'nigger',
  'faggot',
];

const PROFANITY_REGEX = new RegExp(`\\b(${BANNED_WORDS.join('|')})\\b`, 'gi');

/**
 * Escapes HTML entities to neutralize XSS in chat messages and replaces profanity.
 */
export function sanitizeChatText(input) {
  const trimmed = String(input || '').trim().slice(0, 500);
  const filtered = trimmed.replace(PROFANITY_REGEX, (match) => '*'.repeat(match.length));
  return filtered
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
