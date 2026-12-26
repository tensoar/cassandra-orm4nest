import { Client, mapping, QueryOptions, types } from 'cassandra-driver';
import { ColumnMetadataOptions } from '../helper/metadata-storage.helper';
import { BatchExecutionOptions, CassandraSchemaOptions, EntityConditionOptions, EntityConstructor, ParamsHandler, SchemaSyncResult, TypedFindDocInfo, TypedInsertDocInfo } from '../helper/types.helper';
export default class BaseService<T extends {
    [key: string]: any;
}> {
    private readonly _mapper;
    private readonly _client;
    private readonly _Entity;
    private readonly _columnMetaByProp;
    private _cachedPrimaryKeys;
    protected readonly tableName: string;
    protected readonly keyspaceName: string;
    protected readonly modelMapper: mapping.ModelMapper<T>;
    protected readonly columnMetas: ColumnMetadataOptions[];
    constructor(client: Client, mapper: mapping.Mapper, Entity: EntityConstructor<T>);
    saveOne(entity: T, docInfo?: TypedInsertDocInfo<T>, execOptions?: mapping.MappingExecutionOptions): Promise<void>;
    saveMany(entities: T[], docInfo?: TypedInsertDocInfo<T>, execOptions?: BatchExecutionOptions): Promise<void>;
    findAll(docInfo?: TypedFindDocInfo<T>, execOptions?: mapping.MappingExecutionOptions): Promise<T[]>;
    findMany(conditions: EntityConditionOptions<T>, docInfo?: TypedFindDocInfo<T>, execOptions?: mapping.MappingExecutionOptions): Promise<T[]>;
    findOne(conditions: EntityConditionOptions<T>, docInfo?: TypedFindDocInfo<T>, execOptions?: mapping.MappingExecutionOptions): Promise<T | null>;
    private getDbNameOfProperty;
    findRealMany(conditions: EntityConditionOptions<T>, docInfo?: TypedFindDocInfo<T>, options?: QueryOptions): Promise<T[]>;
    findRealAll(docInfo?: TypedFindDocInfo<T>, options?: QueryOptions): Promise<T[]>;
    update(values: EntityConditionOptions<T>, docInfo?: mapping.UpdateDocInfo, execOptions?: mapping.MappingExecutionOptions): Promise<T[]>;
    updateMany(values: Array<{
        value: EntityConditionOptions<T>;
        docInfo?: mapping.UpdateDocInfo;
    }>, execOptions?: BatchExecutionOptions): Promise<any[]>;
    remove(values: EntityConditionOptions<T>, docInfo?: mapping.UpdateDocInfo, execOptions?: mapping.MappingExecutionOptions): Promise<T[]>;
    removeMany(values: Array<{
        value: EntityConditionOptions<T>;
        docInfo?: mapping.UpdateDocInfo;
    }>, execOptions?: BatchExecutionOptions): Promise<any[]>;
    delete(conditions: EntityConditionOptions<T>, docInfo?: mapping.RemoveDocInfo, options?: QueryOptions): Promise<types.ResultSet>;
    syncSchema(options?: CassandraSchemaOptions): Promise<SchemaSyncResult>;
    protected mapCqlAsExecution(cql: string, paramsHandler?: ParamsHandler<T>, executionOptions?: QueryOptions): (params?: Partial<T>) => Promise<types.ResultSet>;
    protected defaultParamsHandler(params?: Partial<T>): Record<string, any>;
    private findThroughEachRow;
    private getPrimaryKeys;
    private makeQueryCqlAndParams;
    private makeDeleteCqlAndParams;
    protected row2entity(row: Iterable<{
        [key: string]: any;
    }> | types.Row): T;
}
