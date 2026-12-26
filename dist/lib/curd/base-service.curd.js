"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const QueryGenerator = require("cassandra-driver/lib/mapping/query-generator");
const DocInfoAdapter = require("cassandra-driver/lib/mapping/doc-info-adapter");
const metadata_storage_helper_1 = require("../helper/metadata-storage.helper");
const schema_sync_helper_1 = require("../helper/schema-sync.helper");
const value_transformer_helper_1 = require("../helper/value-transformer.helper");
class BaseService {
    _mapper;
    _client;
    _Entity;
    _columnMetaByProp;
    _cachedPrimaryKeys = null;
    tableName;
    keyspaceName;
    modelMapper;
    columnMetas;
    constructor(client, mapper, Entity) {
        this._client = client;
        this._mapper = mapper;
        this._Entity = Entity;
        const tableMeta = metadata_storage_helper_1.default.getTableMetadata(Entity);
        this.keyspaceName = tableMeta.keyspace;
        this.tableName = tableMeta.table;
        this.columnMetas = metadata_storage_helper_1.default.getColumMetadatasOfClass(Entity) || [];
        this._columnMetaByProp = new Map(this.columnMetas.map((meta) => [meta.propertyName, meta]));
        this.modelMapper = mapper.forModel(this.tableName);
    }
    async saveOne(entity, docInfo, execOptions) {
        await this.modelMapper.insert(entity, docInfo, execOptions);
    }
    async saveMany(entities, docInfo, execOptions) {
        if (!entities || entities.length === 0) {
            return;
        }
        const { chunkSize, ...mappingExecOptions } = execOptions || {};
        const hasExecOpts = Object.keys(mappingExecOptions).length > 0;
        const execOpts = hasExecOpts ? mappingExecOptions : undefined;
        if (!chunkSize || chunkSize <= 0 || entities.length <= chunkSize) {
            const batches = entities.map((entity) => this.modelMapper.batching.insert(entity, docInfo));
            await this._mapper.batch(batches, execOpts);
            return;
        }
        for (let i = 0; i < entities.length; i += chunkSize) {
            const chunk = entities.slice(i, i + chunkSize);
            const batches = chunk.map((entity) => this.modelMapper.batching.insert(entity, docInfo));
            await this._mapper.batch(batches, execOpts);
        }
    }
    async findAll(docInfo, execOptions) {
        return (await this.modelMapper.findAll(docInfo, execOptions)).toArray();
    }
    async findMany(conditions, docInfo, execOptions) {
        return (await this.modelMapper.find(conditions, docInfo, execOptions)).toArray();
    }
    async findOne(conditions, docInfo, execOptions) {
        const di = {
            ...(docInfo || {}),
            limit: docInfo?.limit ?? 1,
        };
        const res = await this.modelMapper.find(conditions, di, execOptions);
        return res.toArray()[0] || null;
    }
    getDbNameOfProperty(propertyName) {
        const meta = this._columnMetaByProp.get(propertyName);
        if (!meta) {
            throw new Error(`Field "${propertyName}" does not exist in entity "${this._Entity.name}".`);
        }
        return meta.dbName;
    }
    async findRealMany(conditions, docInfo, options) {
        const cp = this.makeQueryCqlAndParams(conditions, docInfo);
        return this.findThroughEachRow(cp.cql, cp.params, options);
    }
    async findRealAll(docInfo, options) {
        const cp = this.makeQueryCqlAndParams(undefined, docInfo);
        return this.findThroughEachRow(cp.cql, cp.params, options);
    }
    async update(values, docInfo, execOptions) {
        const result = await this.modelMapper.update(values, docInfo, execOptions);
        return result.toArray();
    }
    async updateMany(values, execOptions) {
        if (!values || values.length === 0) {
            return [];
        }
        const { chunkSize, ...mappingExecOptions } = execOptions || {};
        const hasExecOpts = Object.keys(mappingExecOptions).length > 0;
        const execOpts = hasExecOpts ? mappingExecOptions : undefined;
        if (!chunkSize || chunkSize <= 0 || values.length <= chunkSize) {
            const batches = values.map((v) => this.modelMapper.batching.update(v.value, v.docInfo || undefined));
            const result = await this._mapper.batch(batches, execOpts);
            return result.toArray();
        }
        const aggregated = [];
        for (let i = 0; i < values.length; i += chunkSize) {
            const chunk = values.slice(i, i + chunkSize);
            const batches = chunk.map((v) => this.modelMapper.batching.update(v.value, v.docInfo || undefined));
            const result = await this._mapper.batch(batches, execOpts);
            aggregated.push(...result.toArray());
        }
        return aggregated;
    }
    async remove(values, docInfo, execOptions) {
        const result = await this.modelMapper.remove(values, docInfo, execOptions);
        return result.toArray();
    }
    async removeMany(values, execOptions) {
        if (!values || values.length === 0) {
            return [];
        }
        const { chunkSize, ...mappingExecOptions } = execOptions || {};
        const hasExecOpts = Object.keys(mappingExecOptions).length > 0;
        const execOpts = hasExecOpts ? mappingExecOptions : undefined;
        if (!chunkSize || chunkSize <= 0 || values.length <= chunkSize) {
            const batches = values.map((v) => this.modelMapper.batching.remove(v.value, v.docInfo || undefined));
            const result = await this._mapper.batch(batches, execOpts);
            return result.toArray();
        }
        const aggregated = [];
        for (let i = 0; i < values.length; i += chunkSize) {
            const chunk = values.slice(i, i + chunkSize);
            const batches = chunk.map((v) => this.modelMapper.batching.remove(v.value, v.docInfo || undefined));
            const result = await this._mapper.batch(batches, execOpts);
            aggregated.push(...result.toArray());
        }
        return aggregated;
    }
    async delete(conditions, docInfo, options) {
        if (!conditions || Object.keys(conditions).length === 0) {
            throw new Error(`Unsafe delete refused on ${this.keyspaceName}.${this.tableName}: conditions cannot be empty.`);
        }
        const { cql, params } = await this.makeDeleteCqlAndParams(conditions, docInfo);
        return this._client.execute(cql, params, options || { prepare: true });
    }
    async syncSchema(options) {
        const synchronizer = new schema_sync_helper_1.SchemaSynchronizer(this._client, {
            synchronize: true,
            ...(options || {}),
        });
        const result = await synchronizer.synchronizeEntity(this._Entity);
        this._cachedPrimaryKeys = null;
        return result;
    }
    mapCqlAsExecution(cql, paramsHandler, executionOptions) {
        if (paramsHandler !== null &&
            paramsHandler !== undefined &&
            typeof paramsHandler !== 'function') {
            throw new Error('paramsHandler must be null, undefined, or a function.');
        }
        const handler = paramsHandler
            ? paramsHandler
            : (params) => this.defaultParamsHandler(params);
        const execOpts = executionOptions ?? { prepare: true };
        return (params) => {
            const realParams = handler(params);
            return this._client.execute(cql, realParams, execOpts);
        };
    }
    defaultParamsHandler(params) {
        const realParams = {};
        if (!params) {
            return realParams;
        }
        for (const key of Object.keys(params)) {
            const meta = this._columnMetaByProp.get(key);
            const value = params[key];
            if (meta) {
                const useJson = Boolean(meta.isJsonStr);
                let dbValue = value;
                if (meta.fromModel) {
                    dbValue = meta.fromModel(value);
                }
                else if (useJson && value !== null && value !== undefined && typeof value !== 'string') {
                    dbValue = JSON.stringify(value);
                }
                realParams[meta.dbName] = dbValue;
            }
            else {
                realParams[key] = value;
            }
        }
        return realParams;
    }
    findThroughEachRow(cql, params, options) {
        return new Promise((resolve, reject) => {
            const results = [];
            let settled = false;
            const queryOptions = {
                prepare: true,
                ...(options || {}),
            };
            this._client.eachRow(cql, params && params.length > 0 ? params : null, queryOptions, (_n, row) => {
                if (settled)
                    return;
                try {
                    results.push(this.row2entity(row));
                }
                catch (err) {
                    settled = true;
                    reject(err);
                }
            }, (err, result) => {
                if (settled)
                    return;
                if (err) {
                    settled = true;
                    reject(err);
                    return;
                }
                if (result && typeof result.nextPage === 'function') {
                    result.nextPage();
                }
                else {
                    settled = true;
                    resolve(results);
                }
            });
        });
    }
    async getPrimaryKeys() {
        if (this._cachedPrimaryKeys) {
            return this._cachedPrimaryKeys;
        }
        let tableMeta = await this._client.metadata.getTable(this.keyspaceName, this.tableName);
        if (!tableMeta) {
            await this._client.metadata.refreshKeyspace(this.keyspaceName);
            tableMeta = await this._client.metadata.getTable(this.keyspaceName, this.tableName);
        }
        if (!tableMeta) {
            throw new Error(`Table metadata not found for "${this.keyspaceName}.${this.tableName}". Ensure the table exists or enable schema.synchronize.`);
        }
        this._cachedPrimaryKeys = new Set(tableMeta.partitionKeys.concat(tableMeta.clusteringKeys).map((c) => c.name));
        return this._cachedPrimaryKeys;
    }
    makeQueryCqlAndParams(conditions, docInfo) {
        const mappingInfo = this._mapper._modelMappingInfos.get(this.tableName);
        if (!mappingInfo) {
            throw new Error(`Mapping info not found for table "${this.tableName}". Make sure entity "${this._Entity.name}" is registered in forFeature().`);
        }
        const propertiesInfo = conditions
            ? DocInfoAdapter.getPropertiesInfo(Object.keys(conditions), null, conditions, mappingInfo)
            : [];
        const fieldsInfo = [];
        if (docInfo?.fields) {
            for (const field of docInfo.fields) {
                fieldsInfo.push({ columnName: this.getDbNameOfProperty(field) });
            }
        }
        const orders = [];
        if (docInfo?.orderBy) {
            for (const key of Object.keys(docInfo.orderBy)) {
                orders.push([
                    this.getDbNameOfProperty(key),
                    docInfo.orderBy[key].toUpperCase(),
                ]);
            }
        }
        const limit = docInfo?.limit ?? null;
        return {
            cql: QueryGenerator.getSelect(this.tableName, this.keyspaceName, propertiesInfo, fieldsInfo, orders, limit),
            params: QueryGenerator.selectParamsGetter(propertiesInfo, limit)(conditions, docInfo, mappingInfo),
        };
    }
    async makeDeleteCqlAndParams(conditions, docInfo) {
        const mappingInfo = this._mapper._modelMappingInfos.get(this.tableName);
        if (!mappingInfo) {
            throw new Error(`Mapping info not found for table "${this.tableName}". Make sure entity "${this._Entity.name}" is registered in forFeature().`);
        }
        const propertiesInfo = DocInfoAdapter.getPropertiesInfo(Object.keys(conditions), docInfo, conditions, mappingInfo);
        const query = `DELETE FROM ${(0, value_transformer_helper_1.quoteIdentifier)(this.keyspaceName)}.${(0, value_transformer_helper_1.quoteIdentifier)(this.tableName)} WHERE ${QueryGenerator._getConditionWithOperators(propertiesInfo)}`;
        const primaryKeys = await this.getPrimaryKeys();
        return {
            cql: query,
            params: QueryGenerator._deleteParamsGetter(primaryKeys, propertiesInfo, docInfo?.when || [])(conditions, docInfo, mappingInfo),
        };
    }
    row2entity(row) {
        const entity = new this._Entity();
        for (const meta of this.columnMetas) {
            const rawVal = row[meta.dbName];
            if (rawVal === undefined) {
                continue;
            }
            if (meta.toModel) {
                entity[meta.propertyName] = meta.toModel(rawVal);
            }
            else if (meta.isJsonStr) {
                entity[meta.propertyName] = (0, value_transformer_helper_1.safeJsonParse)(rawVal);
            }
            else {
                entity[meta.propertyName] = rawVal;
            }
        }
        return entity;
    }
}
exports.default = BaseService;
//# sourceMappingURL=base-service.curd.js.map