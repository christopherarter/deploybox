/**
 * Docker template generator
 *
 * Generates Docker Compose, Dockerfile, and Caddyfile from DeployBox configuration.
 * Uses EJS templates for rendering with config values.
 */

import * as ejs from 'ejs'
import * as fs from 'fs'
import * as path from 'path'
import type { DeployBoxConfig } from '../config/schema'
import type {
  DockerGenerator,
  DockerGeneratorOptions,
  DockerTemplateData,
  GeneratedFiles,
} from './types'
import { getAllPhpExtensions } from './types'

/**
 * Default template directory (relative to this file)
 */
const DEFAULT_TEMPLATE_DIR = path.join(__dirname, 'templates')

/**
 * Template file names
 */
const TEMPLATE_FILES = {
  dockerfile: 'Dockerfile.ejs',
  dockerCompose: 'docker-compose.yml.ejs',
  caddyfile: 'Caddyfile.ejs',
} as const

/**
 * Read a template file from disk
 */
function readTemplate(templateDir: string, templateName: string): string {
  const templatePath = path.join(templateDir, templateName)

  if (!fs.existsSync(templatePath)) {
    throw new Error(
      `Template file not found: ${templatePath}. ` +
        `Ensure the template files are in the correct location.`
    )
  }

  return fs.readFileSync(templatePath, 'utf-8')
}

/**
 * Derive template data from DeployBox configuration
 *
 * This transforms the user config into the data structure expected by templates.
 */
function deriveTemplateData(config: DeployBoxConfig): DockerTemplateData {
  const database = config.stack.database
  const cache = config.stack.cache

  // Determine database connection settings
  const dbConnection = database === 'postgres' ? 'pgsql' : 'mysql'
  const dbPort = database === 'postgres' ? 5432 : 3306

  // Determine default versions if not specified
  const databaseVersion = config.stack.database_version || (database === 'postgres' ? '16' : '8')
  const cacheVersion = config.stack.cache_version || (cache === 'valkey' ? '8' : '7')

  // Determine cache state
  const cacheEnabled = cache !== 'none'

  // Determine SSL state
  const sslEnabled = config.ssl === 'letsencrypt' && !!config.domain

  // Build app URL
  const appUrl = config.domain
    ? `https://${config.domain}`
    : 'http://localhost'

  return {
    // PHP
    phpVersion: config.stack.php,
    phpExtensions: getAllPhpExtensions(),

    // Database
    database,
    databaseVersion,
    dbConnection,
    dbPort,

    // Cache
    cache,
    cacheVersion,
    cacheEnabled,

    // Domain/SSL
    domain: config.domain,
    ssl: config.ssl,
    sslEnabled,
    appUrl,

    // Deploy settings
    scheduler: config.deploy.scheduler,
    queueRestart: config.deploy.queue_restart,
    migrations: config.deploy.migrations,
    optimize: config.deploy.optimize,
  }
}

/**
 * Create a Docker generator instance
 *
 * Factory function that returns a DockerGenerator interface implementation.
 * Uses closures to encapsulate the config and template loading.
 *
 * @param config - DeployBox configuration from deploybox.yml
 * @param options - Optional configuration for template directory
 * @returns DockerGenerator interface
 *
 * @example
 * ```typescript
 * const config = DeployBoxConfigSchema.parse({ domain: 'example.com' })
 * const generator = createDockerGenerator(config)
 *
 * const dockerfile = generator.generateDockerfile()
 * const compose = generator.generateDockerCompose()
 * const caddyfile = generator.generateCaddyfile()
 * ```
 */
export function createDockerGenerator(
  config: DeployBoxConfig,
  options: DockerGeneratorOptions = {}
): DockerGenerator {
  // Resolve template directory
  const templateDir = options.templateDir || DEFAULT_TEMPLATE_DIR

  // Pre-compute template data (cached for all generations)
  const templateData = deriveTemplateData(config)

  // Load templates lazily on first use
  let templates: {
    dockerfile?: string
    dockerCompose?: string
    caddyfile?: string
  } = {}

  const loadTemplate = (key: keyof typeof TEMPLATE_FILES): string => {
    if (!templates[key]) {
      templates[key] = readTemplate(templateDir, TEMPLATE_FILES[key])
    }
    return templates[key]!
  }

  // Render a template with the derived data
  const renderTemplate = (template: string): string => {
    return ejs.render(template, templateData, {
      // EJS options
      rmWhitespace: false,
    })
  }

  return {
    generateDockerfile(): string {
      const template = loadTemplate('dockerfile')
      return renderTemplate(template)
    },

    generateDockerCompose(): string {
      const template = loadTemplate('dockerCompose')
      return renderTemplate(template)
    },

    generateCaddyfile(): string {
      const template = loadTemplate('caddyfile')
      return renderTemplate(template)
    },

    generateAll(): GeneratedFiles {
      return {
        dockerfile: this.generateDockerfile(),
        dockerCompose: this.generateDockerCompose(),
        caddyfile: this.generateCaddyfile(),
      }
    },

    getTemplateData(): DockerTemplateData {
      return templateData
    },
  }
}

/**
 * Generate Docker files from inline templates
 *
 * This is an alternative factory that doesn't require external template files.
 * Useful for testing or when templates need to be embedded in the bundle.
 *
 * @param config - DeployBox configuration
 * @param templates - Object containing template strings
 * @returns DockerGenerator interface
 */
export function createDockerGeneratorFromTemplates(
  config: DeployBoxConfig,
  templates: {
    dockerfile: string
    dockerCompose: string
    caddyfile: string
  }
): DockerGenerator {
  const templateData = deriveTemplateData(config)

  const renderTemplate = (template: string): string => {
    return ejs.render(template, templateData)
  }

  return {
    generateDockerfile(): string {
      return renderTemplate(templates.dockerfile)
    },

    generateDockerCompose(): string {
      return renderTemplate(templates.dockerCompose)
    },

    generateCaddyfile(): string {
      return renderTemplate(templates.caddyfile)
    },

    generateAll(): GeneratedFiles {
      return {
        dockerfile: this.generateDockerfile(),
        dockerCompose: this.generateDockerCompose(),
        caddyfile: this.generateCaddyfile(),
      }
    },

    getTemplateData(): DockerTemplateData {
      return templateData
    },
  }
}

// Re-export types for convenience
export type { DockerGenerator, DockerGeneratorOptions, DockerTemplateData, GeneratedFiles }
export { getAllPhpExtensions, LARAVEL_PHP_EXTENSIONS } from './types'

/**
 * @deprecated Use createDockerGenerator factory function instead.
 * This class is kept for backward compatibility only.
 */
export class DockerGeneratorClass {
  private generator: DockerGenerator

  constructor(config: DeployBoxConfig) {
    this.generator = createDockerGenerator(config)
  }

  generateDockerfile(): string {
    return this.generator.generateDockerfile()
  }

  generateDockerCompose(): string {
    return this.generator.generateDockerCompose()
  }

  generateCaddyfile(): string {
    return this.generator.generateCaddyfile()
  }
}
