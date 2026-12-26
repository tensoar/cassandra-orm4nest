import { EntityConstructor } from '../helper/types.helper';
export default function InjectMapper(Entity: EntityConstructor | Function): PropertyDecorator & ParameterDecorator;
