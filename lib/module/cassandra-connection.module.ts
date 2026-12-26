import {
    DynamicModule,
    Global,
    Inject,
    Logger,
    Module,
    OnApplicationShutdown,
    Provider,
} from '@nestjs/common';
import { Client } from 'cassandra-driver';
import {
    CASSANDRA_CLIENT_PROVIDER_NAME,
    CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME,
    CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
    CASSANDRA_SCHEMA_SYNCHRONIZER_PROVIDER_NAME,
    DSE_CLIENT_OPTIONS_PROVIDER_NAME,
} from '../helper/constants.helper';
import { CassandraEntityRegistry } from '../helper/providers.helper';
import { SchemaSynchronizer } from '../helper/schema-sync.helper';
import {
    CassandraOrmAsyncOptions,
    CassandraOrmOptions,
    CassandraOrmOptionsFactory,
} from '../helper/types.helper';

@Global()
@Module({})
export default class CassandraConnectionModule implements OnApplicationShutdown {
    private static readonly logger = new Logger('CassandraClient');

    constructor(
        @Inject(CASSANDRA_CLIENT_PROVIDER_NAME) private readonly client: Client,
    ) {}

    async onApplicationShutdown(): Promise<void> {
        if (this.client && typeof this.client.shutdown === 'function') {
            try {
                await this.client.shutdown();
                CassandraConnectionModule.logger.log('Cassandra client disconnected cleanly.');
            } catch (err: any) {
                CassandraConnectionModule.logger.warn(
                    `Failed to shutdown Cassandra client cleanly: ${err?.message || err}`,
                );
            }
        }
    }

    private static createCoreProviders(): Provider[] {
        const CassandraClientProvider: Provider = {
            provide: CASSANDRA_CLIENT_PROVIDER_NAME,
            inject: [CASSANDRA_ORM_OPTIONS_PROVIDER_NAME],
            useFactory: async (options: CassandraOrmOptions) => {
                const { schema: _schema, ignoreConnectError, ...driverOptions } = options;
                const client = new Client(driverOptions);
                const contactPoints = (driverOptions.contactPoints || []).join(',');
                try {
                    await client.connect();
                    CassandraConnectionModule.logger.log(
                        `Cassandra connected to contact point(s): ${contactPoints}`,
                    );
                } catch (err: any) {
                    CassandraConnectionModule.logger.error(
                        `Connect to Cassandra failed (${contactPoints}): ${err?.message || err}`,
                        err?.stack,
                    );
                    if (!ignoreConnectError) {
                        throw err;
                    }
                }
                return client;
            },
        };

        const EntityRegistryProvider: Provider = {
            provide: CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME,
            useClass: CassandraEntityRegistry,
        };

        const SchemaSynchronizerProvider: Provider = {
            provide: CASSANDRA_SCHEMA_SYNCHRONIZER_PROVIDER_NAME,
            inject: [CASSANDRA_CLIENT_PROVIDER_NAME, CASSANDRA_ORM_OPTIONS_PROVIDER_NAME],
            useFactory: (client: Client, options: CassandraOrmOptions) =>
                new SchemaSynchronizer(client, options.schema || {}),
        };
        const LegacyOptionsProvider: Provider = {
            provide: DSE_CLIENT_OPTIONS_PROVIDER_NAME,
            inject: [CASSANDRA_ORM_OPTIONS_PROVIDER_NAME],
            useFactory: (options: CassandraOrmOptions) => options,
        };

        return [
            LegacyOptionsProvider,
            CassandraClientProvider,
            EntityRegistryProvider,
            SchemaSynchronizerProvider,
        ];
    }

    /**
     * 同步模块配置入口
     */
    static forRegister(options: CassandraOrmOptions): DynamicModule {
        const optionsProvider: Provider = {
            provide: CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
            useValue: options,
        };
        const coreProviders = this.createCoreProviders();
        return {
            module: CassandraConnectionModule,
            providers: [optionsProvider, ...coreProviders],
            exports: [optionsProvider, ...coreProviders],
        };
    }

    /**
     * 异步模块配置入口（如配合 ConfigService 使用）
     */
    static forRegisterAsync(asyncOptions: CassandraOrmAsyncOptions): DynamicModule {
        const asyncProviders = this.createAsyncOptionsProviders(asyncOptions);
        const coreProviders = this.createCoreProviders();
        return {
            module: CassandraConnectionModule,
            imports: asyncOptions.imports || [],
            providers: [...asyncProviders, ...coreProviders],
            exports: [CASSANDRA_ORM_OPTIONS_PROVIDER_NAME, ...coreProviders],
        };
    }

    private static createAsyncOptionsProviders(options: CassandraOrmAsyncOptions): Provider[] {
        if (options.useFactory) {
            return [
                {
                    provide: CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
                    useFactory: options.useFactory,
                    inject: options.inject || [],
                },
            ];
        }
        if (options.useExisting) {
            return [
                {
                    provide: CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
                    useFactory: (factory: CassandraOrmOptionsFactory) =>
                        factory.createCassandraOrmOptions(),
                    inject: [options.useExisting],
                },
            ];
        }
        if (options.useClass) {
            return [
                {
                    provide: options.useClass,
                    useClass: options.useClass,
                },
                {
                    provide: CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
                    useFactory: (factory: CassandraOrmOptionsFactory) =>
                        factory.createCassandraOrmOptions(),
                    inject: [options.useClass],
                },
            ];
        }
        throw new Error(
            'CassandraOrmModule.forRootAsync requires one of useFactory, useClass, or useExisting.',
        );
    }
}
