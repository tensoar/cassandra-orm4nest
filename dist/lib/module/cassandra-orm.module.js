"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var CassandraOrmModule_1;
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const constants_helper_1 = require("../helper/constants.helper");
const providers_helper_1 = require("../helper/providers.helper");
const schema_sync_helper_1 = require("../helper/schema-sync.helper");
const cassandra_connection_module_1 = require("./cassandra-connection.module");
let CassandraOrmModule = CassandraOrmModule_1 = class CassandraOrmModule {
    entityRegistry;
    schemaSynchronizer;
    constructor(entityRegistry, schemaSynchronizer) {
        this.entityRegistry = entityRegistry;
        this.schemaSynchronizer = schemaSynchronizer;
    }
    async onModuleInit() {
        const entities = this.entityRegistry.getAll();
        if (entities.length > 0) {
            await this.schemaSynchronizer.synchronizeEntities(entities);
        }
    }
    static forRoot(options) {
        return {
            module: CassandraOrmModule_1,
            imports: [cassandra_connection_module_1.default.forRegister(options)],
        };
    }
    static forRootAsync(options) {
        return {
            module: CassandraOrmModule_1,
            imports: [cassandra_connection_module_1.default.forRegisterAsync(options)],
        };
    }
    static forFeature(Entities) {
        const mapperProviders = (0, providers_helper_1.getMapperProviders)(Entities);
        const featureRegisterToken = `CASSANDRA_ORM_FEATURE_REGISTER_${(Entities || [])
            .map((e) => e.name)
            .join('_')}`;
        const registerProvider = {
            provide: featureRegisterToken,
            inject: [constants_helper_1.CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME],
            useFactory: (registry) => {
                registry.register(Entities || []);
                return true;
            },
        };
        return {
            module: CassandraOrmModule_1,
            providers: [registerProvider, ...mapperProviders],
            exports: mapperProviders,
        };
    }
};
CassandraOrmModule = CassandraOrmModule_1 = __decorate([
    (0, common_1.Module)({}),
    __param(0, (0, common_1.Inject)(constants_helper_1.CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME)),
    __param(1, (0, common_1.Inject)(constants_helper_1.CASSANDRA_SCHEMA_SYNCHRONIZER_PROVIDER_NAME)),
    __metadata("design:paramtypes", [providers_helper_1.CassandraEntityRegistry,
        schema_sync_helper_1.SchemaSynchronizer])
], CassandraOrmModule);
exports.default = CassandraOrmModule;
//# sourceMappingURL=cassandra-orm.module.js.map