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
var CassandraConnectionModule_1;
Object.defineProperty(exports, "__esModule", { value: true });
const common_1 = require("@nestjs/common");
const cassandra_driver_1 = require("cassandra-driver");
const constants_helper_1 = require("../helper/constants.helper");
const providers_helper_1 = require("../helper/providers.helper");
const schema_sync_helper_1 = require("../helper/schema-sync.helper");
let CassandraConnectionModule = CassandraConnectionModule_1 = class CassandraConnectionModule {
    client;
    static logger = new common_1.Logger('CassandraClient');
    constructor(client) {
        this.client = client;
    }
    async onApplicationShutdown() {
        if (this.client && typeof this.client.shutdown === 'function') {
            try {
                await this.client.shutdown();
                CassandraConnectionModule_1.logger.log('Cassandra client disconnected cleanly.');
            }
            catch (err) {
                CassandraConnectionModule_1.logger.warn(`Failed to shutdown Cassandra client cleanly: ${err?.message || err}`);
            }
        }
    }
    static createCoreProviders() {
        const CassandraClientProvider = {
            provide: constants_helper_1.CASSANDRA_CLIENT_PROVIDER_NAME,
            inject: [constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME],
            useFactory: async (options) => {
                const { schema: _schema, ignoreConnectError, ...driverOptions } = options;
                const client = new cassandra_driver_1.Client(driverOptions);
                const contactPoints = (driverOptions.contactPoints || []).join(',');
                try {
                    await client.connect();
                    CassandraConnectionModule_1.logger.log(`Cassandra connected to contact point(s): ${contactPoints}`);
                }
                catch (err) {
                    CassandraConnectionModule_1.logger.error(`Connect to Cassandra failed (${contactPoints}): ${err?.message || err}`, err?.stack);
                    if (!ignoreConnectError) {
                        throw err;
                    }
                }
                return client;
            },
        };
        const EntityRegistryProvider = {
            provide: constants_helper_1.CASSANDRA_ENTITY_REGISTRY_PROVIDER_NAME,
            useClass: providers_helper_1.CassandraEntityRegistry,
        };
        const SchemaSynchronizerProvider = {
            provide: constants_helper_1.CASSANDRA_SCHEMA_SYNCHRONIZER_PROVIDER_NAME,
            inject: [constants_helper_1.CASSANDRA_CLIENT_PROVIDER_NAME, constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME],
            useFactory: (client, options) => new schema_sync_helper_1.SchemaSynchronizer(client, options.schema || {}),
        };
        const LegacyOptionsProvider = {
            provide: constants_helper_1.DSE_CLIENT_OPTIONS_PROVIDER_NAME,
            inject: [constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME],
            useFactory: (options) => options,
        };
        return [
            LegacyOptionsProvider,
            CassandraClientProvider,
            EntityRegistryProvider,
            SchemaSynchronizerProvider,
        ];
    }
    static forRegister(options) {
        const optionsProvider = {
            provide: constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
            useValue: options,
        };
        const coreProviders = this.createCoreProviders();
        return {
            module: CassandraConnectionModule_1,
            providers: [optionsProvider, ...coreProviders],
            exports: [optionsProvider, ...coreProviders],
        };
    }
    static forRegisterAsync(asyncOptions) {
        const asyncProviders = this.createAsyncOptionsProviders(asyncOptions);
        const coreProviders = this.createCoreProviders();
        return {
            module: CassandraConnectionModule_1,
            imports: asyncOptions.imports || [],
            providers: [...asyncProviders, ...coreProviders],
            exports: [constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME, ...coreProviders],
        };
    }
    static createAsyncOptionsProviders(options) {
        if (options.useFactory) {
            return [
                {
                    provide: constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
                    useFactory: options.useFactory,
                    inject: options.inject || [],
                },
            ];
        }
        if (options.useExisting) {
            return [
                {
                    provide: constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
                    useFactory: (factory) => factory.createCassandraOrmOptions(),
                    inject: [options.useExisting],
                },
            ];
        }
        if (options.useClass) {
            return [
                {
                    provide: options.useClass,
                    useClass: options.useClass,
                },
                {
                    provide: constants_helper_1.CASSANDRA_ORM_OPTIONS_PROVIDER_NAME,
                    useFactory: (factory) => factory.createCassandraOrmOptions(),
                    inject: [options.useClass],
                },
            ];
        }
        throw new Error('CassandraOrmModule.forRootAsync requires one of useFactory, useClass, or useExisting.');
    }
};
CassandraConnectionModule = CassandraConnectionModule_1 = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({}),
    __param(0, (0, common_1.Inject)(constants_helper_1.CASSANDRA_CLIENT_PROVIDER_NAME)),
    __metadata("design:paramtypes", [cassandra_driver_1.Client])
], CassandraConnectionModule);
exports.default = CassandraConnectionModule;
//# sourceMappingURL=cassandra-connection.module.js.map