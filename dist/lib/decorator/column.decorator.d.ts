import { ClusteringOrderDirection, ColumnDecoratorOptions } from '../helper/types.helper';
export { ColumnDecoratorOptions };
export default function Column(options?: ColumnDecoratorOptions): PropertyDecorator;
export declare function PartitionKey(optionsOrOrder?: Omit<ColumnDecoratorOptions, 'partitionKey'> | number): PropertyDecorator;
export declare function ClusteringKey(optionsOrOrder?: Omit<ColumnDecoratorOptions, 'clusteringKey'> | number, order?: ClusteringOrderDirection): PropertyDecorator;
export declare function PrimaryKeyColumn(options?: Omit<ColumnDecoratorOptions, 'primary'>): PropertyDecorator;
