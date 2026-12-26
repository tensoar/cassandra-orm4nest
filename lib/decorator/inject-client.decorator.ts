import { Inject } from '@nestjs/common';
import { CASSANDRA_CLIENT_PROVIDER_NAME } from '../helper/constants.helper';

export default function InjectClient() {
    return Inject(CASSANDRA_CLIENT_PROVIDER_NAME);
}
