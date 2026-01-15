import { type DeployBoxConfig } from './schema';
/** Result type for config parsing operations */
export type ConfigResult<T> = {
    success: true;
    data: T;
} | {
    success: false;
    error: ConfigError;
};
/** Structured error with actionable suggestions */
export interface ConfigError {
    type: 'file_not_found' | 'yaml_syntax' | 'validation' | 'unknown';
    message: string;
    suggestions: string[];
    details?: string[];
}
/** Options for config parser */
export interface ConfigParserOptions {
    /** Base directory to resolve relative paths from (defaults to cwd) */
    baseDir?: string;
    /** Whether to log debug information */
    verbose?: boolean;
}
/** Config parser interface */
export interface ConfigParser {
    /** Parse and validate config from a file path */
    parse(configPath: string): Promise<ConfigResult<DeployBoxConfig>>;
    /** Parse and validate config from a raw object (useful for testing) */
    parseRaw(rawConfig: unknown): ConfigResult<DeployBoxConfig>;
    /** Parse config, throwing on error (convenience method) */
    parseOrThrow(configPath: string): Promise<DeployBoxConfig>;
}
/**
 * Create a config parser with the given options
 */
export declare function createConfigParser(options?: ConfigParserOptions): ConfigParser;
/**
 * Parse config from file path (convenience function using default options)
 * @deprecated Use createConfigParser() for more control
 */
export declare function parseConfig(configPath: string): Promise<DeployBoxConfig>;
/**
 * Validate that required secrets are available for a given command
 */
export declare function validateSecrets(_config: DeployBoxConfig, command: 'provision' | 'deploy'): {
    valid: true;
} | {
    valid: false;
    missing: string[];
};
/**
 * Assert that required secrets are available, throwing on missing
 */
export declare function assertSecrets(config: DeployBoxConfig, command: 'provision' | 'deploy'): void;
//# sourceMappingURL=parser.d.ts.map