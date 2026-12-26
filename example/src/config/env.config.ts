import * as minimist from 'minimist';

export interface ExampleConfig {
    port: number;
    cassandra: {
        contactPoints: string[];
        username?: string;
        password?: string;
        localDataCenter: string;
        synchronize: boolean;
        dryRun: boolean;
    };
}

export function loadExampleConfig(): ExampleConfig {
    const argv = minimist(process.argv.slice(2));
    const rawHost = (argv.host as string) || process.env.CASSANDRA_HOST || '127.0.0.1';
    const username = (argv.username as string) || process.env.CASSANDRA_USERNAME;
    const password = (argv.password as string) || process.env.CASSANDRA_PASSWORD;
    const localDataCenter =
        (argv.datacenter as string) || process.env.CASSANDRA_DATACENTER || 'datacenter1';
    const port = Number(argv.port || process.env.PORT || 30000);
    const dryRun = Boolean(argv['dry-run'] || process.env.CASSANDRA_SYNC_DRY_RUN === 'true');

    return {
        port,
        cassandra: {
            contactPoints: rawHost
                .split(',')
                .map((h) => h.trim())
                .filter(Boolean),
            username,
            password,
            localDataCenter,
            synchronize: true,
            dryRun,
        },
    };
}
