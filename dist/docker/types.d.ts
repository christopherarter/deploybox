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
    readonly dockerfile: string;
    readonly dockerCompose: string;
    readonly caddyfile: string;
}
/**
 * Template data passed to EJS templates
 */
export interface DockerTemplateData {
    readonly phpVersion: string;
    readonly phpExtensions: readonly string[];
    readonly database: 'postgres' | 'mysql';
    readonly databaseVersion: string;
    readonly dbConnection: 'pgsql' | 'mysql';
    readonly dbPort: number;
    readonly cache: 'valkey' | 'redis' | 'none';
    readonly cacheVersion: string;
    readonly cacheEnabled: boolean;
    readonly domain: string | undefined;
    readonly ssl: 'letsencrypt' | 'none';
    readonly sslEnabled: boolean;
    readonly appUrl: string;
    readonly scheduler: boolean;
    readonly queueRestart: boolean;
    readonly migrations: boolean;
    readonly optimize: boolean;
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
    generateDockerfile(): string;
    /**
     * Generate docker-compose.yml content
     */
    generateDockerCompose(): string;
    /**
     * Generate Caddyfile content
     */
    generateCaddyfile(): string;
    /**
     * Generate all Docker configuration files at once
     */
    generateAll(): GeneratedFiles;
    /**
     * Get the template data derived from config
     * Useful for testing and debugging
     */
    getTemplateData(): DockerTemplateData;
}
/**
 * Options for creating a Docker generator
 */
export interface DockerGeneratorOptions {
    /**
     * Base directory for template files
     * Defaults to src/docker/templates relative to package root
     */
    readonly templateDir?: string;
}
/**
 * PHP extensions required for Laravel applications
 * Organized by category for clarity
 */
export declare const LARAVEL_PHP_EXTENSIONS: {
    readonly core: readonly ["ctype", "curl", "dom", "fileinfo", "filter", "hash", "mbstring", "openssl", "pcre", "pdo", "session", "tokenizer", "xml"];
    readonly database: readonly ["pdo_pgsql", "pdo_mysql", "pgsql", "mysqli"];
    readonly cache: readonly ["redis"];
    readonly performance: readonly ["opcache"];
    readonly packages: readonly ["bcmath", "gd", "intl", "zip", "pcntl", "sockets", "exif"];
};
/**
 * Get all PHP extensions as a flat array
 */
export declare function getAllPhpExtensions(): string[];
/**
 * Database configuration details
 */
export interface DatabaseConfig {
    readonly image: string;
    readonly connection: 'pgsql' | 'mysql';
    readonly port: number;
    readonly volumePath: string;
    readonly healthCheck: string[];
    readonly envVars: Record<string, string>;
}
/**
 * Get database configuration for a given database type
 */
export declare function getDatabaseConfig(database: 'postgres' | 'mysql', version?: string): DatabaseConfig;
/**
 * Cache configuration details
 */
export interface CacheConfig {
    readonly image: string;
    readonly enabled: boolean;
}
/**
 * Get cache configuration for a given cache type
 */
export declare function getCacheConfig(cache: 'valkey' | 'redis' | 'none', version?: string): CacheConfig;
//# sourceMappingURL=types.d.ts.map