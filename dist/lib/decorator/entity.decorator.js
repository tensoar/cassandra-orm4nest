"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const constants_helper_1 = require("../helper/constants.helper");
function Entity(options) {
    return (target) => {
        Reflect.defineMetadata('keyspace', options.keyspace, target);
        Reflect.defineMetadata('table', options.table, target);
        Reflect.defineMetadata(constants_helper_1.ENTITY_TABLE_METADATA_KEY, options, target);
    };
}
exports.default = Entity;
//# sourceMappingURL=entity.decorator.js.map