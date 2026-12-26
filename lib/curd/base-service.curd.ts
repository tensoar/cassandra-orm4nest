import { Client, mapping, QueryOptions, types } from 'cassandra-driver';
import * as QueryGenerator from 'cassandra-driver/lib/mapping/query-generator';
import * as DocInfoAdapter from 'cassandra-driver/lib/mapping/doc-info-adapter';

import MetadataStorageHelper, { ColumnMetadataOptions } from '../helper/metadata-storage.helper';
import { SchemaSynchronizer } from '../helper/schema-sync.helper';
import {
    BatchExecutionOptions,
    CassandraSchemaOptions,
    EntityConditionOptions,
    EntityConstructor,
    ParamsHandler,
    SchemaSyncResult,
    TypedFindDocInfo,
    TypedInsertDocInfo,
} from '../helper/types.helper';
import { quoteIdentifier, safeJsonParse } from '../helper/value-transformer.helper';

/**
 * 服务基类：封装常用 CRUD、流式全量查询、原生 CQL 映射及表结构同步
 */
export default class BaseService<T extends { [key: string]: any }> {
    private readonly _mapper: mapping.Mapper & { _modelMappingInfos: Map<string, any> };
    private readonly _client: Client;
    private readonly _Entity: EntityConstructor<T>;
    private readonly _columnMetaByProp: Map<string, ColumnMetadataOptions>;
    private _cachedPrimaryKeys: Set<string> | null = null;

    protected readonly tableName: string;
    protected readonly keyspaceName: string;
    protected readonly modelMapper: mapping.ModelMapper<T>;
    protected readonly columnMetas: ColumnMetadataOptions[];

    constructor(client: Client, mapper: mapping.Mapper, Entity: EntityConstructor<T>) {
        this._client = client;
        this._mapper = mapper as any;
        this._Entity = Entity;

        const tableMeta = MetadataStorageHelper.getTableMetadata(Entity);
        this.keyspaceName = tableMeta.keyspace;
        this.tableName = tableMeta.table;
        this.columnMetas = MetadataStorageHelper.getColumMetadatasOfClass(Entity) || [];
        this._columnMetaByProp = new Map<string, ColumnMetadataOptions>(
            this.columnMetas.map((meta) => [meta.propertyName, meta]),
        );
        this.modelMapper = mapper.forModel(this.tableName);
    }

    /**
     * 保存一个实体对象到数据库
     */
    async saveOne(
        entity: T,
        docInfo?: TypedInsertDocInfo<T>,
        execOptions?: mapping.MappingExecutionOptions,
    ): Promise<void> {
        await this.modelMapper.insert(entity, docInfo as mapping.InsertDocInfo, execOptions);
    }

    /**
     * 批量保存多个实体对象到数据库
     * 支持空数组安全返回，以及可选的 chunkSize 自动分批以规避 Cassandra batch 大小限制
     */
    async saveMany(
        entities: T[],
        docInfo?: TypedInsertDocInfo<T>,
        execOptions?: BatchExecutionOptions,
    ): Promise<void> {
        if (!entities || entities.length === 0) {
            return;
        }
        const { chunkSize, ...mappingExecOptions } = execOptions || {};
        const hasExecOpts = Object.keys(mappingExecOptions).length > 0;
        const execOpts = hasExecOpts ? mappingExecOptions : undefined;

        if (!chunkSize || chunkSize <= 0 || entities.length <= chunkSize) {
            const batches = entities.map((entity) =>
                this.modelMapper.batching.insert(entity, docInfo as mapping.InsertDocInfo),
            );
            await this._mapper.batch(batches, execOpts);
            return;
        }

        for (let i = 0; i < entities.length; i += chunkSize) {
            const chunk = entities.slice(i, i + chunkSize);
            const batches = chunk.map((entity) =>
                this.modelMapper.batching.insert(entity, docInfo as mapping.InsertDocInfo),
            );
            await this._mapper.batch(batches, execOpts);
        }
    }

    /**
     * 查询所有（受 cassandra-driver Mapper 默认 5000 条限制，如需真正全量请使用 findRealAll）
     */
    async findAll(
        docInfo?: TypedFindDocInfo<T>,
        execOptions?: mapping.MappingExecutionOptions,
    ): Promise<T[]> {
        return (
            await this.modelMapper.findAll(
                docInfo as unknown as mapping.FindDocInfo,
                execOptions,
            )
        ).toArray();
    }

    /**
     * 条件查询（受 cassandra-driver Mapper 默认 5000 条限制，如需真正全量请使用 findRealMany）
     */
    async findMany(
        conditions: EntityConditionOptions<T>,
        docInfo?: TypedFindDocInfo<T>,
        execOptions?: mapping.MappingExecutionOptions,
    ): Promise<T[]> {
        return (
            await this.modelMapper.find(
                conditions,
                docInfo as unknown as mapping.FindDocInfo,
                execOptions,
            )
        ).toArray();
    }

    /**
     * 查询一条记录（limit 1），不修改调用方传入的 docInfo 对象
     */
    async findOne(
        conditions: EntityConditionOptions<T>,
        docInfo?: TypedFindDocInfo<T>,
        execOptions?: mapping.MappingExecutionOptions,
    ): Promise<T | null> {
        const di: TypedFindDocInfo<T> = {
            ...(docInfo || {}),
            limit: docInfo?.limit ?? 1,
        };
        const res = await this.modelMapper.find(
            conditions,
            di as unknown as mapping.FindDocInfo,
            execOptions,
        );
        return res.toArray()[0] || null;
    }

    /**
     * 根据实体属性名称获取对应的数据库字段名称（O(1) Map 查找）
     */
    private getDbNameOfProperty(propertyName: string): string {
        const meta = this._columnMetaByProp.get(propertyName);
        if (!meta) {
            throw new Error(`Field "${propertyName}" does not exist in entity "${this._Entity.name}".`);
        }
        return meta.dbName;
    }

    /**
     * 条件查询（通过 eachRow 自动分页拉取所有记录，不受 5000 条限制）
     */
    async findRealMany(
        conditions: EntityConditionOptions<T>,
        docInfo?: TypedFindDocInfo<T>,
        options?: QueryOptions,
    ): Promise<T[]> {
        const cp = this.makeQueryCqlAndParams(
            conditions,
            docInfo as unknown as mapping.FindDocInfo,
        );
        return this.findThroughEachRow(cp.cql, cp.params, options);
    }

    /**
     * 查询全表（通过 eachRow 自动分页拉取所有记录，不受 5000 条限制）
     */
    async findRealAll(docInfo?: TypedFindDocInfo<T>, options?: QueryOptions): Promise<T[]> {
        const cp = this.makeQueryCqlAndParams(
            undefined,
            docInfo as unknown as mapping.FindDocInfo,
        );
        return this.findThroughEachRow(cp.cql, cp.params, options);
    }

    /**
     * 执行更新操作
     */
    async update(
        values: EntityConditionOptions<T>,
        docInfo?: mapping.UpdateDocInfo,
        execOptions?: mapping.MappingExecutionOptions,
    ) {
        const result = await this.modelMapper.update(values, docInfo, execOptions);
        return result.toArray();
    }

    /**
     * 批量条件更新（支持空数组安全返回及可选 chunkSize 分批）
     */
    async updateMany(
        values: Array<{ value: EntityConditionOptions<T>; docInfo?: mapping.UpdateDocInfo }>,
        execOptions?: BatchExecutionOptions,
    ) {
        if (!values || values.length === 0) {
            return [];
        }
        const { chunkSize, ...mappingExecOptions } = execOptions || {};
        const hasExecOpts = Object.keys(mappingExecOptions).length > 0;
        const execOpts = hasExecOpts ? mappingExecOptions : undefined;

        if (!chunkSize || chunkSize <= 0 || values.length <= chunkSize) {
            const batches = values.map((v) =>
                this.modelMapper.batching.update(v.value, v.docInfo || undefined),
            );
            const result = await this._mapper.batch(batches, execOpts);
            return result.toArray();
        }

        const aggregated: T[] = [];
        for (let i = 0; i < values.length; i += chunkSize) {
            const chunk = values.slice(i, i + chunkSize);
            const batches = chunk.map((v) =>
                this.modelMapper.batching.update(v.value, v.docInfo || undefined),
            );
            const result = await this._mapper.batch(batches, execOpts);
            aggregated.push(...result.toArray());
        }
        return aggregated;
    }

    /**
     * 删除操作（同 cassandra-driver 的 remove 方法，需要提供完整主键）
     */
    async remove(
        values: EntityConditionOptions<T>,
        docInfo?: mapping.UpdateDocInfo,
        execOptions?: mapping.MappingExecutionOptions,
    ) {
        const result = await this.modelMapper.remove(values, docInfo, execOptions);
        return result.toArray();
    }

    /**
     * 批量删除（支持空数组安全返回及可选 chunkSize 分批）
     */
    async removeMany(
        values: Array<{ value: EntityConditionOptions<T>; docInfo?: mapping.UpdateDocInfo }>,
        execOptions?: BatchExecutionOptions,
    ) {
        if (!values || values.length === 0) {
            return [];
        }
        const { chunkSize, ...mappingExecOptions } = execOptions || {};
        const hasExecOpts = Object.keys(mappingExecOptions).length > 0;
        const execOpts = hasExecOpts ? mappingExecOptions : undefined;

        if (!chunkSize || chunkSize <= 0 || values.length <= chunkSize) {
            const batches = values.map((v) =>
                this.modelMapper.batching.remove(v.value, v.docInfo || undefined),
            );
            const result = await this._mapper.batch(batches, execOpts);
            return result.toArray();
        }

        const aggregated: T[] = [];
        for (let i = 0; i < values.length; i += chunkSize) {
            const chunk = values.slice(i, i + chunkSize);
            const batches = chunk.map((v) =>
                this.modelMapper.batching.remove(v.value, v.docInfo || undefined),
            );
            const result = await this._mapper.batch(batches, execOpts);
            aggregated.push(...result.toArray());
        }
        return aggregated;
    }

    /**
     * 删除（转为原生 CQL 语句执行，允许只指定分区键而不写全聚簇键）
     */
    async delete(
        conditions: EntityConditionOptions<T>,
        docInfo?: mapping.RemoveDocInfo,
        options?: QueryOptions,
    ) {
        if (!conditions || Object.keys(conditions).length === 0) {
            throw new Error(
                `Unsafe delete refused on ${this.keyspaceName}.${this.tableName}: conditions cannot be empty.`,
            );
        }
        const { cql, params } = await this.makeDeleteCqlAndParams(conditions, docInfo);
        return this._client.execute(cql, params, options || { prepare: true });
    }

    /**
     * 手动触发当前实体的表结构同步
     */
    async syncSchema(options?: CassandraSchemaOptions): Promise<SchemaSyncResult> {
        const synchronizer = new SchemaSynchronizer(this._client, {
            synchronize: true,
            ...(options || {}),
        });
        const result = await synchronizer.synchronizeEntity(this._Entity);
        // 表结构变化后清除缓存的主键集合
        this._cachedPrimaryKeys = null;
        return result;
    }

    /**
     * 将 CQL 语句映射为可执行函数
     */
    protected mapCqlAsExecution(
        cql: string,
        paramsHandler?: ParamsHandler<T>,
        executionOptions?: QueryOptions,
    ) {
        if (
            paramsHandler !== null &&
            paramsHandler !== undefined &&
            typeof paramsHandler !== 'function'
        ) {
            throw new Error('paramsHandler must be null, undefined, or a function.');
        }
        const handler: ParamsHandler<T> = paramsHandler
            ? paramsHandler
            : (params?: Partial<T>) => this.defaultParamsHandler(params);
        const execOpts: QueryOptions = executionOptions ?? { prepare: true };

        return (params?: Partial<T>) => {
            const realParams = handler(params);
            return this._client.execute(cql, realParams, execOpts);
        };
    }

    protected defaultParamsHandler(params?: Partial<T>): Record<string, any> {
        const realParams: Record<string, any> = {};
        if (!params) {
            return realParams;
        }
        for (const key of Object.keys(params)) {
            const meta = this._columnMetaByProp.get(key);
            const value = (params as any)[key];
            if (meta) {
                const useJson = Boolean(meta.isJsonStr);
                let dbValue = value;
                if (meta.fromModel) {
                    dbValue = meta.fromModel(value);
                } else if (useJson && value !== null && value !== undefined && typeof value !== 'string') {
                    dbValue = JSON.stringify(value);
                }
                realParams[meta.dbName] = dbValue;
            } else {
                realParams[key] = value;
            }
        }
        return realParams;
    }

    private findThroughEachRow(
        cql: string,
        params: any,
        options?: QueryOptions,
    ): Promise<T[]> {
        return new Promise((resolve, reject) => {
            const results: T[] = [];
            let settled = false;
            const queryOptions: QueryOptions = {
                prepare: true,
                ...(options || {}),
            };

            this._client.eachRow(
                cql,
                params && params.length > 0 ? params : null,
                queryOptions,
                (_n, row) => {
                    if (settled) return;
                    try {
                        results.push(this.row2entity(row));
                    } catch (err) {
                        settled = true;
                        reject(err);
                    }
                },
                (err, result) => {
                    if (settled) return;
                    if (err) {
                        settled = true;
                        reject(err);
                        return;
                    }
                    if (result && typeof result.nextPage === 'function') {
                        result.nextPage();
                    } else {
                        settled = true;
                        resolve(results);
                    }
                },
            );
        });
    }

    /**
     * 获取并缓存表的主键列名集合
     */
    private async getPrimaryKeys(): Promise<Set<string>> {
        if (this._cachedPrimaryKeys) {
            return this._cachedPrimaryKeys;
        }
        let tableMeta = await this._client.metadata.getTable(this.keyspaceName, this.tableName);
        if (!tableMeta) {
            await this._client.metadata.refreshKeyspace(this.keyspaceName);
            tableMeta = await this._client.metadata.getTable(this.keyspaceName, this.tableName);
        }
        if (!tableMeta) {
            throw new Error(
                `Table metadata not found for "${this.keyspaceName}.${this.tableName}". Ensure the table exists or enable schema.synchronize.`,
            );
        }
        this._cachedPrimaryKeys = new Set(
            tableMeta.partitionKeys.concat(tableMeta.clusteringKeys).map((c) => c.name),
        );
        return this._cachedPrimaryKeys;
    }

    /**
     * 根据实体描述生成原始 CQL 查询语句与参数
     */
    private makeQueryCqlAndParams(
        conditions?: EntityConditionOptions<T>,
        docInfo?: mapping.FindDocInfo,
    ): { cql: string; params: any[] } {
        const mappingInfo = this._mapper._modelMappingInfos.get(this.tableName);
        if (!mappingInfo) {
            throw new Error(
                `Mapping info not found for table "${this.tableName}". Make sure entity "${this._Entity.name}" is registered in forFeature().`,
            );
        }
        const propertiesInfo: Array<{ columnName: string; value: any }> = conditions
            ? DocInfoAdapter.getPropertiesInfo(
                  Object.keys(conditions),
                  null,
                  conditions,
                  mappingInfo,
              )
            : [];

        const fieldsInfo: Array<{ columnName: string }> = [];
        if (docInfo?.fields) {
            for (const field of docInfo.fields) {
                fieldsInfo.push({ columnName: this.getDbNameOfProperty(field) });
            }
        }

        const orders: string[][] = [];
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
            cql: QueryGenerator.getSelect(
                this.tableName,
                this.keyspaceName,
                propertiesInfo,
                fieldsInfo,
                orders,
                limit,
            ),
            params: QueryGenerator.selectParamsGetter(propertiesInfo, limit)(
                conditions,
                docInfo,
                mappingInfo,
            ),
        };
    }

    private async makeDeleteCqlAndParams(
        conditions: EntityConditionOptions<T>,
        docInfo?: mapping.RemoveDocInfo,
    ): Promise<{ cql: string; params: any[] }> {
        const mappingInfo = this._mapper._modelMappingInfos.get(this.tableName);
        if (!mappingInfo) {
            throw new Error(
                `Mapping info not found for table "${this.tableName}". Make sure entity "${this._Entity.name}" is registered in forFeature().`,
            );
        }
        const propertiesInfo = DocInfoAdapter.getPropertiesInfo(
            Object.keys(conditions),
            docInfo,
            conditions,
            mappingInfo,
        );
        const query = `DELETE FROM ${quoteIdentifier(this.keyspaceName)}.${quoteIdentifier(this.tableName)} WHERE ${QueryGenerator._getConditionWithOperators(propertiesInfo)}`;
        const primaryKeys = await this.getPrimaryKeys();
        return {
            cql: query,
            params: QueryGenerator._deleteParamsGetter(
                primaryKeys,
                propertiesInfo,
                docInfo?.when || [],
            )(conditions, docInfo, mappingInfo),
        };
    }

    /**
     * 将数据库记录转为实体实例，并正确应用 toModel / isJsonStr 反序列化
     */
    protected row2entity(row: Iterable<{ [key: string]: any }> | types.Row): T {
        const entity = new this._Entity();
        for (const meta of this.columnMetas) {
            const rawVal = (row as any)[meta.dbName];
            if (rawVal === undefined) {
                continue;
            }
            if (meta.toModel) {
                (entity as any)[meta.propertyName] = meta.toModel(rawVal);
            } else if (meta.isJsonStr) {
                (entity as any)[meta.propertyName] = safeJsonParse(rawVal);
            } else {
                (entity as any)[meta.propertyName] = rawVal;
            }
        }
        return entity;
    }
}
