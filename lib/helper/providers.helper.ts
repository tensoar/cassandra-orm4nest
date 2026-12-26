import { Injectable, Provider } from '@nestjs/common';
import { Client, mapping } from 'cassandra-driver';
import { CASSANDRA_CLIENT_PROVIDER_NAME } from './constants.helper';
import MetadataStorageHelper from './metadata-storage.helper';
import { EntityConstructor, ModelColumnOptions } from './types.helper';
import { safeJsonParse, safeJsonStringify } from './value-transformer.helper';

@Injectable()
export class CassandraEntityRegistry {
    private readonly entities = new Set<EntityConstructor | Function>();

    register(entities: Array<EntityConstructor | Function>): void {
        for (const entity of entities || []) {
            this.entities.add(entity);
        }
    }

    getAll(): Array<EntityConstructor | Function> {
        return Array.from(this.entities);
    }
}

/**
 * 获取实体类对应的 mapper 注入名称
 */
export function getMapperInjectName(Entity: EntityConstructor | Function): string {
    const tableMeta = MetadataStorageHelper.getTableMetadata(Entity);
    return `${tableMeta.keyspace}_${tableMeta.table}Mapper`;
}

/**
 * 根据实体元数据构建 cassandra-driver Mapper 的列映射配置
 */
export function buildMapperColumns(Entity: EntityConstructor | Function): Record<string, string | ModelColumnOptions> {
    const columnMetas = MetadataStorageHelper.getColumMetadatasOfClass(Entity);
    const columns: Record<string, string | ModelColumnOptions> = {};

    for (const meta of columnMetas) {
        const useJson = Boolean(meta.isJsonStr);
        if (!meta.fromModel && !useJson && !meta.toModel) {
            columns[meta.dbName] = meta.propertyName;
        } else {
            const colInfo: ModelColumnOptions = {
                name: meta.propertyName,
            };
            if (useJson) {
                colInfo.fromModel = safeJsonStringify;
                colInfo.toModel = safeJsonParse;
            }
            if (meta.fromModel) {
                colInfo.fromModel = meta.fromModel;
            }
            if (meta.toModel) {
                colInfo.toModel = meta.toModel;
            }
            columns[meta.dbName] = colInfo;
        }
    }

    return columns;
}

export function getMapperProviders(Entities: Array<EntityConstructor | Function>): Provider[] {
    return (Entities || []).map((Entity) => ({
        provide: getMapperInjectName(Entity),
        inject: [CASSANDRA_CLIENT_PROVIDER_NAME],
        useFactory: (cassandraClient: Client) => {
            const { keyspace, table } = MetadataStorageHelper.getTableMetadata(Entity);
            const columns = buildMapperColumns(Entity);
            const mappingOptions: mapping.MappingOptions = {
                models: {
                    [table]: {
                        keyspace,
                        tables: [table],
                        columns,
                        mappings: new mapping.UnderscoreCqlToCamelCaseMappings(),
                    },
                },
            };
            return new mapping.Mapper(cassandraClient, mappingOptions);
        },
    }));
}
