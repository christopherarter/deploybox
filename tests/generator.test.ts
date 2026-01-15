import { describe, it, expect, beforeAll } from 'vitest'
import * as path from 'path'
import {
  createDockerGenerator,
  createDockerGeneratorFromTemplates,
  getAllPhpExtensions,
  LARAVEL_PHP_EXTENSIONS,
} from '../src/docker/generator'
import { DeployBoxConfigSchema } from '../src/config/schema'

// Template directory for tests
const TEMPLATE_DIR = path.join(__dirname, '..', 'src', 'docker', 'templates')

describe('createDockerGenerator', () => {
  describe('factory function', () => {
    it('should create a generator with the factory function', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })

      expect(generator).toBeDefined()
      expect(typeof generator.generateDockerfile).toBe('function')
      expect(typeof generator.generateDockerCompose).toBe('function')
      expect(typeof generator.generateCaddyfile).toBe('function')
      expect(typeof generator.generateAll).toBe('function')
      expect(typeof generator.getTemplateData).toBe('function')
    })

    it('should derive correct template data from config', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { php: '8.4', database: 'mysql', cache: 'redis' },
        domain: 'example.com',
        ssl: 'letsencrypt',
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const data = generator.getTemplateData()

      expect(data.phpVersion).toBe('8.4')
      expect(data.database).toBe('mysql')
      expect(data.dbConnection).toBe('mysql')
      expect(data.dbPort).toBe(3306)
      expect(data.cache).toBe('redis')
      expect(data.cacheEnabled).toBe(true)
      expect(data.domain).toBe('example.com')
      expect(data.sslEnabled).toBe(true)
      expect(data.appUrl).toBe('https://example.com')
    })

    it('should handle postgres configuration', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { database: 'postgres' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const data = generator.getTemplateData()

      expect(data.database).toBe('postgres')
      expect(data.dbConnection).toBe('pgsql')
      expect(data.dbPort).toBe(5432)
      expect(data.databaseVersion).toBe('16')
    })

    it('should handle custom database version', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { database: 'mysql', database_version: '8.0' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const data = generator.getTemplateData()

      expect(data.databaseVersion).toBe('8.0')
    })

    it('should handle no cache configuration', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { cache: 'none' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const data = generator.getTemplateData()

      expect(data.cache).toBe('none')
      expect(data.cacheEnabled).toBe(false)
    })

    it('should disable SSL when no domain is set', () => {
      const config = DeployBoxConfigSchema.parse({
        ssl: 'letsencrypt',
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const data = generator.getTemplateData()

      expect(data.sslEnabled).toBe(false)
      expect(data.appUrl).toBe('http://localhost')
    })

    it('should disable SSL when ssl is none', () => {
      const config = DeployBoxConfigSchema.parse({
        domain: 'example.com',
        ssl: 'none',
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const data = generator.getTemplateData()

      expect(data.sslEnabled).toBe(false)
    })
  })

  describe('generateAll', () => {
    it('should generate all three files at once', () => {
      const config = DeployBoxConfigSchema.parse({
        domain: 'example.com',
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const files = generator.generateAll()

      expect(files.dockerfile).toBeDefined()
      expect(files.dockerCompose).toBeDefined()
      expect(files.caddyfile).toBeDefined()

      // Verify they contain expected content
      expect(files.dockerfile).toContain('FROM dunglas/frankenphp')
      expect(files.dockerCompose).toContain('services:')
      expect(files.caddyfile).toContain('reverse_proxy')
    })
  })
})

describe('Dockerfile generation', () => {
  it('should generate Dockerfile with PHP 8.5', () => {
    const config = DeployBoxConfigSchema.parse({
      stack: { php: '8.5' },
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('FROM dunglas/frankenphp:latest-php8.5')
    expect(dockerfile).toContain('install-php-extensions')
  })

  it('should generate Dockerfile with PHP 8.4', () => {
    const config = DeployBoxConfigSchema.parse({
      stack: { php: '8.4' },
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('FROM dunglas/frankenphp:latest-php8.4')
  })

  it('should include all required PHP extensions', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    // Core Laravel extensions
    expect(dockerfile).toContain('pdo')
    expect(dockerfile).toContain('mbstring')
    expect(dockerfile).toContain('xml')
    expect(dockerfile).toContain('curl')
    expect(dockerfile).toContain('dom')

    // Database extensions
    expect(dockerfile).toContain('pdo_pgsql')
    expect(dockerfile).toContain('pdo_mysql')
    expect(dockerfile).toContain('pgsql')
    expect(dockerfile).toContain('mysqli')

    // Cache extension
    expect(dockerfile).toContain('redis')

    // Performance extension
    expect(dockerfile).toContain('opcache')

    // Common package extensions
    expect(dockerfile).toContain('bcmath')
    expect(dockerfile).toContain('gd')
    expect(dockerfile).toContain('intl')
    expect(dockerfile).toContain('zip')
    expect(dockerfile).toContain('pcntl')
    expect(dockerfile).toContain('exif')
  })

  it('should configure OPcache with JIT', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('opcache.enable=1')
    expect(dockerfile).toContain('opcache.jit_buffer_size=256M')
    expect(dockerfile).toContain('opcache.jit=1255')
  })

  it('should include health check for Laravel /up endpoint', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('HEALTHCHECK')
    expect(dockerfile).toContain('curl -f http://localhost:8000/up')
  })

  it('should include Laravel optimization when enabled', () => {
    const config = DeployBoxConfigSchema.parse({
      deploy: { optimize: true },
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('php artisan config:cache')
    expect(dockerfile).toContain('php artisan route:cache')
    expect(dockerfile).toContain('php artisan view:cache')
  })

  it('should skip Laravel optimization when disabled', () => {
    const config = DeployBoxConfigSchema.parse({
      deploy: { optimize: false },
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).not.toContain('php artisan config:cache')
    expect(dockerfile).not.toContain('php artisan route:cache')
    expect(dockerfile).not.toContain('php artisan view:cache')
  })

  it('should install Composer from official image', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('COPY --from=composer:latest')
  })

  it('should run composer install with production flags', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    expect(dockerfile).toContain('composer install')
    expect(dockerfile).toContain('--no-dev')
    expect(dockerfile).toContain('--optimize-autoloader')
  })
})

describe('docker-compose.yml generation', () => {
  describe('PostgreSQL configuration', () => {
    it('should generate docker-compose with PostgreSQL', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { database: 'postgres' },
        domain: 'example.com',
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('postgres:16-alpine')
      expect(compose).toContain('DB_CONNECTION=pgsql')
      expect(compose).toContain('DB_PORT=5432')
      expect(compose).toContain('POSTGRES_DB=laravel')
      expect(compose).toContain('POSTGRES_USER=laravel')
      expect(compose).toContain('pg_isready')
    })

    it('should use custom PostgreSQL version', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { database: 'postgres', database_version: '15' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('postgres:15-alpine')
    })
  })

  describe('MySQL configuration', () => {
    it('should generate docker-compose with MySQL', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { database: 'mysql' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('mysql:8')
      expect(compose).toContain('DB_CONNECTION=mysql')
      expect(compose).toContain('DB_PORT=3306')
      expect(compose).toContain('MYSQL_DATABASE=laravel')
      expect(compose).toContain('MYSQL_USER=laravel')
      expect(compose).toContain('mysqladmin')
    })

    it('should use custom MySQL version', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { database: 'mysql', database_version: '8.0' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('mysql:8.0')
    })
  })

  describe('Valkey cache configuration', () => {
    it('should generate docker-compose with Valkey cache', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { cache: 'valkey' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('valkey/valkey:8-alpine')
      expect(compose).toContain('CACHE_STORE=redis')
      expect(compose).toContain('QUEUE_CONNECTION=redis')
      expect(compose).toContain('SESSION_DRIVER=redis')
      expect(compose).toContain('REDIS_HOST=cache')
    })

    it('should use custom Valkey version', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { cache: 'valkey', cache_version: '7' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('valkey/valkey:7-alpine')
    })
  })

  describe('Redis cache configuration', () => {
    it('should generate docker-compose with Redis cache', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { cache: 'redis' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('redis:7-alpine')
      expect(compose).toContain('CACHE_STORE=redis')
      expect(compose).toContain('redis-cli')
    })
  })

  describe('No cache configuration', () => {
    it('should generate docker-compose without cache when none', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { cache: 'none' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).not.toContain('valkey')
      expect(compose).not.toContain('redis:')
      expect(compose).not.toContain('REDIS_HOST')
      expect(compose).toContain('CACHE_STORE=file')
      expect(compose).toContain('QUEUE_CONNECTION=database')
      expect(compose).toContain('SESSION_DRIVER=file')
    })

    it('should not include cache-data volume when cache is none', () => {
      const config = DeployBoxConfigSchema.parse({
        stack: { cache: 'none' },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).not.toContain('cache-data')
    })
  })

  describe('Scheduler configuration', () => {
    it('should generate docker-compose with scheduler when enabled', () => {
      const config = DeployBoxConfigSchema.parse({
        deploy: { scheduler: true },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('scheduler:')
      expect(compose).toContain('deploybox-scheduler')
      expect(compose).toContain('schedule:run')
    })

    it('should not include scheduler when disabled', () => {
      const config = DeployBoxConfigSchema.parse({
        deploy: { scheduler: false },
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).not.toContain('scheduler:')
      expect(compose).not.toContain('deploybox-scheduler')
    })
  })

  describe('Queue worker configuration', () => {
    it('should always include queue worker service', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('queue:')
      expect(compose).toContain('deploybox-queue')
      expect(compose).toContain('queue:work')
      expect(compose).toContain('--sleep=3')
      expect(compose).toContain('--tries=3')
    })
  })

  describe('Caddy reverse proxy configuration', () => {
    it('should include Caddy service', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('caddy:')
      expect(compose).toContain('caddy:2-alpine')
      expect(compose).toContain('"80:80"')
      expect(compose).toContain('"443:443"')
      expect(compose).toContain('"443:443/udp"')
    })
  })

  describe('Domain configuration', () => {
    it('should include domain in app URL', () => {
      const config = DeployBoxConfigSchema.parse({
        domain: 'example.com',
      })
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('APP_URL=https://example.com')
    })

    it('should use localhost when no domain', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('APP_URL=http://localhost')
    })
  })

  describe('Service dependencies', () => {
    it('should have app depend on database health', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('depends_on:')
      expect(compose).toContain('database:')
      expect(compose).toContain('condition: service_healthy')
    })

    it('should have queue depend on app', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      // Queue depends on app
      expect(compose).toMatch(/queue:[\s\S]*?depends_on:[\s\S]*?- app/m)
    })
  })

  describe('Volume configuration', () => {
    it('should include required volumes', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('app-storage:')
      expect(compose).toContain('db-data:')
      expect(compose).toContain('caddy-data:')
      expect(compose).toContain('caddy-config:')
    })
  })

  describe('Network configuration', () => {
    it('should define deploybox network', () => {
      const config = DeployBoxConfigSchema.parse({})
      const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
      const compose = generator.generateDockerCompose()

      expect(compose).toContain('networks:')
      expect(compose).toContain('deploybox:')
      expect(compose).toContain('driver: bridge')
    })
  })
})

describe('Caddyfile generation', () => {
  it('should generate Caddyfile with domain', () => {
    const config = DeployBoxConfigSchema.parse({
      domain: 'example.com',
      ssl: 'letsencrypt',
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain('example.com')
    expect(caddyfile).toContain('reverse_proxy app:8000')
    expect(caddyfile).toContain('email admin@example.com')
    expect(caddyfile).not.toContain('auto_https off')
  })

  it('should generate Caddyfile without SSL when disabled', () => {
    const config = DeployBoxConfigSchema.parse({
      domain: 'example.com',
      ssl: 'none',
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain('auto_https off')
  })

  it('should generate Caddyfile for localhost when no domain', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain(':80')
    expect(caddyfile).toContain('auto_https off')
  })

  it('should include security headers', () => {
    const config = DeployBoxConfigSchema.parse({
      domain: 'example.com',
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain('X-Content-Type-Options nosniff')
    expect(caddyfile).toContain('X-Frame-Options DENY')
    expect(caddyfile).toContain('X-XSS-Protection')
    expect(caddyfile).toContain('Referrer-Policy')
    expect(caddyfile).toContain('-Server')
  })

  it('should include compression', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain('encode gzip zstd')
  })

  it('should include health check configuration', () => {
    const config = DeployBoxConfigSchema.parse({
      domain: 'example.com',
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain('health_uri /up')
  })

  it('should include www redirect for domains with SSL', () => {
    const config = DeployBoxConfigSchema.parse({
      domain: 'example.com',
      ssl: 'letsencrypt',
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const caddyfile = generator.generateCaddyfile()

    expect(caddyfile).toContain('www.example.com')
    expect(caddyfile).toContain('redir https://example.com')
  })
})

describe('PHP Extensions', () => {
  it('should export LARAVEL_PHP_EXTENSIONS constant', () => {
    expect(LARAVEL_PHP_EXTENSIONS).toBeDefined()
    expect(LARAVEL_PHP_EXTENSIONS.core).toContain('pdo')
    expect(LARAVEL_PHP_EXTENSIONS.database).toContain('pdo_pgsql')
    expect(LARAVEL_PHP_EXTENSIONS.cache).toContain('redis')
    expect(LARAVEL_PHP_EXTENSIONS.performance).toContain('opcache')
    expect(LARAVEL_PHP_EXTENSIONS.packages).toContain('bcmath')
  })

  it('should get all PHP extensions as flat array', () => {
    const extensions = getAllPhpExtensions()

    expect(Array.isArray(extensions)).toBe(true)
    expect(extensions.length).toBeGreaterThan(20)

    // Verify some extensions are present
    expect(extensions).toContain('pdo')
    expect(extensions).toContain('pdo_pgsql')
    expect(extensions).toContain('pdo_mysql')
    expect(extensions).toContain('redis')
    expect(extensions).toContain('opcache')
    expect(extensions).toContain('bcmath')
    expect(extensions).toContain('gd')
    expect(extensions).toContain('intl')
  })
})

describe('createDockerGeneratorFromTemplates', () => {
  it('should generate files from inline templates', () => {
    const config = DeployBoxConfigSchema.parse({
      stack: { php: '8.5' },
      domain: 'example.com',
    })

    const templates = {
      dockerfile: 'FROM php:<%= phpVersion %>',
      dockerCompose: 'domain: <%= domain %>',
      caddyfile: '<%= domain %> { proxy }',
    }

    const generator = createDockerGeneratorFromTemplates(config, templates)

    expect(generator.generateDockerfile()).toBe('FROM php:8.5')
    expect(generator.generateDockerCompose()).toBe('domain: example.com')
    expect(generator.generateCaddyfile()).toBe('example.com { proxy }')
  })

  it('should provide template data access', () => {
    const config = DeployBoxConfigSchema.parse({
      stack: { database: 'mysql', cache: 'valkey' },
    })

    const templates = {
      dockerfile: '',
      dockerCompose: '',
      caddyfile: '',
    }

    const generator = createDockerGeneratorFromTemplates(config, templates)
    const data = generator.getTemplateData()

    expect(data.database).toBe('mysql')
    expect(data.cache).toBe('valkey')
    expect(data.dbConnection).toBe('mysql')
  })
})

describe('Integration tests', () => {
  it('should generate valid YAML for docker-compose', () => {
    const config = DeployBoxConfigSchema.parse({
      stack: { database: 'postgres', cache: 'valkey' },
      domain: 'example.com',
      deploy: { scheduler: true },
    })
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const compose = generator.generateDockerCompose()

    // Basic YAML structure validation
    expect(compose).toMatch(/^services:/m)
    expect(compose).toMatch(/^\s+app:/m)
    expect(compose).toMatch(/^\s+queue:/m)
    expect(compose).toMatch(/^\s+scheduler:/m)
    expect(compose).toMatch(/^\s+database:/m)
    expect(compose).toMatch(/^\s+cache:/m)
    expect(compose).toMatch(/^\s+caddy:/m)
    expect(compose).toMatch(/^volumes:/m)
    expect(compose).toMatch(/^networks:/m)
  })

  it('should generate valid Dockerfile syntax', () => {
    const config = DeployBoxConfigSchema.parse({})
    const generator = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const dockerfile = generator.generateDockerfile()

    // Basic Dockerfile structure validation
    expect(dockerfile).toMatch(/^FROM /m)
    expect(dockerfile).toMatch(/^WORKDIR /m)
    expect(dockerfile).toMatch(/^RUN /m)
    expect(dockerfile).toMatch(/^COPY /m)
    expect(dockerfile).toMatch(/^EXPOSE /m)
    expect(dockerfile).toMatch(/^HEALTHCHECK /m)
    expect(dockerfile).toMatch(/^CMD /m)
  })

  it('should generate consistent output for same config', () => {
    const config = DeployBoxConfigSchema.parse({
      domain: 'test.com',
      stack: { php: '8.4', database: 'mysql' },
    })

    const generator1 = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })
    const generator2 = createDockerGenerator(config, { templateDir: TEMPLATE_DIR })

    // Remove timestamps for comparison
    const removeTimestamps = (s: string) => s.replace(/# Generated at: .*/g, '')

    expect(removeTimestamps(generator1.generateDockerfile())).toBe(
      removeTimestamps(generator2.generateDockerfile())
    )
    expect(removeTimestamps(generator1.generateDockerCompose())).toBe(
      removeTimestamps(generator2.generateDockerCompose())
    )
    expect(removeTimestamps(generator1.generateCaddyfile())).toBe(
      removeTimestamps(generator2.generateCaddyfile())
    )
  })
})
