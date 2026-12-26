import 'reflect-metadata';
import { BaseService, Column, Entity, PartitionKey } from '../lib';

@Entity({ keyspace: 'unit_ks', table: 'widget' })
class Widget {
    @PartitionKey({ name: 'widget_id', type: 'text' })
    widgetId: string;

    @Column({ name: 'payload', isJsonStr: true })
    payload?: Record<string, any>;

    @Column({
        name: 'score',
        type: 'int',
        toModel: (v: number) => v * 10,
        fromModel: (v: number) => Math.floor(v / 10),
    })
    score?: number;
}

class WidgetService extends BaseService<Widget> {
    public execCustom(
        cql: string,
        handler?: (params?: Partial<Widget>) => any,
    ) {
        return this.mapCqlAsExecution(cql, handler);
    }

    public mapRow(row: any): Widget {
        return this.row2entity(row);
    }
}

function createMockMapper() {
    const modelMapper = {
        insert: jest.fn().mockResolvedValue(undefined),
        findAll: jest.fn().mockResolvedValue({ toArray: () => [] }),
        find: jest.fn().mockResolvedValue({ toArray: () => [] }),
        update: jest.fn().mockResolvedValue({ toArray: () => [] }),
        remove: jest.fn().mockResolvedValue({ toArray: () => [] }),
        batching: {
            insert: jest.fn((entity) => ({ op: 'insert', entity })),
            update: jest.fn((entity) => ({ op: 'update', entity })),
            remove: jest.fn((entity) => ({ op: 'remove', entity })),
        },
    };
    const mapper: any = {
        forModel: jest.fn().mockReturnValue(modelMapper),
        batch: jest.fn().mockResolvedValue({ toArray: () => [] }),
        _modelMappingInfos: new Map([
            [
                'widget',
                {
                    getColumnName: (prop: string) =>
                        prop === 'widgetId' ? 'widget_id' : prop,
                    getFromModelFn: () => null,
                },
            ],
        ]),
    };
    return { mapper, modelMapper };
}

describe('BaseService', () => {
    it('skips batch execution for empty arrays on saveMany/updateMany/removeMany', async () => {
        const client: any = { execute: jest.fn() };
        const { mapper } = createMockMapper();
        const service = new WidgetService(client, mapper, Widget);

        await service.saveMany([]);
        await service.updateMany([]);
        await service.removeMany([]);

        expect(mapper.batch).not.toHaveBeenCalled();
    });

    it('chunks saveMany calls when chunkSize is specified', async () => {
        const client: any = { execute: jest.fn() };
        const { mapper } = createMockMapper();
        const service = new WidgetService(client, mapper, Widget);

        const items = ['w1', 'w2', 'w3', 'w4', 'w5'].map((id) => {
            const w = new Widget();
            w.widgetId = id;
            return w;
        });

        await service.saveMany(items, undefined, { chunkSize: 2 });

        expect(mapper.batch).toHaveBeenCalledTimes(3);
        expect(mapper.batch.mock.calls[0][0]).toHaveLength(2);
        expect(mapper.batch.mock.calls[1][0]).toHaveLength(2);
        expect(mapper.batch.mock.calls[2][0]).toHaveLength(1);
    });

    it('does not mutate caller docInfo in findOne', async () => {
        const client: any = {};
        const { mapper, modelMapper } = createMockMapper();
        const service = new WidgetService(client, mapper, Widget);

        const callerDocInfo: any = { fields: ['widgetId'] };
        await service.findOne({ widgetId: 'w1' }, callerDocInfo);

        expect(callerDocInfo.limit).toBeUndefined();
        expect(modelMapper.find).toHaveBeenCalledWith(
            { widgetId: 'w1' },
            { fields: ['widgetId'], limit: 1 },
            undefined,
        );
    });

    it('preserves custom paramsHandler in mapCqlAsExecution and applies default mapping otherwise', async () => {
        const client: any = { execute: jest.fn().mockResolvedValue({ rows: [] }) };
        const { mapper } = createMockMapper();
        const service = new WidgetService(client, mapper, Widget);

        const customFn = service.execCustom('SELECT * FROM unit_ks.widget WHERE widget_id = ?', (p) => [
            `custom-${p?.widgetId}`,
        ]);
        await customFn({ widgetId: '123' });
        expect(client.execute).toHaveBeenLastCalledWith(
            'SELECT * FROM unit_ks.widget WHERE widget_id = ?',
            ['custom-123'],
            { prepare: true },
        );

        const defaultFn = service.execCustom('DELETE FROM unit_ks.widget WHERE widget_id = :widget_id');
        await defaultFn({ widgetId: '456', payload: { ok: true }, score: 50 });
        expect(client.execute).toHaveBeenLastCalledWith(
            'DELETE FROM unit_ks.widget WHERE widget_id = :widget_id',
            { widget_id: '456', payload: '{"ok":true}', score: 5 },
            { prepare: true },
        );
    });

    it('applies isJsonStr and toModel transformations in row2entity', () => {
        const client: any = {};
        const { mapper } = createMockMapper();
        const service = new WidgetService(client, mapper, Widget);

        const entity = service.mapRow({
            widget_id: 'w9',
            payload: '{"env":"prod"}',
            score: 7,
        });

        expect(entity).toBeInstanceOf(Widget);
        expect(entity.widgetId).toBe('w9');
        expect(entity.payload).toEqual({ env: 'prod' });
        expect(entity.score).toBe(70);
    });

    it('refuses delete() when conditions are empty', async () => {
        const client: any = { execute: jest.fn() };
        const { mapper } = createMockMapper();
        const service = new WidgetService(client, mapper, Widget);

        await expect(service.delete({})).rejects.toThrow(/Unsafe delete refused/);
        expect(client.execute).not.toHaveBeenCalled();
    });
});
