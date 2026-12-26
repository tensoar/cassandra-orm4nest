import { DynamicModule, OnModuleInit } from '@nestjs/common';
import { CassandraEntityRegistry } from '../helper/providers.helper';
import { SchemaSynchronizer } from '../helper/schema-sync.helper';
import { CassandraOrmAsyncOptions, CassandraOrmOptions, EntityConstructor } from '../helper/types.helper';
export default class CassandraOrmModule implements OnModuleInit {
    private readonly entityRegistry;
    private readonly schemaSynchronizer;
    constructor(entityRegistry: CassandraEntityRegistry, schemaSynchronizer: SchemaSynchronizer);
    onModuleInit(): Promise<void>;
    static forRoot(options: CassandraOrmOptions): DynamicModule;
    static forRootAsync(options: CassandraOrmAsyncOptions): DynamicModule;
    static forFeature(Entities: Array<EntityConstructor | Function>): DynamicModule;
}
