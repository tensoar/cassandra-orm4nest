import { Injectable } from '@nestjs/common';
import { Client, mapping } from 'cassandra-driver';
import { BaseService, InjectClient, InjectMapper } from '../../../lib';
import { Device } from './device.entity';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';

const q = mapping.q;

@Injectable()
export class DeviceService extends BaseService<Device> {
    constructor(
        @InjectMapper(Device) mapper: mapping.Mapper,
        @InjectClient() client: Client,
    ) {
        super(client, mapper, Device);
    }

    /**
     * 自定义原生 CQL 映射示例：仅凭分区键删除该设备的所有时间线记录
     */
    private readonly execDeleteBySerialNumber = this.mapCqlAsExecution(
        'DELETE FROM wt_test.device WHERE serial_number = :serial_number',
    );

    async createDevice(dto: CreateDeviceDto): Promise<Device> {
        const entity = new Device();
        entity.serialNumber = dto.serialNumber;
        entity.createTime = dto.createTime ? new Date(dto.createTime) : new Date();
        entity.version = dto.version;
        entity.isOnline = dto.isOnline ?? false;
        entity.metadata = dto.metadata ?? null;

        await this.saveOne(entity);
        return entity;
    }

    async createDevicesBatch(dtos: CreateDeviceDto[], chunkSize = 50): Promise<Device[]> {
        const entities = dtos.map((dto) => {
            const entity = new Device();
            entity.serialNumber = dto.serialNumber;
            entity.createTime = dto.createTime ? new Date(dto.createTime) : new Date();
            entity.version = dto.version;
            entity.isOnline = dto.isOnline ?? false;
            entity.metadata = dto.metadata ?? null;
            return entity;
        });

        await this.saveMany(entities, undefined, { chunkSize });
        return entities;
    }

    async findBySerialNumber(serialNumber: string, since?: Date): Promise<Device[]> {
        if (since) {
            return this.findRealMany({
                serialNumber,
                createTime: q.gte(since),
            });
        }
        return this.findRealMany({ serialNumber });
    }

    async findLatest(serialNumber: string): Promise<Device | null> {
        return this.findOne({ serialNumber });
    }

    async updateDevice(serialNumber: string, dto: UpdateDeviceDto): Promise<void> {
        const patch: Partial<Device> = {
            serialNumber,
            createTime: new Date(dto.createTime),
        };
        const fields: Array<keyof Device> = ['serialNumber', 'createTime'];

        if (dto.version !== undefined) {
            patch.version = dto.version;
            fields.push('version');
        }
        if (dto.isOnline !== undefined) {
            patch.isOnline = dto.isOnline;
            fields.push('isOnline');
        }
        if (dto.metadata !== undefined) {
            patch.metadata = dto.metadata;
            fields.push('metadata');
        }

        await this.update(patch, { fields });
    }

    async deleteAllBySerialNumber(serialNumber: string): Promise<void> {
        await this.execDeleteBySerialNumber({ serialNumber });
    }

    async deleteByCondition(serialNumber: string): Promise<void> {
        await this.delete({ serialNumber });
    }
}
