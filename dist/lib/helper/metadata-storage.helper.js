"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const constants_helper_1 = require("./constants.helper");
class MetadataStorageHelper {
    static classMetadatasMap = new WeakMap();
    static nameMetadatasMap = new Map();
    static getClassMetadataKey(className) {
        return `CassandraOrm_${className}`;
    }
    static mergeColumnMeta(prev, next, fallbackType) {
        if (!prev) {
            return {
                ...next,
                dbName: next.dbName || next.propertyName,
                type: next.type || fallbackType,
            };
        }
        const merged = { ...prev };
        for (const key of Object.keys(next)) {
            if (key === 'declarationOrder')
                continue;
            const value = next[key];
            if (key === 'dbName') {
                if (value) {
                    merged.dbName = value;
                }
            }
            else if (value !== undefined) {
                merged[key] = value;
            }
        }
        merged.dbName = merged.dbName || merged.propertyName;
        merged.type = merged.type || fallbackType;
        return merged;
    }
    static addColumMetadata(targetOrClassName, options, fallbackType) {
        const list = Array.isArray(options) ? options : [options];
        if (typeof targetOrClassName === 'function') {
            let metas = this.classMetadatasMap.get(targetOrClassName);
            if (!metas) {
                metas = [];
                this.classMetadatasMap.set(targetOrClassName, metas);
            }
            for (const item of list) {
                const existingIndex = metas.findIndex((m) => m.propertyName === item.propertyName);
                if (existingIndex >= 0) {
                    metas[existingIndex] = this.mergeColumnMeta(metas[existingIndex], item, fallbackType);
                }
                else {
                    metas.push(this.mergeColumnMeta(undefined, { ...item, declarationOrder: item.declarationOrder ?? metas.length }, fallbackType));
                }
            }
            this.syncNameMetadata(targetOrClassName.name, metas);
            return;
        }
        const key = this.getClassMetadataKey(targetOrClassName);
        let metas = this.nameMetadatasMap.get(key);
        if (!metas) {
            metas = [];
            this.nameMetadatasMap.set(key, metas);
        }
        for (const item of list) {
            const existingIndex = metas.findIndex((m) => m.propertyName === item.propertyName);
            if (existingIndex >= 0) {
                metas[existingIndex] = this.mergeColumnMeta(metas[existingIndex], item, fallbackType);
            }
            else {
                metas.push(this.mergeColumnMeta(undefined, { ...item, declarationOrder: item.declarationOrder ?? metas.length }, fallbackType));
            }
        }
    }
    static syncNameMetadata(className, metas) {
        if (!className) {
            return;
        }
        this.nameMetadatasMap.set(this.getClassMetadataKey(className), [...metas]);
    }
    static getColumMetadata(targetOrClassName, propertyName) {
        const metas = this.getColumMetadatasOfClass(targetOrClassName);
        if (!metas || metas.length === 0) {
            const label = typeof targetOrClassName === 'function' ? targetOrClassName.name : targetOrClassName;
            throw new Error(`There is no metadata for Entity: ${label}`);
        }
        return metas.find((m) => m.propertyName === propertyName);
    }
    static getColumMetadatasOfClass(targetOrClassName) {
        if (typeof targetOrClassName === 'function') {
            const chain = [];
            let current = targetOrClassName;
            while (current && current !== Function.prototype && current !== Object.prototype) {
                chain.unshift(current);
                current = Object.getPrototypeOf(current);
            }
            const merged = new Map();
            let order = 0;
            for (const ctor of chain) {
                const metas = this.classMetadatasMap.get(ctor);
                if (!metas)
                    continue;
                for (const meta of metas) {
                    if (!merged.has(meta.propertyName)) {
                        merged.set(meta.propertyName, {
                            ...meta,
                            declarationOrder: order++,
                        });
                    }
                    else {
                        const prev = merged.get(meta.propertyName);
                        merged.set(meta.propertyName, {
                            ...prev,
                            ...meta,
                            declarationOrder: prev.declarationOrder,
                        });
                    }
                }
            }
            if (merged.size > 0) {
                return Array.from(merged.values());
            }
            return this.nameMetadatasMap.get(this.getClassMetadataKey(targetOrClassName.name)) || [];
        }
        const key = this.getClassMetadataKey(targetOrClassName);
        return this.nameMetadatasMap.get(key) || [];
    }
    static getTableMetadata(Entity) {
        const stored = Reflect.getMetadata(constants_helper_1.ENTITY_TABLE_METADATA_KEY, Entity);
        if (stored) {
            return stored;
        }
        const keyspace = Reflect.getMetadata('keyspace', Entity);
        const table = Reflect.getMetadata('table', Entity);
        if (!keyspace || !table) {
            throw new Error(`Entity "${Entity?.name || String(Entity)}" is missing @Entity({ keyspace, table }) metadata.`);
        }
        return { keyspace, table };
    }
}
exports.default = MetadataStorageHelper;
//# sourceMappingURL=metadata-storage.helper.js.map