import { z } from 'zod';
/**
 * Hetzner datacenter locations
 */
declare const HETZNER_LOCATIONS: readonly ["nbg1", "fsn1", "hel1", "ash", "hil"];
/**
 * Supported PHP versions
 */
declare const SUPPORTED_PHP_VERSIONS: readonly ["8.1", "8.2", "8.3", "8.4", "8.5"];
export declare const ServerConfigSchema: z.ZodObject<{
    type: z.ZodDefault<z.ZodString>;
    location: z.ZodDefault<z.ZodEnum<["nbg1", "fsn1", "hel1", "ash", "hil"]>>;
    image: z.ZodDefault<z.ZodString>;
    name: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    type: string;
    location: "nbg1" | "fsn1" | "hel1" | "ash" | "hil";
    image: string;
    name?: string | undefined;
}, {
    type?: string | undefined;
    location?: "nbg1" | "fsn1" | "hel1" | "ash" | "hil" | undefined;
    image?: string | undefined;
    name?: string | undefined;
}>;
export declare const StackConfigSchema: z.ZodObject<{
    php: z.ZodDefault<z.ZodEffects<z.ZodString, string, string>>;
    database: z.ZodDefault<z.ZodEnum<["postgres", "mysql"]>>;
    database_version: z.ZodOptional<z.ZodString>;
    cache: z.ZodDefault<z.ZodEnum<["valkey", "redis", "none"]>>;
    cache_version: z.ZodOptional<z.ZodString>;
}, "strip", z.ZodTypeAny, {
    php: string;
    database: "postgres" | "mysql";
    cache: "valkey" | "redis" | "none";
    database_version?: string | undefined;
    cache_version?: string | undefined;
}, {
    php?: string | undefined;
    database?: "postgres" | "mysql" | undefined;
    database_version?: string | undefined;
    cache?: "valkey" | "redis" | "none" | undefined;
    cache_version?: string | undefined;
}>;
export declare const DeployConfigSchema: z.ZodObject<{
    branch: z.ZodDefault<z.ZodString>;
    migrations: z.ZodDefault<z.ZodBoolean>;
    queue_restart: z.ZodDefault<z.ZodBoolean>;
    scheduler: z.ZodDefault<z.ZodBoolean>;
    seed: z.ZodDefault<z.ZodBoolean>;
    optimize: z.ZodDefault<z.ZodBoolean>;
}, "strip", z.ZodTypeAny, {
    branch: string;
    migrations: boolean;
    queue_restart: boolean;
    scheduler: boolean;
    seed: boolean;
    optimize: boolean;
}, {
    branch?: string | undefined;
    migrations?: boolean | undefined;
    queue_restart?: boolean | undefined;
    scheduler?: boolean | undefined;
    seed?: boolean | undefined;
    optimize?: boolean | undefined;
}>;
export declare const DeployBoxConfigSchema: z.ZodObject<{
    provider: z.ZodDefault<z.ZodEnum<["hetzner"]>>;
    server: z.ZodDefault<z.ZodObject<{
        type: z.ZodDefault<z.ZodString>;
        location: z.ZodDefault<z.ZodEnum<["nbg1", "fsn1", "hel1", "ash", "hil"]>>;
        image: z.ZodDefault<z.ZodString>;
        name: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        type: string;
        location: "nbg1" | "fsn1" | "hel1" | "ash" | "hil";
        image: string;
        name?: string | undefined;
    }, {
        type?: string | undefined;
        location?: "nbg1" | "fsn1" | "hel1" | "ash" | "hil" | undefined;
        image?: string | undefined;
        name?: string | undefined;
    }>>;
    stack: z.ZodDefault<z.ZodObject<{
        php: z.ZodDefault<z.ZodEffects<z.ZodString, string, string>>;
        database: z.ZodDefault<z.ZodEnum<["postgres", "mysql"]>>;
        database_version: z.ZodOptional<z.ZodString>;
        cache: z.ZodDefault<z.ZodEnum<["valkey", "redis", "none"]>>;
        cache_version: z.ZodOptional<z.ZodString>;
    }, "strip", z.ZodTypeAny, {
        php: string;
        database: "postgres" | "mysql";
        cache: "valkey" | "redis" | "none";
        database_version?: string | undefined;
        cache_version?: string | undefined;
    }, {
        php?: string | undefined;
        database?: "postgres" | "mysql" | undefined;
        database_version?: string | undefined;
        cache?: "valkey" | "redis" | "none" | undefined;
        cache_version?: string | undefined;
    }>>;
    domain: z.ZodOptional<z.ZodString>;
    ssl: z.ZodDefault<z.ZodEnum<["letsencrypt", "none"]>>;
    deploy: z.ZodDefault<z.ZodObject<{
        branch: z.ZodDefault<z.ZodString>;
        migrations: z.ZodDefault<z.ZodBoolean>;
        queue_restart: z.ZodDefault<z.ZodBoolean>;
        scheduler: z.ZodDefault<z.ZodBoolean>;
        seed: z.ZodDefault<z.ZodBoolean>;
        optimize: z.ZodDefault<z.ZodBoolean>;
    }, "strip", z.ZodTypeAny, {
        branch: string;
        migrations: boolean;
        queue_restart: boolean;
        scheduler: boolean;
        seed: boolean;
        optimize: boolean;
    }, {
        branch?: string | undefined;
        migrations?: boolean | undefined;
        queue_restart?: boolean | undefined;
        scheduler?: boolean | undefined;
        seed?: boolean | undefined;
        optimize?: boolean | undefined;
    }>>;
}, "strip", z.ZodTypeAny, {
    provider: "hetzner";
    server: {
        type: string;
        location: "nbg1" | "fsn1" | "hel1" | "ash" | "hil";
        image: string;
        name?: string | undefined;
    };
    stack: {
        php: string;
        database: "postgres" | "mysql";
        cache: "valkey" | "redis" | "none";
        database_version?: string | undefined;
        cache_version?: string | undefined;
    };
    ssl: "none" | "letsencrypt";
    deploy: {
        branch: string;
        migrations: boolean;
        queue_restart: boolean;
        scheduler: boolean;
        seed: boolean;
        optimize: boolean;
    };
    domain?: string | undefined;
}, {
    provider?: "hetzner" | undefined;
    server?: {
        type?: string | undefined;
        location?: "nbg1" | "fsn1" | "hel1" | "ash" | "hil" | undefined;
        image?: string | undefined;
        name?: string | undefined;
    } | undefined;
    stack?: {
        php?: string | undefined;
        database?: "postgres" | "mysql" | undefined;
        database_version?: string | undefined;
        cache?: "valkey" | "redis" | "none" | undefined;
        cache_version?: string | undefined;
    } | undefined;
    domain?: string | undefined;
    ssl?: "none" | "letsencrypt" | undefined;
    deploy?: {
        branch?: string | undefined;
        migrations?: boolean | undefined;
        queue_restart?: boolean | undefined;
        scheduler?: boolean | undefined;
        seed?: boolean | undefined;
        optimize?: boolean | undefined;
    } | undefined;
}>;
export type DeployBoxConfig = z.infer<typeof DeployBoxConfigSchema>;
export type ServerConfig = z.infer<typeof ServerConfigSchema>;
export type StackConfig = z.infer<typeof StackConfigSchema>;
export type DeployConfig = z.infer<typeof DeployConfigSchema>;
export declare const CONFIG_DEFAULTS: {
    readonly provider: "hetzner";
    readonly server: {
        readonly type: "cax11";
        readonly location: "nbg1";
        readonly image: "docker-ce";
    };
    readonly stack: {
        readonly php: "8.5";
        readonly database: "postgres";
        readonly cache: "valkey";
    };
    readonly deploy: {
        readonly branch: "main";
        readonly migrations: true;
        readonly queue_restart: true;
        readonly scheduler: true;
        readonly seed: false;
        readonly optimize: true;
    };
    readonly ssl: "letsencrypt";
};
export { HETZNER_LOCATIONS, SUPPORTED_PHP_VERSIONS };
//# sourceMappingURL=schema.d.ts.map