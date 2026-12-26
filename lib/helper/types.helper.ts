import { ArrayOrObject, DseClientOptions, mapping, QueryOptions } from 'cassandra-driver';
import { ModuleMetadata, Type } from '@nestjs/common';

export type ParamsHandler<E> = (params?: Partial<E>) => ArrayOrObject;

export type EntityConstructor<T = any> = new (...args: any[]) => T;

export type ClusteringOrderDirection = 'ASC' | 'DESC';

export type CassandraPrimitiveType =
    | 'ascii'
    | 'bigint'
    | 'blob'
    | 'boolean'
    | 'counter'
    | 'date'
    | 'decimal'
    | 'double'
    | 'duration'
    | 'float'
    | 'inet'
    | 'int'
    | 'smallint'
    | 'text'
    | 'time'
    | 'timestamp'
    | 'timeuuid'
    | 'tinyint'
    | 'uuid'
    | 'varchar'
    | 'varint';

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
    orderBy?: { [key in keyof E]?: 'desc' | 'asc' | 'DESC' | 'ASC' };
    limit?: number;
};

export type TypedInsertDocInfo<E> = {
    fields?: Array<keyof E>;
    ttl?: number;
    ifNotExists?: boolean;
};

export interface ColumnDecoratorOptions {
    /** 数据库中的字段名称（默认使用实体属性名） */
    name?: string;
    /** 显式指定 Cassandra CQL 字段类型（不填时尝试通过 design:type 自动推断） */
    type?: CassandraColumnType;
    /** 是否为 JSON 字符串（数据库存 text，实体中可为对象，读写自动转换） */
    isJsonStr?: boolean;
    /** 是否为主键（未单独指定 partitionKey/clusteringKey 时，首个 primary 视为分区键，其余为聚簇键） */
    primary?: boolean;
    /** 是否为分区键；传入数字可显式指定复合分区键顺序（从小到大） */
    partitionKey?: boolean | number;
    /** 是否为聚簇键；传入数字可显式指定聚簇键顺序（从小到大） */
    clusteringKey?: boolean | number;
    /** 聚簇键排序方向 */
    clusteringOrder?: ClusteringOrderDirection;
    /** 是否为 STATIC 列 */
    static?: boolean;
    /** 是否自动创建二级索引；传 true 使用默认索引名，传字符串指定索引名 */
    index?: boolean | string;
    /** 数据库值 -> 实体属性值的自定义转换函数 */
    toModel?: (columnValue: any) => any;
    /** 实体属性值 -> 数据库值的自定义转换函数 */
    fromModel?: (propertyValue: any) => any;
}

export interface TableDecoratorOptions {
    /** 所属 keyspace */
    keyspace: string;
    /** 所属表名 */
    table: string;
    /** 可选：显式指定分区键（支持数据库列名或实体属性名） */
    partitionKeys?: string[];
    /** 可选：显式指定聚簇键（支持数据库列名或实体属性名） */
    clusteringKeys?: string[];
    /** 可选：聚簇排序，例如 { create_time: 'DESC' } */
    clusteringOrder?: Record<string, ClusteringOrderDirection>;
    /** 可选：表选项，例如 { comment: 'device table', default_time_to_live: 86400 } */
    tableOptions?: Record<string, string | number | boolean | Record<string, string | number | boolean>>;
    /** 可选：建表时若 keyspace 不存在，使用的复制策略 */
    replication?: Record<string, string | number>;
    /** 可选：是否对该实体启用自动表结构同步（默认继承全局配置） */
    synchronize?: boolean;
}

export interface CassandraSchemaOptions {
    /** 启动时是否自动同步表结构（创建 keyspace / 创建表 / 新增列 / 创建索引），默认 false */
    synchronize?: boolean;
    /** synchronize 为 true 时，若 keyspace 不存在是否自动创建，默认 true */
    createKeyspaceIfNotExists?: boolean;
    /** 默认 keyspace 复制策略，默认 { class: 'SimpleStrategy', replication_factor: 1 } */
    defaultReplication?: Record<string, string | number>;
    /** 是否允许删除数据库中多余但实体已移除的非主键列（危险操作，默认 false） */
    allowDropColumns?: boolean;
    /** 是否允许对非主键列执行 ALTER COLUMN TYPE（默认 false） */
    allowAlterColumnType?: boolean;
    /** 表已存在但主键定义不一致时是否抛错（默认 false，仅记录 warn 日志） */
    strictPrimaryKeyCheck?: boolean;
    /** 是否仅打印将要执行的 DDL CQL 而不真正执行，默认 false */
    dryRun?: boolean;
}

export interface CassandraOrmOptions extends DseClientOptions {
    /** 自动同步表结构相关配置 */
    schema?: CassandraSchemaOptions;
    /** 连接失败时是否忽略异常并继续启动 */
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
    /** 分批写入时每批最大条数 */
    chunkSize?: number;
}

export interface SafeQueryOptions extends QueryOptions {
    /** 是否自动启用 prepare，默认 true */
    prepare?: boolean;
}
