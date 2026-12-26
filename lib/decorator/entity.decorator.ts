import { ENTITY_TABLE_METADATA_KEY } from '../helper/constants.helper';
import { TableDecoratorOptions } from '../helper/types.helper';

export { TableDecoratorOptions };

/**
 * 声明实体对应的 Cassandra 表
 */
export default function Entity(options: TableDecoratorOptions): ClassDecorator {
    return (target) => {
        Reflect.defineMetadata('keyspace', options.keyspace, target);
        Reflect.defineMetadata('table', options.table, target);
        Reflect.defineMetadata(ENTITY_TABLE_METADATA_KEY, options, target);
    };
}
