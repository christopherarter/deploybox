import type { DeployBoxConfig } from '../config/schema';
export declare class DockerGenerator {
    private config;
    constructor(config: DeployBoxConfig);
    generateDockerfile(): string;
    generateDockerCompose(): string;
    generateCaddyfile(): string;
}
//# sourceMappingURL=generator.d.ts.map