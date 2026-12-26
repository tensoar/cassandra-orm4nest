import { Provider } from '@nestjs/common';
import { EntityConstructor, ModelColumnOptions } from './types.helper';
export declare class CassandraEntityRegistry {
    private readonly entities;
    register(entities: Array<EntityConstructor | Function>): void;
    getAll(): Array<EntityConstructor | Function>;
}
export declare function getMapperInjectName(Entity: EntityConstructor | Function): string;
export declare function buildMapperColumns(Entity: EntityConstructor | Function): Record<string, string | ModelColumnOptions>;
export declare function getMapperProviders(Entities: Array<EntityConstructor | Function>): Provider[];
