"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatDriverColumnType = exports.toCqlLiteral = exports.quoteIdentifier = exports.normalizeCqlType = exports.inferCqlTypeFromDesignType = exports.safeJsonParse = exports.safeJsonStringify = void 0;
const cassandra_driver_1 = require("cassandra-driver");
function safeJsonStringify(value) {
    if (value === undefined || value === null) {
        return value;
    }
    if (typeof value === 'string') {
        return value;
    }
    return JSON.stringify(value);
}
exports.safeJsonStringify = safeJsonStringify;
function safeJsonParse(value) {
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
    }
    catch {
        return value;
    }
}
exports.safeJsonParse = safeJsonParse;
function inferCqlTypeFromDesignType(designType, isJsonStr) {
    if (isJsonStr) {
        return 'text';
    }
    if (!designType) {
        return 'text';
    }
    if (designType === String)
        return 'text';
    if (designType === Number)
        return 'double';
    if (designType === Boolean)
        return 'boolean';
    if (designType === Date)
        return 'timestamp';
    if (designType === Buffer)
        return 'blob';
    if (typeof BigInt !== 'undefined' && designType === BigInt)
        return 'bigint';
    if (designType === cassandra_driver_1.types.Uuid)
        return 'uuid';
    if (designType === cassandra_driver_1.types.TimeUuid)
        return 'timeuuid';
    if (designType === cassandra_driver_1.types.Long)
        return 'bigint';
    if (designType === cassandra_driver_1.types.Integer)
        return 'varint';
    if (designType === cassandra_driver_1.types.BigDecimal)
        return 'decimal';
    if (designType === cassandra_driver_1.types.InetAddress)
        return 'inet';
    if (designType === cassandra_driver_1.types.LocalDate)
        return 'date';
    if (designType === cassandra_driver_1.types.LocalTime)
        return 'time';
    if (designType === cassandra_driver_1.types.Duration)
        return 'duration';
    return 'text';
}
exports.inferCqlTypeFromDesignType = inferCqlTypeFromDesignType;
function normalizeCqlType(cqlType) {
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
exports.normalizeCqlType = normalizeCqlType;
function quoteIdentifier(identifier) {
    const escaped = identifier.replace(/"/g, '""');
    return `"${escaped}"`;
}
exports.quoteIdentifier = quoteIdentifier;
function toCqlLiteral(value) {
    if (typeof value === 'string') {
        return `'${value.replace(/'/g, "''")}'`;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const entries = Object.keys(value).map((key) => `${toCqlLiteral(key)}: ${toCqlLiteral(value[key])}`);
        return `{${entries.join(', ')}}`;
    }
    throw new Error(`Unsupported CQL literal value: ${String(value)}`);
}
exports.toCqlLiteral = toCqlLiteral;
function formatDriverColumnType(columnInfo) {
    if (!columnInfo || !columnInfo.type) {
        return '';
    }
    const dataType = columnInfo.type;
    if (typeof dataType === 'string') {
        return dataType;
    }
    const code = dataType.code;
    const isFrozen = Boolean(dataType.options && dataType.options.frozen);
    let inner = '';
    switch (code) {
        case cassandra_driver_1.types.dataTypes.ascii:
            inner = 'ascii';
            break;
        case cassandra_driver_1.types.dataTypes.bigint:
            inner = 'bigint';
            break;
        case cassandra_driver_1.types.dataTypes.blob:
            inner = 'blob';
            break;
        case cassandra_driver_1.types.dataTypes.boolean:
            inner = 'boolean';
            break;
        case cassandra_driver_1.types.dataTypes.counter:
            inner = 'counter';
            break;
        case cassandra_driver_1.types.dataTypes.date:
            inner = 'date';
            break;
        case cassandra_driver_1.types.dataTypes.decimal:
            inner = 'decimal';
            break;
        case cassandra_driver_1.types.dataTypes.double:
            inner = 'double';
            break;
        case cassandra_driver_1.types.dataTypes.duration:
            inner = 'duration';
            break;
        case cassandra_driver_1.types.dataTypes.float:
            inner = 'float';
            break;
        case cassandra_driver_1.types.dataTypes.inet:
            inner = 'inet';
            break;
        case cassandra_driver_1.types.dataTypes.int:
            inner = 'int';
            break;
        case cassandra_driver_1.types.dataTypes.smallint:
            inner = 'smallint';
            break;
        case cassandra_driver_1.types.dataTypes.text:
        case cassandra_driver_1.types.dataTypes.varchar:
            inner = 'text';
            break;
        case cassandra_driver_1.types.dataTypes.time:
            inner = 'time';
            break;
        case cassandra_driver_1.types.dataTypes.timestamp:
            inner = 'timestamp';
            break;
        case cassandra_driver_1.types.dataTypes.timeuuid:
            inner = 'timeuuid';
            break;
        case cassandra_driver_1.types.dataTypes.tinyint:
            inner = 'tinyint';
            break;
        case cassandra_driver_1.types.dataTypes.uuid:
            inner = 'uuid';
            break;
        case cassandra_driver_1.types.dataTypes.varint:
            inner = 'varint';
            break;
        case cassandra_driver_1.types.dataTypes.list:
            inner = `list<${formatDriverColumnType({ type: dataType.info })}>`;
            break;
        case cassandra_driver_1.types.dataTypes.set:
            inner = `set<${formatDriverColumnType({ type: dataType.info })}>`;
            break;
        case cassandra_driver_1.types.dataTypes.map:
            inner = `map<${formatDriverColumnType({ type: dataType.info[0] })}, ${formatDriverColumnType({ type: dataType.info[1] })}>`;
            break;
        case cassandra_driver_1.types.dataTypes.tuple:
            inner = `tuple<${(dataType.info || []).map((t) => formatDriverColumnType({ type: t })).join(', ')}>`;
            break;
        case cassandra_driver_1.types.dataTypes.udt:
            inner = dataType.info && dataType.info.name ? dataType.info.name : 'udt';
            break;
        default:
            inner = typeof dataType.info === 'string' ? dataType.info : '';
            break;
    }
    return isFrozen && inner ? `frozen<${inner}>` : inner;
}
exports.formatDriverColumnType = formatDriverColumnType;
//# sourceMappingURL=value-transformer.helper.js.map