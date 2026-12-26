import { DynamicModule, OnApplicationShutdown } from '@nestjs/common';
import { Client } from 'cassandra-driver';
import { CassandraOrmAsyncOptions, CassandraOrmOptions } from '../helper/types.helper';
export default class CassandraConnectionModule implements OnApplicationShutdown {
    private readonly client;
    private static readonly logger;
    constructor(client: Client);
    onApplicationShutdown(): Promise<void>;
    private static createCoreProviders;
    static forRegister(options: CassandraOrmOptions): DynamicModule;
    static forRegisterAsync(asyncOptions: CassandraOrmAsyncOptions): DynamicModule;
    private static createAsyncOptionsProviders;
}
