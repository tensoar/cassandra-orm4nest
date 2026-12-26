import { ClusteringOrderDirection, EntityConstructor, TableDecoratorOptions } from './types.helper';
export interface ColumnMetadataOptions {
    dbName: string;
    propertyName: string;
    type?: string;
    isJsonStr?: boolean;
    primary?: boolean;
    partitionKey?: boolean | number;
    clusteringKey?: boolean | number;
    clusteringOrder?: ClusteringOrderDirection;
    static?: boolean;
    index?: boolean | string;
    declarationOrder?: number;
    toModel?: (columnValue: any) => any;
    fromModel?: (propertyValue: any) => any;
}
export default class MetadataStorageHelper {
    private static readonly classMetadatasMap;
    private static readonly nameMetadatasMap;
    static getClassMetadataKey(className: string): string;
    private static mergeColumnMeta;
    static addColumMetadata(targetOrClassName: Function | string, options: ColumnMetadataOptions | ColumnMetadataOptions[], fallbackType?: string): void;
    private static syncNameMetadata;
    static getColumMetadata(targetOrClassName: Function | string, propertyName: string): ColumnMetadataOptions | undefined;
    static getColumMetadatasOfClass(targetOrClassName: Function | string): ColumnMetadataOptions[];
    static getTableMetadata(Entity: EntityConstructor | Function): TableDecoratorOptions;
}
