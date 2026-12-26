import { Module } from '@nestjs/common';
import { auth } from 'cassandra-driver';
import { CassandraOrmModule } from '../../lib';
import { loadExampleConfig } from './config/env.config';
import { DeviceModule } from './device/device.module';

const config = loadExampleConfig();

@Module({
    imports: [
        CassandraOrmModule.forRoot({
            contactPoints: config.cassandra.contactPoints,
            localDataCenter: config.cassandra.localDataCenter,
            authProvider:
                config.cassandra.username && config.cassandra.password
                    ? new auth.PlainTextAuthProvider(
                          config.cassandra.username,
                          config.cassandra.password,
                      )
                    : undefined,
            schema: {
                synchronize: config.cassandra.synchronize,
                dryRun: config.cassandra.dryRun,
                createKeyspaceIfNotExists: true,
                defaultReplication: {
                    class: 'SimpleStrategy',
                    replication_factor: 1,
                },
            },
        }),
        DeviceModule,
    ],
})
export class AppModule {}
