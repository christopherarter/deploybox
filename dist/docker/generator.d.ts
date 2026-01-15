/**
 * Docker template generator
 *
 * Generates Docker Compose, Dockerfile, and Caddyfile from DeployBox configuration.
 * Uses EJS templates for rendering with config values.
 */
import type { DeployBoxConfig } from '../config/schema';
import type { DockerGenerator, DockerGeneratorOptions, DockerTemplateData, GeneratedFiles } from './types';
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
export declare function createDockerGenerator(config: DeployBoxConfig, options?: DockerGeneratorOptions): DockerGenerator;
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
export declare function createDockerGeneratorFromTemplates(config: DeployBoxConfig, templates: {
    dockerfile: string;
    dockerCompose: string;
    caddyfile: string;
}): DockerGenerator;
export type { DockerGenerator, DockerGeneratorOptions, DockerTemplateData, GeneratedFiles };
export { getAllPhpExtensions, LARAVEL_PHP_EXTENSIONS } from './types';
/**
 * @deprecated Use createDockerGenerator factory function instead.
 * This class is kept for backward compatibility only.
 */
export declare class DockerGeneratorClass {
    private generator;
    constructor(config: DeployBoxConfig);
    generateDockerfile(): string;
    generateDockerCompose(): string;
    generateCaddyfile(): string;
}
//# sourceMappingURL=generator.d.ts.map