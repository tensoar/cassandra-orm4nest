declare module 'cassandra-driver/lib/mapping/query-generator' {
    export function getSelect(
        tableName: string,
        keyspace: string,
        propertiesInfo: Array<{ columnName: string; value: any }>,
        fieldsInfo: Array<{ columnName: string }>,
        orderBy: string[][],
        limit: number | null,
    ): string;

    export function selectParamsGetter(
        propertiesInfo: Array<{ columnName: string; value: any }>,
        limit: number | null,
    ): (doc: any, docInfo: any, mappingInfo: any) => any[];

    export function _getConditionWithOperators(
        propertiesInfo: Array<{ columnName: string; value: any }>,
    ): string;

    export function _deleteParamsGetter(
        primaryKeys: Set<string>,
        propertiesInfo: Array<{ columnName: string; value: any }>,
        when: any[] | { [key: string]: any },
    ): (doc: any, docInfo: any, mappingInfo: any) => any[];
}

declare module 'cassandra-driver/lib/mapping/doc-info-adapter' {
    export function getPropertiesInfo(
        keys: string[],
        docInfo: any,
        doc: any,
        mappingInfo: any,
    ): Array<{ columnName: string; value: any }>;
}
