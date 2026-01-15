/**
 * Docker template generator types
 *
 * Defines interfaces for the Docker template generation system.
 * Uses factory function pattern per project guidelines.
 */

/**
 * Result of generating Docker configuration files
 */
export interface GeneratedFiles {
  readonly dockerfile: string
  readonly dockerCompose: string
  readonly caddyfile: string
}

/**
 * Template data passed to EJS templates
 */
export interface DockerTemplateData {
  // PHP configuration
  readonly phpVersion: string
  readonly phpExtensions: readonly string[]

  // Database configuration
  readonly database: 'postgres' | 'mysql'
  readonly databaseVersion: string
  readonly dbConnection: 'pgsql' | 'mysql'
  readonly dbPort: number

  // Cache configuration
  readonly cache: 'valkey' | 'redis' | 'none'
  readonly cacheVersion: string
  readonly cacheEnabled: boolean

  // Domain and SSL
  readonly domain: string | undefined
  readonly ssl: 'letsencrypt' | 'none'
  readonly sslEnabled: boolean
  readonly appUrl: string

  // Deploy settings
  readonly scheduler: boolean
  readonly queueRestart: boolean
  readonly migrations: boolean
  readonly optimize: boolean
}

/**
 * Docker generator interface
 *
 * Factory function createDockerGenerator() returns this interface.
 */
export interface DockerGenerator {
  /**
   * Generate Dockerfile content
   */
  generateDockerfile(): string

  /**
   * Generate docker-compose.yml content
   */
  generateDockerCompose(): string

  /**
   * Generate Caddyfile content
   */
  generateCaddyfile(): string

  /**
   * Generate all Docker configuration files at once
   */
  generateAll(): GeneratedFiles

  /**
   * Get the template data derived from config
   * Useful for testing and debugging
   */
  getTemplateData(): DockerTemplateData
}

/**
 * Options for creating a Docker generator
 */
export interface DockerGeneratorOptions {
  /**
   * Base directory for template files
   * Defaults to src/docker/templates relative to package root
   */
  readonly templateDir?: string
}

/**
 * PHP extensions required for Laravel applications
 * Organized by category for clarity
 */
export const LARAVEL_PHP_EXTENSIONS = {
  // Core Laravel requirements
  core: [
    'ctype',
    'curl',
    'dom',
    'fileinfo',
    'filter',
    'hash',
    'mbstring',
    'openssl',
    'pcre',
    'pdo',
    'session',
    'tokenizer',
    'xml',
  ],

  // Database drivers (install all for flexibility)
  database: ['pdo_pgsql', 'pdo_mysql', 'pgsql', 'mysqli'],

  // Cache/Queue (Redis protocol for Valkey/Redis)
  cache: ['redis'],

  // Performance
  performance: ['opcache'],

  // Common Laravel packages
  packages: [
    'bcmath', // Precise calculations (cashier, etc)
    'gd', // Image manipulation
    'intl', // Internationalization
    'zip', // Archive handling
    'pcntl', // Process control (Horizon)
    'sockets', // Queue drivers
    'exif', // Image metadata
  ],
} as const

/**
 * Get all PHP extensions as a flat array
 */
export function getAllPhpExtensions(): string[] {
  return [
    ...LARAVEL_PHP_EXTENSIONS.core,
    ...LARAVEL_PHP_EXTENSIONS.database,
    ...LARAVEL_PHP_EXTENSIONS.cache,
    ...LARAVEL_PHP_EXTENSIONS.performance,
    ...LARAVEL_PHP_EXTENSIONS.packages,
  ]
}

/**
 * Database configuration details
 */
export interface DatabaseConfig {
  readonly image: string
  readonly connection: 'pgsql' | 'mysql'
  readonly port: number
  readonly volumePath: string
  readonly healthCheck: string[]
  readonly envVars: Record<string, string>
}

/**
 * Get database configuration for a given database type
 */
export function getDatabaseConfig(
  database: 'postgres' | 'mysql',
  version?: string
): DatabaseConfig {
  if (database === 'postgres') {
    return {
      image: `postgres:${version || '16'}-alpine`,
      connection: 'pgsql',
      port: 5432,
      volumePath: '/var/lib/postgresql/data',
      healthCheck: ['CMD-SHELL', 'pg_isready -U laravel -d laravel'],
      envVars: {
        POSTGRES_DB: 'laravel',
        POSTGRES_USER: 'laravel',
        POSTGRES_PASSWORD: '${DB_PASSWORD}',
      },
    }
  }

  return {
    image: `mysql:${version || '8'}`,
    connection: 'mysql',
    port: 3306,
    volumePath: '/var/lib/mysql',
    healthCheck: ['CMD', 'mysqladmin', 'ping', '-h', 'localhost'],
    envVars: {
      MYSQL_DATABASE: 'laravel',
      MYSQL_USER: 'laravel',
      MYSQL_PASSWORD: '${DB_PASSWORD}',
      MYSQL_ROOT_PASSWORD: '${DB_PASSWORD}',
    },
  }
}

/**
 * Cache configuration details
 */
export interface CacheConfig {
  readonly image: string
  readonly enabled: boolean
}

/**
 * Get cache configuration for a given cache type
 */
export function getCacheConfig(
  cache: 'valkey' | 'redis' | 'none',
  version?: string
): CacheConfig {
  if (cache === 'none') {
    return { image: '', enabled: false }
  }

  if (cache === 'valkey') {
    return {
      image: `valkey/valkey:${version || '8'}-alpine`,
      enabled: true,
    }
  }

  return {
    image: `redis:${version || '7'}-alpine`,
    enabled: true,
  }
}
