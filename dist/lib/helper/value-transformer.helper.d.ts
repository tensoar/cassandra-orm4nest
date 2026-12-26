export declare function safeJsonStringify(value: any): string | null | undefined;
export declare function safeJsonParse(value: any): any;
export declare function inferCqlTypeFromDesignType(designType: any, isJsonStr?: boolean): string;
export declare function normalizeCqlType(cqlType: string): string;
export declare function quoteIdentifier(identifier: string): string;
export declare function toCqlLiteral(value: any): string;
export declare function formatDriverColumnType(columnInfo: any): string;
