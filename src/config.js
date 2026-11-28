const REQUIRED = [
  'DISCORD_TOKEN',
  'CHANNEL_ID',
  'POST_CHANNEL_ID',
  'WORDLE_BOT_ID',
  'DATABASE_URL',
  'GROQ_API_KEY',
  'GROUP_TIMEZONE',
];

/** Reads and validates the bot's environment. Throws on anything missing. */
export function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((key) => !env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(', ')}`);
  }

  try {
    new Intl.DateTimeFormat('en-US', { timeZone: env.GROUP_TIMEZONE });
  } catch {
    throw new Error(`GROUP_TIMEZONE is not a valid IANA timezone: ${env.GROUP_TIMEZONE}`);
  }

  return Object.freeze({
    discordToken: env.DISCORD_TOKEN,
    channelId: env.CHANNEL_ID,
    postChannelId: env.POST_CHANNEL_ID,
    wordleBotId: env.WORDLE_BOT_ID,
    databaseUrl: env.DATABASE_URL,
    databaseCaCert: env.DATABASE_CA_CERT || null,
    groqApiKey: env.GROQ_API_KEY,
    groqModel: env.GROQ_MODEL || 'openai/gpt-oss-20b',
    timeZone: env.GROUP_TIMEZONE,
    port: Number(env.PORT) || 10000,
  });
}
