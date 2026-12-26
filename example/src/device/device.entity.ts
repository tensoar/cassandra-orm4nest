import { ClusteringKey, Column, Entity, PartitionKey } from '../../../lib';

export interface DeviceMetadata {
    region?: string;
    firmware?: string;
    tags?: string[];
}

@Entity({
    keyspace: 'wt_test',
    table: 'device',
    replication: {
        class: 'SimpleStrategy',
        replication_factor: 1,
    },
    tableOptions: {
        comment: 'IoT device telemetry state table (auto-managed by cassandra-orm4nest)',
    },
})
export class Device {
    @PartitionKey({ name: 'serial_number', type: 'varchar' })
    serialNumber: string;

    @ClusteringKey(0, 'DESC')
    @Column({ name: 'create_time', type: 'timestamp' })
    createTime: Date;

    @Column({ type: 'varchar', index: true })
    version: string;

    @Column({ name: 'is_online', type: 'boolean' })
    isOnline: boolean;

    @Column({ name: 'metadata', isJsonStr: true })
    metadata?: DeviceMetadata | null;
}
