import 'reflect-metadata';
import {
    ClusteringKey,
    Column,
    Entity,
    PartitionKey,
    PrimaryKeyColumn,
} from '../lib';
import MetadataStorageHelper from '../lib/helper/metadata-storage.helper';

describe('MetadataStorageHelper & Decorators', () => {
    it('defaults dbName to propertyName when @Column options omit name', () => {
        @Entity({ keyspace: 'ks', table: 'sample_defaults' })
        class SampleDefaults {
            @Column({ isJsonStr: true })
            payload: Record<string, any>;

            @Column()
            title: string;
        }

        const metas = MetadataStorageHelper.getColumMetadatasOfClass(SampleDefaults);
        const payloadMeta = metas.find((m) => m.propertyName === 'payload');
        const titleMeta = metas.find((m) => m.propertyName === 'title');

        expect(payloadMeta?.dbName).toBe('payload');
        expect(payloadMeta?.isJsonStr).toBe(true);
        expect(payloadMeta?.isJsonStr).toBe(true);
        expect(titleMeta?.dbName).toBe('title');
    });

    it('isolates metadata for two different classes sharing the same name via WeakMap', () => {
        function createEntityA() {
            @Entity({ keyspace: 'ks_a', table: 'dup' })
            class SameName {
                @PartitionKey({ name: 'a_id', type: 'text' })
                id: string;
            }
            return SameName;
        }

        function createEntityB() {
            @Entity({ keyspace: 'ks_b', table: 'dup' })
            class SameName {
                @PartitionKey({ name: 'b_id', type: 'uuid' })
                uid: string;
            }
            return SameName;
        }

        const A = createEntityA();
        const B = createEntityB();

        const metasA = MetadataStorageHelper.getColumMetadatasOfClass(A);
        const metasB = MetadataStorageHelper.getColumMetadatasOfClass(B);

        expect(metasA).toHaveLength(1);
        expect(metasA[0].dbName).toBe('a_id');
        expect(metasB).toHaveLength(1);
        expect(metasB[0].dbName).toBe('b_id');
    });

    it('merges inherited column metadata along the prototype chain', () => {
        class BaseEntity {
            @PartitionKey({ name: 'tenant_id', type: 'text' })
            tenantId: string;

            @Column({ name: 'created_at', type: 'timestamp' })
            createdAt: Date;
        }

        @Entity({ keyspace: 'ks', table: 'child_entity' })
        class ChildEntity extends BaseEntity {
            @ClusteringKey(0, 'DESC')
            @Column({ name: 'item_id', type: 'text' })
            itemId: string;

            @Column({ name: 'created_at', type: 'bigint' })
            createdAt: Date;
        }

        const metas = MetadataStorageHelper.getColumMetadatasOfClass(ChildEntity);
        const names = metas.map((m) => m.propertyName);

        expect(names).toContain('tenantId');
        expect(names).toContain('itemId');
        expect(metas.find((m) => m.propertyName === 'createdAt')?.type).toBe('bigint');
    });
});
