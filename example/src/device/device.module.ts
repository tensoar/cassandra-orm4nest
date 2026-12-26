import { Module } from '@nestjs/common';
import { CassandraOrmModule } from '../../../lib';
import { DeviceController } from './device.controller';
import { Device } from './device.entity';
import { DeviceService } from './device.service';

@Module({
    imports: [CassandraOrmModule.forFeature([Device])],
    controllers: [DeviceController],
    providers: [DeviceService],
    exports: [DeviceService],
})
export class DeviceModule {}
