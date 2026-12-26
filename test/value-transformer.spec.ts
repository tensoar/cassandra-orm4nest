import { types } from 'cassandra-driver';
import {
    formatDriverColumnType,
    inferCqlTypeFromDesignType,
    normalizeCqlType,
    quoteIdentifier,
    safeJsonParse,
    safeJsonStringify,
    toCqlLiteral,
} from '../lib/helper/value-transformer.helper';

describe('value-transformer.helper', () => {
    describe('safeJsonStringify', () => {
        it('preserves null and undefined', () => {
            expect(safeJsonStringify(null)).toBeNull();
            expect(safeJsonStringify(undefined)).toBeUndefined();
        });

        it('returns existing strings without double-escaping', () => {
            const raw = '{"a":1}';
            expect(safeJsonStringify(raw)).toBe(raw);
        });

        it('serializes objects and arrays', () => {
            expect(safeJsonStringify({ a: 1, b: [true, 'x'] })).toBe('{"a":1,"b":[true,"x"]}');
        });
    });

    describe('safeJsonParse', () => {
        it('preserves null and undefined', () => {
            expect(safeJsonParse(null)).toBeNull();
            expect(safeJsonParse(undefined)).toBeUndefined();
        });

        it('returns null for empty or whitespace strings', () => {
            expect(safeJsonParse('')).toBeNull();
            expect(safeJsonParse('   ')).toBeNull();
        });

        it('parses valid JSON strings and returns objects as-is', () => {
            expect(safeJsonParse('{"k":"v"}')).toEqual({ k: 'v' });
            const obj = { already: true };
            expect(safeJsonParse(obj)).toBe(obj);
        });

        it('falls back to raw string on invalid JSON instead of throwing', () => {
            expect(safeJsonParse('not-json')).toBe('not-json');
        });
    });

    describe('inferCqlTypeFromDesignType', () => {
        it('forces text when isJsonStr is true', () => {
            expect(inferCqlTypeFromDesignType(Object, true)).toBe('text');
        });

        it('infers primitive and cassandra-driver types', () => {
            expect(inferCqlTypeFromDesignType(String)).toBe('text');
            expect(inferCqlTypeFromDesignType(Number)).toBe('double');
            expect(inferCqlTypeFromDesignType(Boolean)).toBe('boolean');
            expect(inferCqlTypeFromDesignType(Date)).toBe('timestamp');
            expect(inferCqlTypeFromDesignType(Buffer)).toBe('blob');
            expect(inferCqlTypeFromDesignType(types.Uuid)).toBe('uuid');
            expect(inferCqlTypeFromDesignType(types.TimeUuid)).toBe('timeuuid');
            expect(inferCqlTypeFromDesignType(types.Long)).toBe('bigint');
        });

        it('defaults to text when designType is missing', () => {
            expect(inferCqlTypeFromDesignType(undefined)).toBe('text');
        });
    });

    describe('normalizeCqlType', () => {
        it('treats varchar as equivalent to text and ignores case/spacing', () => {
            expect(normalizeCqlType('VARCHAR')).toBe('text');
            expect(normalizeCqlType('Map< varchar , LIST<Text> >')).toBe('map<text,list<text>>');
        });
    });

    describe('quoteIdentifier', () => {
        it('wraps identifiers in double quotes and escapes inner quotes', () => {
            expect(quoteIdentifier('serial_number')).toBe('"serial_number"');
            expect(quoteIdentifier('a"b')).toBe('"a""b"');
        });
    });

    describe('toCqlLiteral', () => {
        it('formats strings, numbers, booleans, and nested objects', () => {
            expect(toCqlLiteral("o'clock")).toBe("'o''clock'");
            expect(toCqlLiteral(42)).toBe('42');
            expect(toCqlLiteral(true)).toBe('true');
            expect(toCqlLiteral({ class: 'SimpleStrategy', replication_factor: 1 })).toBe(
                "{'class': 'SimpleStrategy', 'replication_factor': 1}",
            );
        });

        it('throws on unsupported literal values', () => {
            expect(() => toCqlLiteral(['a'])).toThrow(/Unsupported CQL literal/);
        });
    });

    describe('formatDriverColumnType', () => {
        it('formats primitive, collection, and frozen column types', () => {
            expect(formatDriverColumnType({ type: { code: types.dataTypes.varchar } })).toBe('text');
            expect(formatDriverColumnType({ type: { code: types.dataTypes.timestamp } })).toBe(
                'timestamp',
            );
            expect(
                formatDriverColumnType({
                    type: {
                        code: types.dataTypes.list,
                        info: { code: types.dataTypes.text },
                        options: { frozen: true },
                    },
                }),
            ).toBe('frozen<list<text>>');
            expect(
                formatDriverColumnType({
                    type: {
                        code: types.dataTypes.map,
                        info: [
                            { code: types.dataTypes.text },
                            { code: types.dataTypes.int },
                        ],
                    },
                }),
            ).toBe('map<text, int>');
        });
    });
});
