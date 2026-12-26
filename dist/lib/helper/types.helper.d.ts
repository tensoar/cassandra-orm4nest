import { ArrayOrObject, DseClientOptions, mapping, QueryOptions } from 'cassandra-driver';
import { ModuleMetadata, Type } from '@nestjs/common';
export type ParamsHandler<E> = (params?: Partial<E>) => ArrayOrObject;
export type EntityConstructor<T = any> = new (...args: any[]) => T;
export type ClusteringOrderDirection = 'ASC' | 'DESC';
export type CassandraPrimitiveType = 'ascii' | 'bigint' | 'blob' | 'boolean' | 'counter' | 'date' | 'decimal' | 'double' | 'duration' | 'float' | 'inet' | 'int' | 'smallint' | 'text' | 'time' | 'timestamp' | 'timeuuid' | 'tinyint' | 'uuid' | 'varchar' | 'varint';
export type CassandraColumnType = CassandraPrimitiveType | (string & {});
export type ModelColumnOptions = {
    name: string;
    toModel?: (columnValue: any) => any;
    fromModel?: (modelValue: any) => any;
};
export type EntityConditionOptions<T> = {
    [key in keyof T]?: T[key] | mapping.q.QueryOperator;
};
export type TypedFindDocInfo<E> = {
    fields?: Array<keyof E>;
    orderBy?: {
        [key in keyof E]?: 'desc' | 'asc' | 'DESC' | 'ASC';
    };
    limit?: number;
};
export type TypedInsertDocInfo<E> = {
    fields?: Array<keyof E>;
    ttl?: number;
    ifNotExists?: boolean;
};
export interface ColumnDecoratorOptions {
    name?: string;
    type?: CassandraColumnType;
    isJsonStr?: boolean;
    primary?: boolean;
    partitionKey?: boolean | number;
    clusteringKey?: boolean | number;
    clusteringOrder?: ClusteringOrderDirection;
    static?: boolean;
    index?: boolean | string;
    toModel?: (columnValue: any) => any;
    fromModel?: (propertyValue: any) => any;
}
export interface TableDecoratorOptions {
    keyspace: string;
    table: string;
    partitionKeys?: string[];
    clusteringKeys?: string[];
    clusteringOrder?: Record<string, ClusteringOrderDirection>;
    tableOptions?: Record<string, string | number | boolean | Record<string, string | number | boolean>>;
    replication?: Record<string, string | number>;
    synchronize?: boolean;
}
export interface CassandraSchemaOptions {
    synchronize?: boolean;
    createKeyspaceIfNotExists?: boolean;
    defaultReplication?: Record<string, string | number>;
    allowDropColumns?: boolean;
    allowAlterColumnType?: boolean;
    strictPrimaryKeyCheck?: boolean;
    dryRun?: boolean;
}
export interface CassandraOrmOptions extends DseClientOptions {
    schema?: CassandraSchemaOptions;
    ignoreConnectError?: boolean;
}
export interface CassandraOrmOptionsFactory {
    createCassandraOrmOptions(): Promise<CassandraOrmOptions> | CassandraOrmOptions;
}
export interface CassandraOrmAsyncOptions extends Pick<ModuleMetadata, 'imports'> {
    useFactory?: (...args: any[]) => Promise<CassandraOrmOptions> | CassandraOrmOptions;
    inject?: any[];
    useClass?: Type<CassandraOrmOptionsFactory>;
    useExisting?: Type<CassandraOrmOptionsFactory>;
}
export interface SchemaSyncResult {
    keyspace: string;
    table: string;
    action: 'created' | 'altered' | 'unchanged' | 'skipped';
    executedCql: string[];
    warnings: string[];
}
export interface BatchExecutionOptions extends mapping.MappingExecutionOptions {
    chunkSize?: number;
}
export interface SafeQueryOptions extends QueryOptions {
    prepare?: boolean;
}
