import { Logger } from '@nestjs/common';
import { Client } from 'cassandra-driver';
import MetadataStorageHelper, { ColumnMetadataOptions } from './metadata-storage.helper';
import {
    CassandraSchemaOptions,
    ClusteringOrderDirection,
    EntityConstructor,
    SchemaSyncResult,
    TableDecoratorOptions,
} from './types.helper';
import {
    formatDriverColumnType,
    normalizeCqlType,
    quoteIdentifier,
    toCqlLiteral,
} from './value-transformer.helper';

export interface ResolvedEntitySchema {
    tableOptions: TableDecoratorOptions;
    columns: ColumnMetadataOptions[];
    partitionKeys: ColumnMetadataOptions[];
    clusteringKeys: ColumnMetadataOptions[];
    clusteringOrders: Array<{ dbName: string; direction: ClusteringOrderDirection }>;
    indexes: Array<{ indexName: string; dbName: string }>;
}

const DEFAULT_REPLICATION: Record<string, string | number> = {
    class: 'SimpleStrategy',
    replication_factor: 1,
};

function resolveColumnByNameOrProp(
    identifier: string,
    columns: ColumnMetadataOptions[],
    entityName: string,
): ColumnMetadataOptions {
    const lower = identifier.toLowerCase();
    const matched = columns.find(
        (c) => c.dbName.toLowerCase() === lower || c.propertyName.toLowerCase() === lower,
    );
    if (!matched) {
        throw new Error(
            `Schema error in entity "${entityName}": key "${identifier}" does not match any @Column property or column name.`,
        );
    }
    return matched;
}

/**
 * 解析实体的表结构元数据（分区键、聚簇键、排序、索引）
 */
export function resolveEntitySchema(Entity: EntityConstructor | Function): ResolvedEntitySchema {
    const entityName = Entity.name || 'AnonymousEntity';
    const tableOptions = MetadataStorageHelper.getTableMetadata(Entity);
    const columns = MetadataStorageHelper.getColumMetadatasOfClass(Entity);

    if (!columns || columns.length === 0) {
        throw new Error(`Schema error in entity "${entityName}": no @Column metadata found.`);
    }

    let partitionKeys: ColumnMetadataOptions[] = [];
    let clusteringKeys: ColumnMetadataOptions[] = [];

    // 优先使用 @Entity 中显式声明的 partitionKeys / clusteringKeys
    if (tableOptions.partitionKeys && tableOptions.partitionKeys.length > 0) {
        partitionKeys = tableOptions.partitionKeys.map((k) => resolveColumnByNameOrProp(k, columns, entityName));
        if (tableOptions.clusteringKeys && tableOptions.clusteringKeys.length > 0) {
            clusteringKeys = tableOptions.clusteringKeys.map((k) => resolveColumnByNameOrProp(k, columns, entityName));
        }
    } else {
        //从 @Column 注解的 partitionKey / clusteringKey / primary 推断
        const explicitPks = columns
            .filter((c) => c.partitionKey !== undefined && c.partitionKey !== false)
            .sort((a, b) => {
                const oa = typeof a.partitionKey === 'number' ? a.partitionKey : Number.MAX_SAFE_INTEGER;
                const ob = typeof b.partitionKey === 'number' ? b.partitionKey : Number.MAX_SAFE_INTEGER;
                return oa !== ob ? oa - ob : (a.declarationOrder ?? 0) - (b.declarationOrder ?? 0);
            });

        const explicitCks = columns
            .filter((c) => c.clusteringKey !== undefined && c.clusteringKey !== false)
            .sort((a, b) => {
                const oa = typeof a.clusteringKey === 'number' ? a.clusteringKey : Number.MAX_SAFE_INTEGER;
                const ob = typeof b.clusteringKey === 'number' ? b.clusteringKey : Number.MAX_SAFE_INTEGER;
                return oa !== ob ? oa - ob : (a.declarationOrder ?? 0) - (b.declarationOrder ?? 0);
            });

        if (explicitPks.length > 0) {
            partitionKeys = explicitPks;
            clusteringKeys = explicitCks;
        } else {
            const primaryCols = columns
                .filter((c) => c.primary)
                .sort((a, b) => (a.declarationOrder ?? 0) - (b.declarationOrder ?? 0));

            if (primaryCols.length > 0) {
                partitionKeys = [primaryCols[0]];
                clusteringKeys = primaryCols.slice(1);
            }
        }

        // 如果 @Entity 另外指定了 clusteringKeys 且未与 partitionKeys 冲突
        if (tableOptions.clusteringKeys && tableOptions.clusteringKeys.length > 0 && clusteringKeys.length === 0) {
            clusteringKeys = tableOptions.clusteringKeys.map((k) => resolveColumnByNameOrProp(k, columns, entityName));
        }
    }

    if (partitionKeys.length === 0) {
        throw new Error(
            `Schema error in entity "${entityName}": no partition key defined. ` +
                `Use @PartitionKey(), @Column({ partitionKey: true }), @Column({ primary: true }), or @Entity({ partitionKeys: [...] }).`,
        );
    }

    // 防止同一个列同时出现在分区键和聚簇键中
    const pkNameSet = new Set(partitionKeys.map((c) => c.dbName.toLowerCase()));
    clusteringKeys = clusteringKeys.filter((c) => !pkNameSet.has(c.dbName.toLowerCase()));

    // 3. 解析聚簇键排序
    const clusteringOrderMap = new Map<string, ClusteringOrderDirection>();
    for (const col of clusteringKeys) {
        if (col.clusteringOrder) {
            clusteringOrderMap.set(col.dbName.toLowerCase(), col.clusteringOrder);
        }
    }
    if (tableOptions.clusteringOrder) {
        for (const [key, dir] of Object.entries(tableOptions.clusteringOrder)) {
            const col = resolveColumnByNameOrProp(key, columns, entityName);
            clusteringOrderMap.set(col.dbName.toLowerCase(), dir.toUpperCase() as ClusteringOrderDirection);
        }
    }

    const clusteringOrders: Array<{ dbName: string; direction: ClusteringOrderDirection }> = [];
    for (const ck of clusteringKeys) {
        const dir = clusteringOrderMap.get(ck.dbName.toLowerCase());
        if (dir) {
            clusteringOrders.push({ dbName: ck.dbName, direction: dir });
        }
    }

    // 4. 解析二级索引
    const indexes: Array<{ indexName: string; dbName: string }> = [];
    for (const col of columns) {
        if (col.index) {
            const indexName =
                typeof col.index === 'string'
                    ? col.index
                    : `idx_${tableOptions.table}_${col.dbName}`;
            indexes.push({ indexName, dbName: col.dbName });
        }
    }

    return {
        tableOptions,
        columns,
        partitionKeys,
        clusteringKeys,
        clusteringOrders,
        indexes,
    };
}

/**
 * 创建keyspace
 */
export function generateCreateKeyspaceCql(
    keyspace: string,
    replication: Record<string, string | number> = DEFAULT_REPLICATION,
): string {
    return `CREATE KEYSPACE IF NOT EXISTS ${quoteIdentifier(keyspace)} WITH REPLICATION = ${toCqlLiteral(replication)}`;
}

/**
 * 创建table
 */
export function generateCreateTableCql(Entity: EntityConstructor | Function): string {
    const schema = resolveEntitySchema(Entity);
    const { tableOptions, columns, partitionKeys, clusteringKeys, clusteringOrders } = schema;

    const columnDefs = columns.map((col) => {
        const colType = col.type || 'text';
        const staticClause = col.static ? ' STATIC' : '';
        return `${quoteIdentifier(col.dbName)} ${colType}${staticClause}`;
    });

    const pkExpr =
        partitionKeys.length === 1
            ? quoteIdentifier(partitionKeys[0].dbName)
            : `(${partitionKeys.map((c) => quoteIdentifier(c.dbName)).join(', ')})`;

    const primaryKeyParts = [pkExpr, ...clusteringKeys.map((c) => quoteIdentifier(c.dbName))];
    columnDefs.push(`PRIMARY KEY (${primaryKeyParts.join(', ')})`);

    let cql = `CREATE TABLE IF NOT EXISTS ${quoteIdentifier(tableOptions.keyspace)}.${quoteIdentifier(tableOptions.table)} (${columnDefs.join(', ')})`;

    const withClauses: string[] = [];
    if (clusteringOrders.length > 0) {
        const orderStr = clusteringOrders
            .map((o) => `${quoteIdentifier(o.dbName)} ${o.direction}`)
            .join(', ');
        withClauses.push(`CLUSTERING ORDER BY (${orderStr})`);
    }
    if (tableOptions.tableOptions) {
        for (const [optKey, optVal] of Object.entries(tableOptions.tableOptions)) {
            withClauses.push(`${optKey} = ${toCqlLiteral(optVal)}`);
        }
    }
    if (withClauses.length > 0) {
        cql += ` WITH ${withClauses.join(' AND ')}`;
    }

    return cql;
}

/**
 * 创建索引
 */
export function generateCreateIndexCqls(Entity: EntityConstructor | Function): string[] {
    const schema = resolveEntitySchema(Entity);
    const { tableOptions, indexes } = schema;
    return indexes.map(
        ({ indexName, dbName }) =>
            `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(indexName)} ON ${quoteIdentifier(tableOptions.keyspace)}.${quoteIdentifier(tableOptions.table)} (${quoteIdentifier(dbName)})`,
    );
}

/**
 * 运行时 Cassandra 表结构同步器
 * 根据 @Entity / @Column 定义自动创建 Keyspace、创建表、新增列、创建二级索引（可选删列/改类型）
 */
export class SchemaSynchronizer {
    private readonly logger = new Logger('CassandraSchemaSync');

    constructor(
        private readonly client: Client,
        private readonly options: CassandraSchemaOptions = {},
    ) {}

    private async runDdl(cql: string, executedCql: string[]): Promise<void> {
        if (this.options.dryRun) {
            this.logger.log(`[DRY-RUN] ${cql}`);
            executedCql.push(cql);
            return;
        }
        this.logger.log(`Executing DDL: ${cql}`);
        await this.client.execute(cql);
        executedCql.push(cql);
    }

    /**
     * 同步多个实体
     */
    async synchronizeEntities(entities: Array<EntityConstructor | Function>): Promise<SchemaSyncResult[]> {
        const results: SchemaSyncResult[] = [];
        for (const entity of entities) {
            results.push(await this.synchronizeEntity(entity));
        }
        return results;
    }

    /**
     * 同步单个实体的表结构
     */
    async synchronizeEntity(Entity: EntityConstructor | Function): Promise<SchemaSyncResult> {
        const tableMeta = MetadataStorageHelper.getTableMetadata(Entity);
        const shouldSync = tableMeta.synchronize ?? this.options.synchronize ?? false;
        const executedCql: string[] = [];
        const warnings: string[] = [];

        if (!shouldSync) {
            return {
                keyspace: tableMeta.keyspace,
                table: tableMeta.table,
                action: 'skipped',
                executedCql,
                warnings,
            };
        }

        const schema = resolveEntitySchema(Entity);
        const { keyspace, table } = schema.tableOptions;

        const createKs = this.options.createKeyspaceIfNotExists !== false;
        const existingKeyspace = this.client.metadata.keyspaces[keyspace];
        if (!existingKeyspace && createKs) {
            const replication = schema.tableOptions.replication || this.options.defaultReplication || DEFAULT_REPLICATION;
            const ksCql = generateCreateKeyspaceCql(keyspace, replication);
            await this.runDdl(ksCql, executedCql);
            if (!this.options.dryRun) {
                await this.client.metadata.refreshKeyspace(keyspace);
            }
        }

        let tableInfo: any = null;
        if (this.client.metadata.keyspaces[keyspace]) {
            await this.client.metadata.refreshKeyspace(keyspace);
            tableInfo = await this.client.metadata.getTable(keyspace, table);
        }

        if (!tableInfo) {
            const createTableCql = generateCreateTableCql(Entity);
            await this.runDdl(createTableCql, executedCql);
            for (const indexCql of generateCreateIndexCqls(Entity)) {
                await this.runDdl(indexCql, executedCql);
            }
            if (!this.options.dryRun) {
                await this.client.metadata.refreshKeyspace(keyspace);
            }
            return {
                keyspace,
                table,
                action: 'created',
                executedCql,
                warnings,
            };
        }

        const existingColsByName = new Map<string, any>();
        for (const col of tableInfo.columns || []) {
            existingColsByName.set(col.name.toLowerCase(), col);
        }

        const existingPkNames = (tableInfo.partitionKeys || []).map((c: any) => c.name.toLowerCase());
        const existingCkNames = (tableInfo.clusteringKeys || []).map((c: any) => c.name.toLowerCase());
        const existingKeySet = new Set<string>([...existingPkNames, ...existingCkNames]);

        // 校验主键是否一致（Cassandra 不允许修改已存在表的主键）
        const entityPkNames = schema.partitionKeys.map((c) => c.dbName.toLowerCase());
        const entityCkNames = schema.clusteringKeys.map((c) => c.dbName.toLowerCase());
        const pkMismatch =
            existingPkNames.length !== entityPkNames.length ||
            existingPkNames.some((n: string, idx: number) => n !== entityPkNames[idx]) ||
            existingCkNames.length !== entityCkNames.length ||
            existingCkNames.some((n: string, idx: number) => n !== entityCkNames[idx]);

        if (pkMismatch) {
            const msg =
                `Primary key mismatch on ${keyspace}.${table}. ` +
                `DB: PK(${existingPkNames.join(', ')}), CK(${existingCkNames.join(', ')}); ` +
                `Entity: PK(${entityPkNames.join(', ')}), CK(${entityCkNames.join(', ')}). ` +
                `Cassandra does not allow altering primary keys on existing tables.`;
            if (this.options.strictPrimaryKeyCheck) {
                throw new Error(msg);
            }
            this.logger.warn(msg);
            warnings.push(msg);
        }

        // 新增列，检测类型变化
        const entityColNames = new Set<string>();
        for (const col of schema.columns) {
            const lowerName = col.dbName.toLowerCase();
            entityColNames.add(lowerName);
            const expectedType = col.type || 'text';
            const existingCol = existingColsByName.get(lowerName);

            if (!existingCol) {
                const staticClause = col.static ? ' STATIC' : '';
                const addColCql = `ALTER TABLE ${quoteIdentifier(keyspace)}.${quoteIdentifier(table)} ADD ${quoteIdentifier(col.dbName)} ${expectedType}${staticClause}`;
                await this.runDdl(addColCql, executedCql);
            } else {
                const existingTypeStr = formatDriverColumnType(existingCol);
                if (existingTypeStr && normalizeCqlType(existingTypeStr) !== normalizeCqlType(expectedType)) {
                    if (this.options.allowAlterColumnType && !existingKeySet.has(lowerName)) {
                        const alterTypeCql = `ALTER TABLE ${quoteIdentifier(keyspace)}.${quoteIdentifier(table)} ALTER ${quoteIdentifier(col.dbName)} TYPE ${expectedType}`;
                        try {
                            await this.runDdl(alterTypeCql, executedCql);
                        } catch (err: any) {
                            const msg = `Failed to alter column type for ${keyspace}.${table}.${col.dbName} (${existingTypeStr} -> ${expectedType}): ${err?.message || err}`;
                            this.logger.warn(msg);
                            warnings.push(msg);
                        }
                    } else {
                        const msg =
                            `Column type mismatch on ${keyspace}.${table}.${col.dbName}: ` +
                            `DB is "${existingTypeStr}", Entity is "${expectedType}".`;
                        this.logger.warn(msg);
                        warnings.push(msg);
                    }
                }
            }
        }

        // 多余列
        for (const [lowerDbCol, existingCol] of existingColsByName.entries()) {
            if (!entityColNames.has(lowerDbCol)) {
                if (existingKeySet.has(lowerDbCol)) {
                    const msg = `Primary key column "${existingCol.name}" exists in ${keyspace}.${table} but is missing in entity definition; cannot drop.`;
                    this.logger.warn(msg);
                    warnings.push(msg);
                } else if (this.options.allowDropColumns) {
                    const dropCql = `ALTER TABLE ${quoteIdentifier(keyspace)}.${quoteIdentifier(table)} DROP ${quoteIdentifier(existingCol.name)}`;
                    await this.runDdl(dropCql, executedCql);
                } else {
                    const msg = `Extra column "${existingCol.name}" exists in ${keyspace}.${table} but is not defined on entity (set allowDropColumns: true to drop).`;
                    this.logger.warn(msg);
                    warnings.push(msg);
                }
            }
        }

        //补充缺失的二级索引
        const existingIndexTargets = new Set<string>();
        const existingIndexNames = new Set<string>();
        for (const idx of tableInfo.indexes || []) {
            if (idx.name) existingIndexNames.add(idx.name.toLowerCase());
            if (idx.target) existingIndexTargets.add(idx.target.replace(/"/g, '').toLowerCase());
        }

        for (const idx of schema.indexes) {
            if (
                !existingIndexNames.has(idx.indexName.toLowerCase()) &&
                !existingIndexTargets.has(idx.dbName.toLowerCase())
            ) {
                const idxCql = `CREATE INDEX IF NOT EXISTS ${quoteIdentifier(idx.indexName)} ON ${quoteIdentifier(keyspace)}.${quoteIdentifier(table)} (${quoteIdentifier(idx.dbName)})`;
                await this.runDdl(idxCql, executedCql);
            }
        }

        if (executedCql.length > 0 && !this.options.dryRun) {
            await this.client.metadata.refreshKeyspace(keyspace);
        }

        return {
            keyspace,
            table,
            action: executedCql.length > 0 ? 'altered' : 'unchanged',
            executedCql,
            warnings,
        };
    }
}
