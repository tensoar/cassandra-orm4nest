"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SchemaSynchronizer = exports.generateCreateIndexCqls = exports.generateCreateTableCql = exports.generateCreateKeyspaceCql = exports.resolveEntitySchema = void 0;
const common_1 = require("@nestjs/common");
const metadata_storage_helper_1 = require("./metadata-storage.helper");
const value_transformer_helper_1 = require("./value-transformer.helper");
const DEFAULT_REPLICATION = {
    class: 'SimpleStrategy',
    replication_factor: 1,
};
function resolveColumnByNameOrProp(identifier, columns, entityName) {
    const lower = identifier.toLowerCase();
    const matched = columns.find((c) => c.dbName.toLowerCase() === lower || c.propertyName.toLowerCase() === lower);
    if (!matched) {
        throw new Error(`Schema error in entity "${entityName}": key "${identifier}" does not match any @Column property or column name.`);
    }
    return matched;
}
function resolveEntitySchema(Entity) {
    const entityName = Entity.name || 'AnonymousEntity';
    const tableOptions = metadata_storage_helper_1.default.getTableMetadata(Entity);
    const columns = metadata_storage_helper_1.default.getColumMetadatasOfClass(Entity);
    if (!columns || columns.length === 0) {
        throw new Error(`Schema error in entity "${entityName}": no @Column metadata found.`);
    }
    let partitionKeys = [];
    let clusteringKeys = [];
    if (tableOptions.partitionKeys && tableOptions.partitionKeys.length > 0) {
        partitionKeys = tableOptions.partitionKeys.map((k) => resolveColumnByNameOrProp(k, columns, entityName));
        if (tableOptions.clusteringKeys && tableOptions.clusteringKeys.length > 0) {
            clusteringKeys = tableOptions.clusteringKeys.map((k) => resolveColumnByNameOrProp(k, columns, entityName));
        }
    }
    else {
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
        }
        else {
            const primaryCols = columns
                .filter((c) => c.primary)
                .sort((a, b) => (a.declarationOrder ?? 0) - (b.declarationOrder ?? 0));
            if (primaryCols.length > 0) {
                partitionKeys = [primaryCols[0]];
                clusteringKeys = primaryCols.slice(1);
            }
        }
        if (tableOptions.clusteringKeys && tableOptions.clusteringKeys.length > 0 && clusteringKeys.length === 0) {
            clusteringKeys = tableOptions.clusteringKeys.map((k) => resolveColumnByNameOrProp(k, columns, entityName));
        }
    }
    if (partitionKeys.length === 0) {
        throw new Error(`Schema error in entity "${entityName}": no partition key defined. ` +
            `Use @PartitionKey(), @Column({ partitionKey: true }), @Column({ primary: true }), or @Entity({ partitionKeys: [...] }).`);
    }
    const pkNameSet = new Set(partitionKeys.map((c) => c.dbName.toLowerCase()));
    clusteringKeys = clusteringKeys.filter((c) => !pkNameSet.has(c.dbName.toLowerCase()));
    const clusteringOrderMap = new Map();
    for (const col of clusteringKeys) {
        if (col.clusteringOrder) {
            clusteringOrderMap.set(col.dbName.toLowerCase(), col.clusteringOrder);
        }
    }
    if (tableOptions.clusteringOrder) {
        for (const [key, dir] of Object.entries(tableOptions.clusteringOrder)) {
            const col = resolveColumnByNameOrProp(key, columns, entityName);
            clusteringOrderMap.set(col.dbName.toLowerCase(), dir.toUpperCase());
        }
    }
    const clusteringOrders = [];
    for (const ck of clusteringKeys) {
        const dir = clusteringOrderMap.get(ck.dbName.toLowerCase());
        if (dir) {
            clusteringOrders.push({ dbName: ck.dbName, direction: dir });
        }
    }
    const indexes = [];
    for (const col of columns) {
        if (col.index) {
            const indexName = typeof col.index === 'string'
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
exports.resolveEntitySchema = resolveEntitySchema;
function generateCreateKeyspaceCql(keyspace, replication = DEFAULT_REPLICATION) {
    return `CREATE KEYSPACE IF NOT EXISTS ${(0, value_transformer_helper_1.quoteIdentifier)(keyspace)} WITH REPLICATION = ${(0, value_transformer_helper_1.toCqlLiteral)(replication)}`;
}
exports.generateCreateKeyspaceCql = generateCreateKeyspaceCql;
function generateCreateTableCql(Entity) {
    const schema = resolveEntitySchema(Entity);
    const { tableOptions, columns, partitionKeys, clusteringKeys, clusteringOrders } = schema;
    const columnDefs = columns.map((col) => {
        const colType = col.type || 'text';
        const staticClause = col.static ? ' STATIC' : '';
        return `${(0, value_transformer_helper_1.quoteIdentifier)(col.dbName)} ${colType}${staticClause}`;
    });
    const pkExpr = partitionKeys.length === 1
        ? (0, value_transformer_helper_1.quoteIdentifier)(partitionKeys[0].dbName)
        : `(${partitionKeys.map((c) => (0, value_transformer_helper_1.quoteIdentifier)(c.dbName)).join(', ')})`;
    const primaryKeyParts = [pkExpr, ...clusteringKeys.map((c) => (0, value_transformer_helper_1.quoteIdentifier)(c.dbName))];
    columnDefs.push(`PRIMARY KEY (${primaryKeyParts.join(', ')})`);
    let cql = `CREATE TABLE IF NOT EXISTS ${(0, value_transformer_helper_1.quoteIdentifier)(tableOptions.keyspace)}.${(0, value_transformer_helper_1.quoteIdentifier)(tableOptions.table)} (${columnDefs.join(', ')})`;
    const withClauses = [];
    if (clusteringOrders.length > 0) {
        const orderStr = clusteringOrders
            .map((o) => `${(0, value_transformer_helper_1.quoteIdentifier)(o.dbName)} ${o.direction}`)
            .join(', ');
        withClauses.push(`CLUSTERING ORDER BY (${orderStr})`);
    }
    if (tableOptions.tableOptions) {
        for (const [optKey, optVal] of Object.entries(tableOptions.tableOptions)) {
            withClauses.push(`${optKey} = ${(0, value_transformer_helper_1.toCqlLiteral)(optVal)}`);
        }
    }
    if (withClauses.length > 0) {
        cql += ` WITH ${withClauses.join(' AND ')}`;
    }
    return cql;
}
exports.generateCreateTableCql = generateCreateTableCql;
function generateCreateIndexCqls(Entity) {
    const schema = resolveEntitySchema(Entity);
    const { tableOptions, indexes } = schema;
    return indexes.map(({ indexName, dbName }) => `CREATE INDEX IF NOT EXISTS ${(0, value_transformer_helper_1.quoteIdentifier)(indexName)} ON ${(0, value_transformer_helper_1.quoteIdentifier)(tableOptions.keyspace)}.${(0, value_transformer_helper_1.quoteIdentifier)(tableOptions.table)} (${(0, value_transformer_helper_1.quoteIdentifier)(dbName)})`);
}
exports.generateCreateIndexCqls = generateCreateIndexCqls;
class SchemaSynchronizer {
    client;
    options;
    logger = new common_1.Logger('CassandraSchemaSync');
    constructor(client, options = {}) {
        this.client = client;
        this.options = options;
    }
    async runDdl(cql, executedCql) {
        if (this.options.dryRun) {
            this.logger.log(`[DRY-RUN] ${cql}`);
            executedCql.push(cql);
            return;
        }
        this.logger.log(`Executing DDL: ${cql}`);
        await this.client.execute(cql);
        executedCql.push(cql);
    }
    async synchronizeEntities(entities) {
        const results = [];
        for (const entity of entities) {
            results.push(await this.synchronizeEntity(entity));
        }
        return results;
    }
    async synchronizeEntity(Entity) {
        const tableMeta = metadata_storage_helper_1.default.getTableMetadata(Entity);
        const shouldSync = tableMeta.synchronize ?? this.options.synchronize ?? false;
        const executedCql = [];
        const warnings = [];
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
        let tableInfo = null;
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
        const existingColsByName = new Map();
        for (const col of tableInfo.columns || []) {
            existingColsByName.set(col.name.toLowerCase(), col);
        }
        const existingPkNames = (tableInfo.partitionKeys || []).map((c) => c.name.toLowerCase());
        const existingCkNames = (tableInfo.clusteringKeys || []).map((c) => c.name.toLowerCase());
        const existingKeySet = new Set([...existingPkNames, ...existingCkNames]);
        const entityPkNames = schema.partitionKeys.map((c) => c.dbName.toLowerCase());
        const entityCkNames = schema.clusteringKeys.map((c) => c.dbName.toLowerCase());
        const pkMismatch = existingPkNames.length !== entityPkNames.length ||
            existingPkNames.some((n, idx) => n !== entityPkNames[idx]) ||
            existingCkNames.length !== entityCkNames.length ||
            existingCkNames.some((n, idx) => n !== entityCkNames[idx]);
        if (pkMismatch) {
            const msg = `Primary key mismatch on ${keyspace}.${table}. ` +
                `DB: PK(${existingPkNames.join(', ')}), CK(${existingCkNames.join(', ')}); ` +
                `Entity: PK(${entityPkNames.join(', ')}), CK(${entityCkNames.join(', ')}). ` +
                `Cassandra does not allow altering primary keys on existing tables.`;
            if (this.options.strictPrimaryKeyCheck) {
                throw new Error(msg);
            }
            this.logger.warn(msg);
            warnings.push(msg);
        }
        const entityColNames = new Set();
        for (const col of schema.columns) {
            const lowerName = col.dbName.toLowerCase();
            entityColNames.add(lowerName);
            const expectedType = col.type || 'text';
            const existingCol = existingColsByName.get(lowerName);
            if (!existingCol) {
                const staticClause = col.static ? ' STATIC' : '';
                const addColCql = `ALTER TABLE ${(0, value_transformer_helper_1.quoteIdentifier)(keyspace)}.${(0, value_transformer_helper_1.quoteIdentifier)(table)} ADD ${(0, value_transformer_helper_1.quoteIdentifier)(col.dbName)} ${expectedType}${staticClause}`;
                await this.runDdl(addColCql, executedCql);
            }
            else {
                const existingTypeStr = (0, value_transformer_helper_1.formatDriverColumnType)(existingCol);
                if (existingTypeStr && (0, value_transformer_helper_1.normalizeCqlType)(existingTypeStr) !== (0, value_transformer_helper_1.normalizeCqlType)(expectedType)) {
                    if (this.options.allowAlterColumnType && !existingKeySet.has(lowerName)) {
                        const alterTypeCql = `ALTER TABLE ${(0, value_transformer_helper_1.quoteIdentifier)(keyspace)}.${(0, value_transformer_helper_1.quoteIdentifier)(table)} ALTER ${(0, value_transformer_helper_1.quoteIdentifier)(col.dbName)} TYPE ${expectedType}`;
                        try {
                            await this.runDdl(alterTypeCql, executedCql);
                        }
                        catch (err) {
                            const msg = `Failed to alter column type for ${keyspace}.${table}.${col.dbName} (${existingTypeStr} -> ${expectedType}): ${err?.message || err}`;
                            this.logger.warn(msg);
                            warnings.push(msg);
                        }
                    }
                    else {
                        const msg = `Column type mismatch on ${keyspace}.${table}.${col.dbName}: ` +
                            `DB is "${existingTypeStr}", Entity is "${expectedType}".`;
                        this.logger.warn(msg);
                        warnings.push(msg);
                    }
                }
            }
        }
        for (const [lowerDbCol, existingCol] of existingColsByName.entries()) {
            if (!entityColNames.has(lowerDbCol)) {
                if (existingKeySet.has(lowerDbCol)) {
                    const msg = `Primary key column "${existingCol.name}" exists in ${keyspace}.${table} but is missing in entity definition; cannot drop.`;
                    this.logger.warn(msg);
                    warnings.push(msg);
                }
                else if (this.options.allowDropColumns) {
                    const dropCql = `ALTER TABLE ${(0, value_transformer_helper_1.quoteIdentifier)(keyspace)}.${(0, value_transformer_helper_1.quoteIdentifier)(table)} DROP ${(0, value_transformer_helper_1.quoteIdentifier)(existingCol.name)}`;
                    await this.runDdl(dropCql, executedCql);
                }
                else {
                    const msg = `Extra column "${existingCol.name}" exists in ${keyspace}.${table} but is not defined on entity (set allowDropColumns: true to drop).`;
                    this.logger.warn(msg);
                    warnings.push(msg);
                }
            }
        }
        const existingIndexTargets = new Set();
        const existingIndexNames = new Set();
        for (const idx of tableInfo.indexes || []) {
            if (idx.name)
                existingIndexNames.add(idx.name.toLowerCase());
            if (idx.target)
                existingIndexTargets.add(idx.target.replace(/"/g, '').toLowerCase());
        }
        for (const idx of schema.indexes) {
            if (!existingIndexNames.has(idx.indexName.toLowerCase()) &&
                !existingIndexTargets.has(idx.dbName.toLowerCase())) {
                const idxCql = `CREATE INDEX IF NOT EXISTS ${(0, value_transformer_helper_1.quoteIdentifier)(idx.indexName)} ON ${(0, value_transformer_helper_1.quoteIdentifier)(keyspace)}.${(0, value_transformer_helper_1.quoteIdentifier)(table)} (${(0, value_transformer_helper_1.quoteIdentifier)(idx.dbName)})`;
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
exports.SchemaSynchronizer = SchemaSynchronizer;
//# sourceMappingURL=schema-sync.helper.js.map