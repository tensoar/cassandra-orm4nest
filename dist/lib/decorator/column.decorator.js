"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrimaryKeyColumn = exports.ClusteringKey = exports.PartitionKey = void 0;
const metadata_storage_helper_1 = require("../helper/metadata-storage.helper");
const value_transformer_helper_1 = require("../helper/value-transformer.helper");
function Column(options) {
    return (target, key) => {
        const propertyName = String(key);
        const designType = Reflect.getMetadata('design:type', target, propertyName);
        const hasExplicitJson = options?.isJsonStr !== undefined;
        const isJsonStr = hasExplicitJson ? Boolean(options?.isJsonStr) : undefined;
        const inferredType = options?.type || (0, value_transformer_helper_1.inferCqlTypeFromDesignType)(designType, isJsonStr);
        metadata_storage_helper_1.default.addColumMetadata(target.constructor, {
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
        }, inferredType);
    };
}
exports.default = Column;
function PartitionKey(optionsOrOrder) {
    const options = typeof optionsOrOrder === 'number'
        ? { partitionKey: optionsOrOrder }
        : { ...(optionsOrOrder || {}), partitionKey: true };
    return Column(options);
}
exports.PartitionKey = PartitionKey;
function ClusteringKey(optionsOrOrder, order) {
    const options = typeof optionsOrOrder === 'number'
        ? { clusteringKey: optionsOrOrder, clusteringOrder: order }
        : { ...(optionsOrOrder || {}), clusteringKey: true };
    return Column(options);
}
exports.ClusteringKey = ClusteringKey;
function PrimaryKeyColumn(options) {
    return Column({ ...(options || {}), primary: true });
}
exports.PrimaryKeyColumn = PrimaryKeyColumn;
//# sourceMappingURL=column.decorator.js.map