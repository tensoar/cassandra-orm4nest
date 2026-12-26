import { ClusteringOrderDirection, EntityConstructor, TableDecoratorOptions } from './types.helper';
import { ENTITY_TABLE_METADATA_KEY } from './constants.helper';

export interface ColumnMetadataOptions {
    /** 字段在数据库中的名称 */
    dbName: string;
    /** 对应到实体的属性名 */
    propertyName: string;
    /** 数据库 CQL 类型 */
    type?: string;
    /** 是否为 JSON 字符串（读写自动 JSON.stringify / JSON.parse） */
    isJsonStr?: boolean;
    /** 是否为主键 */
    primary?: boolean;
    /** 是否为分区键（数字表示复合分区键顺序） */
    partitionKey?: boolean | number;
    /** 是否为聚簇键（数字表示聚簇键顺序） */
    clusteringKey?: boolean | number;
    /** 聚簇键排序方向 */
    clusteringOrder?: ClusteringOrderDirection;
    /** 是否为 STATIC 列 */
    static?: boolean;
    /** 是否自动创建二级索引 */
    index?: boolean | string;
    /** 声明顺序（用于在仅使用 primary: true 时稳定推断主键顺序） */
    declarationOrder?: number;
    /** 转换函数：数据库值 -> 实体属性值 */
    toModel?: (columnValue: any) => any;
    /** 转换函数：实体属性值 -> 数据库值 */
    fromModel?: (propertyValue: any) => any;
}

export default class MetadataStorageHelper {
    // 使用 WeakMap 以类构造函数为键，避免同名类冲突以及打包压缩导致 className 失真
    private static readonly classMetadatasMap = new WeakMap<Function, ColumnMetadataOptions[]>();
    // 兼容历史通过 className 字符串读取的场景
    private static readonly nameMetadatasMap = new Map<string, ColumnMetadataOptions[]>();

    /**
     * 获取类在字符串 Map 中的 key（仅用于兼容旧接口）
     */
    static getClassMetadataKey(className: string): string {
        return `CassandraOrm_${className}`;
    }

    /**
     * 添加属性的元数据信息（推荐使用类构造函数作为第一个参数）
     */
    private static mergeColumnMeta(
        prev: ColumnMetadataOptions | undefined,
        next: ColumnMetadataOptions,
        fallbackType?: string,
    ): ColumnMetadataOptions {
        if (!prev) {
            return {
                ...next,
                dbName: next.dbName || next.propertyName,
                type: next.type || fallbackType,
            };
        }
        const merged: ColumnMetadataOptions = { ...prev };
        for (const key of Object.keys(next) as Array<keyof ColumnMetadataOptions>) {
            if (key === 'declarationOrder') continue;
            const value = next[key];
            if (key === 'dbName') {
                if (value) {
                    merged.dbName = value as string;
                }
            } else if (value !== undefined) {
                (merged as any)[key] = value;
            }
        }
        merged.dbName = merged.dbName || merged.propertyName;
        merged.type = merged.type || fallbackType;
        return merged;
    }

    public static addColumMetadata(
        targetOrClassName: Function | string,
        options: ColumnMetadataOptions | ColumnMetadataOptions[],
        fallbackType?: string,
    ): void {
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
                    metas[existingIndex] = this.mergeColumnMeta(
                        metas[existingIndex],
                        item,
                        fallbackType,
                    );
                } else {
                    metas.push(
                        this.mergeColumnMeta(
                            undefined,
                            { ...item, declarationOrder: item.declarationOrder ?? metas.length },
                            fallbackType,
                        ),
                    );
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
                metas[existingIndex] = this.mergeColumnMeta(
                    metas[existingIndex],
                    item,
                    fallbackType,
                );
            } else {
                metas.push(
                    this.mergeColumnMeta(
                        undefined,
                        { ...item, declarationOrder: item.declarationOrder ?? metas.length },
                        fallbackType,
                    ),
                );
            }
        }
    }

    private static syncNameMetadata(className: string, metas: ColumnMetadataOptions[]): void {
        if (!className) {
            return;
        }
        this.nameMetadatasMap.set(this.getClassMetadataKey(className), [...metas]);
    }

    /**
     * 获取单个属性的元数据
     */
    public static getColumMetadata(
        targetOrClassName: Function | string,
        propertyName: string,
    ): ColumnMetadataOptions | undefined {
        const metas = this.getColumMetadatasOfClass(targetOrClassName);
        if (!metas || metas.length === 0) {
            const label = typeof targetOrClassName === 'function' ? targetOrClassName.name : targetOrClassName;
            throw new Error(`There is no metadata for Entity: ${label}`);
        }
        return metas.find((m) => m.propertyName === propertyName);
    }

    /**
     * 获取类的所有属性元数据（支持继承链合并，子类同名属性覆盖父类）
     */
    public static getColumMetadatasOfClass(targetOrClassName: Function | string): ColumnMetadataOptions[] {
        if (typeof targetOrClassName === 'function') {
            const chain: Function[] = [];
            let current: any = targetOrClassName;
            while (current && current !== Function.prototype && current !== Object.prototype) {
                chain.unshift(current);
                current = Object.getPrototypeOf(current);
            }

            const merged = new Map<string, ColumnMetadataOptions>();
            let order = 0;
            for (const ctor of chain) {
                const metas = this.classMetadatasMap.get(ctor);
                if (!metas) continue;
                for (const meta of metas) {
                    if (!merged.has(meta.propertyName)) {
                        merged.set(meta.propertyName, {
                            ...meta,
                            declarationOrder: order++,
                        });
                    } else {
                        const prev = merged.get(meta.propertyName)!;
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

            // 回退兼容仅通过字符串注册的元数据
            return this.nameMetadatasMap.get(this.getClassMetadataKey(targetOrClassName.name)) || [];
        }

        const key = this.getClassMetadataKey(targetOrClassName);
        return this.nameMetadatasMap.get(key) || [];
    }

    /**
     * 获取实体的 @Entity 表配置元数据
     */
    public static getTableMetadata(Entity: EntityConstructor | Function): TableDecoratorOptions {
        const stored = Reflect.getMetadata(ENTITY_TABLE_METADATA_KEY, Entity) as TableDecoratorOptions | undefined;
        if (stored) {
            return stored;
        }
        const keyspace = Reflect.getMetadata('keyspace', Entity) as string | undefined;
        const table = Reflect.getMetadata('table', Entity) as string | undefined;
        if (!keyspace || !table) {
            throw new Error(`Entity "${Entity?.name || String(Entity)}" is missing @Entity({ keyspace, table }) metadata.`);
        }
        return { keyspace, table };
    }
}
