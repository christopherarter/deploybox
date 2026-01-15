import { z } from 'zod'

/**
 * Hetzner server type validation
 * Shared x86: cpx11, cpx21, cpx31, cpx41, cpx51
 * Cost-optimized x86: cx22, cx32, cx42, cx52 (newer naming)
 * Dedicated: ccx13, ccx23, ccx33, ccx43, ccx53, ccx63
 * ARM (recommended): cax11, cax21, cax31, cax41
 */
const hetznerServerTypePattern = /^(cx|cpx|ccx|cax)\d{2}$/

/**
 * Hetzner datacenter locations
 */
const HETZNER_LOCATIONS = ['nbg1', 'fsn1', 'hel1', 'ash', 'hil'] as const

/**
 * Supported PHP versions
 */
const SUPPORTED_PHP_VERSIONS = ['8.1', '8.2', '8.3', '8.4', '8.5'] as const

/**
 * Domain validation pattern
 * Matches: example.com, sub.example.com, my-app.example.co.uk
 */
const domainPattern = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/

export const ServerConfigSchema = z.object({
  type: z
    .string()
    .regex(hetznerServerTypePattern, {
      message:
        'Invalid Hetzner server type. Use format like cax11, cpx11, ccx13. ' +
        'See https://www.hetzner.com/cloud for available types.',
    })
    .default('cax11'), // ARM-based, cost-effective (~€3.29/month)

  location: z
    .enum(HETZNER_LOCATIONS, {
      errorMap: () => ({
        message: `Invalid datacenter location. Must be one of: ${HETZNER_LOCATIONS.join(', ')}. ` +
          'See https://docs.hetzner.com/cloud/general/locations/',
      }),
    })
    .default('nbg1'),

  image: z
    .string()
    .min(1, 'Server image cannot be empty')
    .default('docker-ce'), // Hetzner app image with Docker pre-installed

  name: z
    .string()
    .min(1, 'Server name cannot be empty')
    .max(63, 'Server name must be 63 characters or less')
    .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/, {
      message:
        'Server name must start and end with lowercase alphanumeric characters, ' +
        'and can contain hyphens in between.',
    })
    .optional(),
})

export const StackConfigSchema = z.object({
  php: z
    .string()
    .refine((v) => SUPPORTED_PHP_VERSIONS.includes(v as typeof SUPPORTED_PHP_VERSIONS[number]), {
      message: `Unsupported PHP version. Must be one of: ${SUPPORTED_PHP_VERSIONS.join(', ')}. ` +
        'DeployBox uses FrankenPHP which requires PHP 8.1+.',
    })
    .default('8.5'),

  database: z
    .enum(['postgres', 'mysql'], {
      errorMap: () => ({
        message:
          'Invalid database engine. Must be "postgres" or "mysql". ' +
          'SQLite is not supported for production deployments.',
      }),
    })
    .default('postgres'),

  database_version: z
    .string()
    .min(1, 'Database version cannot be empty if specified')
    .optional(),

  cache: z
    .enum(['valkey', 'redis', 'none'], {
      errorMap: () => ({
        message:
          'Invalid cache driver. Must be "valkey", "redis", or "none". ' +
          'Valkey is recommended as a fully open-source Redis alternative.',
      }),
    })
    .default('valkey'),

  cache_version: z
    .string()
    .min(1, 'Cache version cannot be empty if specified')
    .optional(),
})

export const DeployConfigSchema = z.object({
  branch: z
    .string()
    .min(1, 'Deploy branch cannot be empty')
    .default('main'),

  migrations: z
    .boolean({
      invalid_type_error: 'migrations must be true or false',
    })
    .default(true),

  queue_restart: z
    .boolean({
      invalid_type_error: 'queue_restart must be true or false',
    })
    .default(true),

  scheduler: z
    .boolean({
      invalid_type_error: 'scheduler must be true or false',
    })
    .default(true),

  seed: z
    .boolean({
      invalid_type_error: 'seed must be true or false',
    })
    .default(false),

  optimize: z
    .boolean({
      invalid_type_error: 'optimize must be true or false',
    })
    .default(true),
})

export const DeployBoxConfigSchema = z.object({
  provider: z
    .enum(['hetzner'], {
      errorMap: () => ({
        message:
          'Invalid provider. Currently only "hetzner" is supported. ' +
          'DigitalOcean and Vultr support coming soon.',
      }),
    })
    .default('hetzner'),

  server: ServerConfigSchema.default({}),

  stack: StackConfigSchema.default({}),

  domain: z
    .string()
    .regex(domainPattern, {
      message:
        'Invalid domain format. Use a valid domain like "example.com" or "app.example.com". ' +
        'Do not include protocol (http://) or trailing slash.',
    })
    .optional(),

  ssl: z
    .enum(['letsencrypt', 'none'], {
      errorMap: () => ({
        message:
          'Invalid SSL option. Must be "letsencrypt" or "none". ' +
          'Let\'s Encrypt provides free automatic SSL certificates.',
      }),
    })
    .default('letsencrypt'),

  deploy: DeployConfigSchema.default({}),
})

// Export inferred TypeScript types
export type DeployBoxConfig = z.infer<typeof DeployBoxConfigSchema>
export type ServerConfig = z.infer<typeof ServerConfigSchema>
export type StackConfig = z.infer<typeof StackConfigSchema>
export type DeployConfig = z.infer<typeof DeployConfigSchema>

// Export constants for use in other modules
export const CONFIG_DEFAULTS = {
  provider: 'hetzner',
  server: {
    type: 'cax11', // ARM-based, cost-effective
    location: 'nbg1',
    image: 'docker-ce', // Hetzner app image with Docker pre-installed
  },
  stack: {
    php: '8.5',
    database: 'postgres',
    cache: 'valkey',
  },
  deploy: {
    branch: 'main',
    migrations: true,
    queue_restart: true,
    scheduler: true,
    seed: false,
    optimize: true,
  },
  ssl: 'letsencrypt',
} as const

export { HETZNER_LOCATIONS, SUPPORTED_PHP_VERSIONS }
