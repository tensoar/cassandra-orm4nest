"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getMapperProviders = exports.buildMapperColumns = exports.getMapperInjectName = exports.CassandraEntityRegistry = void 0;
const common_1 = require("@nestjs/common");
const cassandra_driver_1 = require("cassandra-driver");
const constants_helper_1 = require("./constants.helper");
const metadata_storage_helper_1 = require("./metadata-storage.helper");
const value_transformer_helper_1 = require("./value-transformer.helper");
let CassandraEntityRegistry = class CassandraEntityRegistry {
    entities = new Set();
    register(entities) {
        for (const entity of entities || []) {
            this.entities.add(entity);
        }
    }
    getAll() {
        return Array.from(this.entities);
    }
};
CassandraEntityRegistry = __decorate([
    (0, common_1.Injectable)()
], CassandraEntityRegistry);
exports.CassandraEntityRegistry = CassandraEntityRegistry;
function getMapperInjectName(Entity) {
    const tableMeta = metadata_storage_helper_1.default.getTableMetadata(Entity);
    return `${tableMeta.keyspace}_${tableMeta.table}Mapper`;
}
exports.getMapperInjectName = getMapperInjectName;
function buildMapperColumns(Entity) {
    const columnMetas = metadata_storage_helper_1.default.getColumMetadatasOfClass(Entity);
    const columns = {};
    for (const meta of columnMetas) {
        const useJson = Boolean(meta.isJsonStr);
        if (!meta.fromModel && !useJson && !meta.toModel) {
            columns[meta.dbName] = meta.propertyName;
        }
        else {
            const colInfo = {
                name: meta.propertyName,
            };
            if (useJson) {
                colInfo.fromModel = value_transformer_helper_1.safeJsonStringify;
                colInfo.toModel = value_transformer_helper_1.safeJsonParse;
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
exports.buildMapperColumns = buildMapperColumns;
function getMapperProviders(Entities) {
    return (Entities || []).map((Entity) => ({
        provide: getMapperInjectName(Entity),
        inject: [constants_helper_1.CASSANDRA_CLIENT_PROVIDER_NAME],
        useFactory: (cassandraClient) => {
            const { keyspace, table } = metadata_storage_helper_1.default.getTableMetadata(Entity);
            const columns = buildMapperColumns(Entity);
            const mappingOptions = {
                models: {
                    [table]: {
                        keyspace,
                        tables: [table],
                        columns,
                        mappings: new cassandra_driver_1.mapping.UnderscoreCqlToCamelCaseMappings(),
                    },
                },
            };
            return new cassandra_driver_1.mapping.Mapper(cassandraClient, mappingOptions);
        },
    }));
}
exports.getMapperProviders = getMapperProviders;
//# sourceMappingURL=providers.helper.js.map