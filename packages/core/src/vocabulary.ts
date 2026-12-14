/**
 * Terms developers say out loud, sent to the speech model as custom vocabulary on every transcription
 * (Gemini 3.5 Transcribe takes up to 1,000). Biases recognition without forcing words, so it matters most
 * for English names inside other languages: on 8 Dec 2026 a Hungarian note turned "MacBook" into "Kubak"
 * and "MacBook Pro-n" into "madbookroom". Keep it short and generic; users add their own with Pro vocab.
 * Order matters: the OpenRouter fallback sends only the first 100 (ElevenLabs bills more above that), so brands that
 * get misheard come first and programming languages, which rarely do, come last.
 */
export const BUILTIN_VOCABULARY: readonly string[] = [
  // Devices and platforms
  'MacBook', 'MacBook Pro', 'MacBook Air', 'iMac', 'Mac mini', 'iPhone', 'iPad', 'Apple Watch', 'AirPods',
  'macOS', 'iOS', 'iPadOS', 'Android', 'Windows', 'Linux', 'Ubuntu', 'Chromebook', 'Pixel', 'Galaxy',
  'Xcode', 'Finder', 'Safari', 'Chrome', 'Firefox', 'Edge', 'Terminal', 'iTerm',
  // Cloud, data and payments
  'Vercel', 'Netlify', 'Cloudflare', 'AWS', 'Lambda', 'S3', 'Google Cloud', 'Firebase', 'Azure', 'Supabase',
  'Neon', 'PostgreSQL', 'Postgres', 'MySQL', 'SQLite', 'MongoDB', 'Redis', 'Elasticsearch', 'Stripe', 'Paddle',
  'PayPal', 'Resend', 'Twilio', 'Auth0', 'Clerk', 'OAuth', 'JWT', 'SSO', 'webhook', 'cron',
  // AI
  'OpenAI', 'ChatGPT', 'Claude', 'Claude Code', 'Anthropic', 'Gemini', 'OpenRouter', 'Groq', 'Copilot',
  'MCP', 'LLM', 'prompt', 'embedding',
  // Code hosting, CI and tools
  'GitHub', 'GitLab', 'Bitbucket', 'git', 'pull request', 'merge request', 'GitHub Actions', 'CI/CD',
  'VS Code', 'Cursor', 'JetBrains', 'IntelliJ', 'WebStorm', 'Vim', 'Neovim', 'npm', 'pnpm', 'Yarn', 'Bun',
  'Deno', 'Node.js', 'Homebrew', 'Docker', 'Kubernetes', 'Terraform', 'Jira', 'Linear', 'Notion', 'Slack',
  'Figma', 'Sentry', 'Datadog', 'Postman', 'Storybook', 'Playwright', 'Cypress', 'Jest', 'Vitest', 'ESLint',
  'Prettier',
  // Web words that get misheard
  'API', 'REST', 'JSON', 'YAML', 'CSV', 'PDF', 'URL', 'HTML', 'CSS', 'SDK', 'CLI', 'UI', 'UX', 'SEO', 'DNS',
  'HTTPS', 'localhost', 'frontend', 'backend', 'endpoint', 'middleware', 'session cookie', 'auth callback',
  'dark mode', 'dashboard', 'onboarding', 'checkout', 'Telegram',
  // Languages and frameworks
  'JavaScript', 'TypeScript', 'Python', 'Go', 'Rust', 'Swift', 'Kotlin', 'Java', 'C#', 'PHP', 'Ruby',
  'React', 'React Native', 'Next.js', 'App Router', 'Vue', 'Nuxt', 'Svelte', 'SvelteKit', 'Angular', 'Astro',
  'Remix', 'Expo', 'Flutter', 'Tailwind', 'shadcn', 'Vite', 'Express', 'NestJS', 'Django', 'FastAPI', 'Flask',
  'Rails', 'Laravel', 'Spring Boot', 'GraphQL', 'tRPC', 'Prisma', 'Drizzle', 'Zod',
];
