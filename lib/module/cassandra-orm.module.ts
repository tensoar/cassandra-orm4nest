import { DynamicModule, Inject, Module, OnModuleInit } from '@nestjs/common';
import {
    CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME,
    CASSANDRA_SCHEMA_SYNCHRONIZER_PROVIDER_NAME,
} from '../helper/constants.helper';
import { CassandraEntityRegistry, getMapperProviders } from '../helper/providers.helper';
import { SchemaSynchronizer } from '../helper/schema-sync.helper';
import {
    CassandraOrmAsyncOptions,
    CassandraOrmOptions,
    EntityConstructor,
} from '../helper/types.helper';
import CassandraConnectionModule from './cassandra-connection.module';

@Module({})
export default class CassandraOrmModule implements OnModuleInit {
    constructor(
        @Inject(CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME)
        private readonly entityRegistry: CassandraEntityRegistry,
        @Inject(CASSANDRA_SCHEMA_SYNCHRONIZER_PROVIDER_NAME)
        private readonly schemaSynchronizer: SchemaSynchronizer,
    ) {}

    /**
     * NestJS 模块初始化时，根据配置自动同步所有通过 forFeature 注册的实体表结构
     */
    async onModuleInit(): Promise<void> {
        const entities = this.entityRegistry.getAll();
        if (entities.length > 0) {
            await this.schemaSynchronizer.synchronizeEntities(entities);
        }
    }

    /**
     * 同步配置 Cassandra 连接与 Schema 选项
     */
    static forRoot(options: CassandraOrmOptions): DynamicModule {
        return {
            module: CassandraOrmModule,
            imports: [CassandraConnectionModule.forRegister(options)],
        };
    }

    /**
     * 异步配置 Cassandra 连接与 Schema 选项
     */
    static forRootAsync(options: CassandraOrmAsyncOptions): DynamicModule {
        return {
            module: CassandraOrmModule,
            imports: [CassandraConnectionModule.forRegisterAsync(options)],
        };
    }

    /**
     * 注册实体并生成对应的 Mapper Provider，同时将实体登记到全局注册表以便自动同步表结构
     */
    static forFeature(Entities: Array<EntityConstructor | Function>): DynamicModule {
        const mapperProviders = getMapperProviders(Entities);
        const featureRegisterToken = `CASSANDRA_ORM_FEATURE_REGISTER_${(Entities || [])
            .map((e) => e.name)
            .join('_')}`;

        const registerProvider = {
            provide: featureRegisterToken,
            inject: [CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME],
            useFactory: (registry: CassandraEntityRegistry) => {
                registry.register(Entities || []);
                return true;
            },
        };

        return {
            module: CassandraOrmModule,
            providers: [registerProvider, ...mapperProviders],
            exports: mapperProviders,
        };
    }
}
