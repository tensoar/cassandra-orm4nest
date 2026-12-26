import MetadataStorageHelper from '../helper/metadata-storage.helper';
import { ClusteringOrderDirection, ColumnDecoratorOptions } from '../helper/types.helper';
import { inferCqlTypeFromDesignType } from '../helper/value-transformer.helper';

export { ColumnDecoratorOptions };

/**
 * 声明实体属性与 Cassandra 表列的映射关系
 */
export default function Column(options?: ColumnDecoratorOptions): PropertyDecorator {
    return (target: object, key: string | symbol) => {
        const propertyName = String(key);
        const designType = Reflect.getMetadata('design:type', target, propertyName);
        const hasExplicitJson = options?.isJsonStr !== undefined;
        const isJsonStr = hasExplicitJson ? Boolean(options?.isJsonStr) : undefined;
        const inferredType = options?.type || inferCqlTypeFromDesignType(designType, isJsonStr);

        MetadataStorageHelper.addColumMetadata(
            target.constructor,
            {
                propertyName,
                dbName: options?.name || '',
                type: options?.type,
                isJsonStr,
                primary: options?.primary,
                partitionKey: options?.partitionKey,
                clusteringKey: options?.clusteringKey,
                clusteringOrder: options?.clusteringOrder,
                static: options?.static,
                index: options?.index,
                toModel: options?.toModel || undefined,
                fromModel: options?.fromModel || undefined,
            },
            inferredType,
        );
    };
}


/**
 * 声明分区键列
 */
export function PartitionKey(
    optionsOrOrder?: Omit<ColumnDecoratorOptions, 'partitionKey'> | number,
): PropertyDecorator {
    const options: ColumnDecoratorOptions =
        typeof optionsOrOrder === 'number'
            ? { partitionKey: optionsOrOrder }
            : { ...(optionsOrOrder || {}), partitionKey: true };
    return Column(options);
}

/**
 * 声明聚簇键列
 */
export function ClusteringKey(
    optionsOrOrder?: Omit<ColumnDecoratorOptions, 'clusteringKey'> | number,
    order?: ClusteringOrderDirection,
): PropertyDecorator {
    const options: ColumnDecoratorOptions =
        typeof optionsOrOrder === 'number'
            ? { clusteringKey: optionsOrOrder, clusteringOrder: order }
            : { ...(optionsOrOrder || {}), clusteringKey: true };
    return Column(options);
}

/**
 * 声明主键列（首个为分区键，其余按声明顺序为聚簇键）
 */
export function PrimaryKeyColumn(
    options?: Omit<ColumnDecoratorOptions, 'primary'>,
): PropertyDecorator {
    return Column({ ...(options || {}), primary: true });
}
