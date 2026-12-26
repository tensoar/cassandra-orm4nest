import { Client } from 'cassandra-driver';
import { ColumnMetadataOptions } from './metadata-storage.helper';
import { CassandraSchemaOptions, ClusteringOrderDirection, EntityConstructor, SchemaSyncResult, TableDecoratorOptions } from './types.helper';
export interface ResolvedEntitySchema {
    tableOptions: TableDecoratorOptions;
    columns: ColumnMetadataOptions[];
    partitionKeys: ColumnMetadataOptions[];
    clusteringKeys: ColumnMetadataOptions[];
    clusteringOrders: Array<{
        dbName: string;
        direction: ClusteringOrderDirection;
    }>;
    indexes: Array<{
        indexName: string;
        dbName: string;
    }>;
}
export declare function resolveEntitySchema(Entity: EntityConstructor | Function): ResolvedEntitySchema;
export declare function generateCreateKeyspaceCql(keyspace: string, replication?: Record<string, string | number>): string;
export declare function generateCreateTableCql(Entity: EntityConstructor | Function): string;
export declare function generateCreateIndexCqls(Entity: EntityConstructor | Function): string[];
export declare class SchemaSynchronizer {
    private readonly client;
    private readonly options;
    private readonly logger;
    constructor(client: Client, options?: CassandraSchemaOptions);
    private runDdl;
    synchronizeEntities(entities: Array<EntityConstructor | Function>): Promise<SchemaSyncResult[]>;
    synchronizeEntity(Entity: EntityConstructor | Function): Promise<SchemaSyncResult>;
}
