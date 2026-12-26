import { Inject } from '@nestjs/common';
import { getMapperInjectName } from '../helper/providers.helper';
import { EntityConstructor } from '../helper/types.helper';

export default function InjectMapper(Entity: EntityConstructor | Function) {
    return Inject(getMapperInjectName(Entity));
}
