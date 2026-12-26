import 'reflect-metadata';
import { types } from 'cassandra-driver';
import {
    ClusteringKey,
    Column,
    Entity,
    PartitionKey,
    SchemaSynchronizer,
    generateCreateIndexCqls,
    generateCreateKeyspaceCql,
    generateCreateTableCql,
} from '../lib';

@Entity({
    keyspace: 'test_ks',
    table: 'device',
    tableOptions: { comment: 'device state' },
})
class DeviceEntity {
    @PartitionKey({ name: 'serial_number', type: 'varchar' })
    serialNumber: string;

    @ClusteringKey(0, 'DESC')
    @Column({ name: 'create_time', type: 'timestamp' })
    createTime: Date;

    @Column({ type: 'varchar', index: true })
    version: string;

    @Column({ name: 'is_online', type: 'boolean' })
    isOnline: boolean;

    @Column({ name: 'meta', isJsonStr: true })
    meta?: Record<string, any>;
}

@Entity({
    keyspace: 'test_ks',
    table: 'composite_pk',
})
class CompositePkEntity {
    @PartitionKey(1)
    @Column({ name: 'region', type: 'text' })
    region: string;

    @PartitionKey(0)
    @Column({ name: 'tenant_id', type: 'text' })
    tenantId: string;

    @ClusteringKey(0, 'ASC')
    @Column({ name: 'event_time', type: 'timestamp' })
    eventTime: Date;

    @Column({ name: 'note', type: 'text', static: true })
    note: string;
}

describe('schema-sync.helper', () => {
    it('generates CREATE KEYSPACE CQL', () => {
        const cql = generateCreateKeyspaceCql('test_ks', {
            class: 'SimpleStrategy',
            replication_factor: 1,
        });
        expect(cql).toBe(
            `CREATE KEYSPACE IF NOT EXISTS "test_ks" WITH REPLICATION = {'class': 'SimpleStrategy', 'replication_factor': 1}`,
        );
    });

    it('generates CREATE TABLE CQL with clustering order and table options', () => {
        const cql = generateCreateTableCql(DeviceEntity);
        expect(cql).toContain('CREATE TABLE IF NOT EXISTS "test_ks"."device"');
        expect(cql).toContain('PRIMARY KEY ("serial_number", "create_time")');
        expect(cql).toContain('CLUSTERING ORDER BY ("create_time" DESC)');
        expect(cql).toContain("comment = 'device state'");
    });

    it('orders composite partition keys by numeric order and marks STATIC columns', () => {
        const cql = generateCreateTableCql(CompositePkEntity);
        expect(cql).toContain('PRIMARY KEY (("tenant_id", "region"), "event_time")');
        expect(cql).toContain('"note" text STATIC');
        expect(cql).toContain('CLUSTERING ORDER BY ("event_time" ASC)');
    });

    it('generates CREATE INDEX CQL for indexed columns', () => {
        const indexes = generateCreateIndexCqls(DeviceEntity);
        expect(indexes).toEqual([
            'CREATE INDEX IF NOT EXISTS "idx_device_version" ON "test_ks"."device" ("version")',
        ]);
    });

    it('creates keyspace, table, and index when missing', async () => {
        const executed: string[] = [];
        const mockClient: any = {
            metadata: {
                keyspaces: {},
                refreshKeyspace: jest.fn().mockResolvedValue(undefined),
                getTable: jest.fn().mockResolvedValue(null),
            },
            execute: jest.fn(async (cql: string) => {
                executed.push(cql);
            }),
        };

        const sync = new SchemaSynchronizer(mockClient, { synchronize: true });
        const result = await sync.synchronizeEntity(DeviceEntity);

        expect(result.action).toBe('created');
        expect(executed).toHaveLength(3);
        expect(executed[0]).toContain('CREATE KEYSPACE IF NOT EXISTS');
        expect(executed[1]).toContain('CREATE TABLE IF NOT EXISTS');
        expect(executed[2]).toContain('CREATE INDEX IF NOT EXISTS');
    });

    it('adds missing columns and skips unchanged varchar/text synonyms', async () => {
        const executed: string[] = [];
        const mockClient: any = {
            metadata: {
                keyspaces: { test_ks: {} },
                refreshKeyspace: jest.fn().mockResolvedValue(undefined),
                getTable: jest.fn().mockResolvedValue({
                    partitionKeys: [{ name: 'serial_number' }],
                    clusteringKeys: [{ name: 'create_time' }],
                    columns: [
                        { name: 'serial_number', type: { code: types.dataTypes.text } },
                        { name: 'create_time', type: { code: types.dataTypes.timestamp } },
                        { name: 'version', type: { code: types.dataTypes.text } },
                        { name: 'is_online', type: { code: types.dataTypes.boolean } },
                    ],
                    indexes: [{ name: 'idx_device_version', target: 'version' }],
                }),
            },
            execute: jest.fn(async (cql: string) => {
                executed.push(cql);
            }),
        };

        const sync = new SchemaSynchronizer(mockClient, { synchronize: true });
        const result = await sync.synchronizeEntity(DeviceEntity);

        expect(result.action).toBe('altered');
        expect(result.warnings).toHaveLength(0);
        expect(executed).toEqual([
            'ALTER TABLE "test_ks"."device" ADD "meta" text',
        ]);
    });

    it('does not execute DDL when dryRun is enabled', async () => {
        const execute = jest.fn();
        const mockClient: any = {
            metadata: {
                keyspaces: {},
                refreshKeyspace: jest.fn(),
                getTable: jest.fn().mockResolvedValue(null),
            },
            execute,
        };

        const sync = new SchemaSynchronizer(mockClient, { synchronize: true, dryRun: true });
        const result = await sync.synchronizeEntity(DeviceEntity);

        expect(execute).not.toHaveBeenCalled();
        expect(result.executedCql.length).toBeGreaterThan(0);
    });

    it('throws on primary key mismatch when strictPrimaryKeyCheck is true', async () => {
        const mockClient: any = {
            metadata: {
                keyspaces: { test_ks: {} },
                refreshKeyspace: jest.fn().mockResolvedValue(undefined),
                getTable: jest.fn().mockResolvedValue({
                    partitionKeys: [{ name: 'version' }],
                    clusteringKeys: [],
                    columns: [{ name: 'version', type: { code: types.dataTypes.text } }],
                    indexes: [],
                }),
            },
            execute: jest.fn(),
        };

        const sync = new SchemaSynchronizer(mockClient, {
            synchronize: true,
            strictPrimaryKeyCheck: true,
        });

        await expect(sync.synchronizeEntity(DeviceEntity)).rejects.toThrow(/Primary key mismatch/);
    });
});
