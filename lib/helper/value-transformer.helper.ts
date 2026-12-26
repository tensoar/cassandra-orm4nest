import { types } from 'cassandra-driver';

export function safeJsonStringify(value: any): string | null | undefined {
    if (value === undefined || value === null) {
        return value;
    }
    if (typeof value === 'string') {
        return value;
    }
    return JSON.stringify(value);
}

export function safeJsonParse(value: any): any {
    if (value === undefined || value === null) {
        return value;
    }
    if (typeof value !== 'string') {
        return value;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    try {
        return JSON.parse(trimmed);
    } catch {
        return value;
    }
}

/**
 * design:type推断CQL类型
 */
export function inferCqlTypeFromDesignType(designType: any, isJsonStr?: boolean): string {
    if (isJsonStr) {
        return 'text';
    }
    if (!designType) {
        return 'text';
    }
    if (designType === String) return 'text';
    if (designType === Number) return 'double';
    if (designType === Boolean) return 'boolean';
    if (designType === Date) return 'timestamp';
    if (designType === Buffer) return 'blob';
    if (typeof BigInt !== 'undefined' && designType === BigInt) return 'bigint';

    // cassandra-driver 专用数据类型
    if (designType === types.Uuid) return 'uuid';
    if (designType === types.TimeUuid) return 'timeuuid';
    if (designType === types.Long) return 'bigint';
    if (designType === types.Integer) return 'varint';
    if (designType === types.BigDecimal) return 'decimal';
    if (designType === types.InetAddress) return 'inet';
    if (designType === types.LocalDate) return 'date';
    if (designType === types.LocalTime) return 'time';
    if (designType === types.Duration) return 'duration';

    // 复杂对象或数组无法从运行时反射出泛型元素类型，回退为 text
    return 'text';
}

/**
 * 归一化 CQL 类型字符串，用于比较实体定义类型与数据库现有列类型
 * 例如：varchar 与 text 在 Cassandra 中等价；忽略多余空格和大小写
 */
export function normalizeCqlType(cqlType: string): string {
    if (!cqlType) {
        return '';
    }
    const normalized = cqlType
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .replace(/\s*([<>,])\s*/g, '$1')
        .trim();
    return normalized.replace(/\bvarchar\b/g, 'text');
}

/**
 * 安全引用 CQL 标识符，防止保留字或特殊字符引发语法错误
 */
export function quoteIdentifier(identifier: string): string {
    const escaped = identifier.replace(/"/g, '""');
    return `"${escaped}"`;
}

/**
 * 将 JS 值格式化为 CQL 字面量（用于 replication / tableOptions）
 */
export function toCqlLiteral(value: any): string {
    if (typeof value === 'string') {
        return `'${value.replace(/'/g, "''")}'`;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const entries = Object.keys(value).map(
            (key) => `${toCqlLiteral(key)}: ${toCqlLiteral(value[key])}`,
        );
        return `{${entries.join(', ')}}`;
    }
    throw new Error(`Unsupported CQL literal value: ${String(value)}`);
}

/**
 * 格式化 Cassandra 元数据返回的数据类型对象为 CQL 字符串
 */
export function formatDriverColumnType(columnInfo: any): string {
    if (!columnInfo || !columnInfo.type) {
        return '';
    }
    const dataType = columnInfo.type;
    if (typeof dataType === 'string') {
        return dataType;
    }
    // cassandra-driver types.dataTypes 枚举 code 映射
    const code = dataType.code;
    const isFrozen = Boolean(dataType.options && dataType.options.frozen);
    let inner = '';
    switch (code) {
        case types.dataTypes.ascii:
            inner = 'ascii';
            break;
        case types.dataTypes.bigint:
            inner = 'bigint';
            break;
        case types.dataTypes.blob:
            inner = 'blob';
            break;
        case types.dataTypes.boolean:
            inner = 'boolean';
            break;
        case types.dataTypes.counter:
            inner = 'counter';
            break;
        case types.dataTypes.date:
            inner = 'date';
            break;
        case types.dataTypes.decimal:
            inner = 'decimal';
            break;
        case types.dataTypes.double:
            inner = 'double';
            break;
        case types.dataTypes.duration:
            inner = 'duration';
            break;
        case types.dataTypes.float:
            inner = 'float';
            break;
        case types.dataTypes.inet:
            inner = 'inet';
            break;
        case types.dataTypes.int:
            inner = 'int';
            break;
        case types.dataTypes.smallint:
            inner = 'smallint';
            break;
        case types.dataTypes.text:
        case types.dataTypes.varchar:
            inner = 'text';
            break;
        case types.dataTypes.time:
            inner = 'time';
            break;
        case types.dataTypes.timestamp:
            inner = 'timestamp';
            break;
        case types.dataTypes.timeuuid:
            inner = 'timeuuid';
            break;
        case types.dataTypes.tinyint:
            inner = 'tinyint';
            break;
        case types.dataTypes.uuid:
            inner = 'uuid';
            break;
        case types.dataTypes.varint:
            inner = 'varint';
            break;
        case types.dataTypes.list:
            inner = `list<${formatDriverColumnType({ type: dataType.info })}>`;
            break;
        case types.dataTypes.set:
            inner = `set<${formatDriverColumnType({ type: dataType.info })}>`;
            break;
        case types.dataTypes.map:
            inner = `map<${formatDriverColumnType({ type: dataType.info[0] })}, ${formatDriverColumnType({ type: dataType.info[1] })}>`;
            break;
        case types.dataTypes.tuple:
            inner = `tuple<${(dataType.info || []).map((t: any) => formatDriverColumnType({ type: t })).join(', ')}>`;
            break;
        case types.dataTypes.udt:
            inner = dataType.info && dataType.info.name ? dataType.info.name : 'udt';
            break;
        default:
            inner = typeof dataType.info === 'string' ? dataType.info : '';
            break;
    }
    return isFrozen && inner ? `frozen<${inner}>` : inner;
}
