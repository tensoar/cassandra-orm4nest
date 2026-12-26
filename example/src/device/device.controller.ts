import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Patch,
    Post,
    Query,
} from '@nestjs/common';
import { strict as assert } from 'assert';
import { Device } from './device.entity';
import { DeviceService } from './device.service';
import { CreateDeviceDto, UpdateDeviceDto } from './dto/device.dto';

@Controller('devices')
export class DeviceController {
    constructor(private readonly deviceService: DeviceService) {}

    @Post()
    async create(@Body() dto: CreateDeviceDto): Promise<Device> {
        return this.deviceService.createDevice(dto);
    }

    @Post('batch')
    async createBatch(@Body() dtos: CreateDeviceDto[]): Promise<{ count: number; items: Device[] }> {
        const items = await this.deviceService.createDevicesBatch(dtos);
        return { count: items.length, items };
    }

    @Get()
    async findAll(): Promise<Device[]> {
        return this.deviceService.findRealAll();
    }

    @Get(':serialNumber')
    async findBySerialNumber(
        @Param('serialNumber') serialNumber: string,
        @Query('since') since?: string,
    ): Promise<Device[]> {
        console.log(serialNumber, since);
        const sinceDate = since ? new Date(since) : undefined;
        return this.deviceService.findBySerialNumber(serialNumber, sinceDate);
    }

    @Get(':serialNumber/latest')
    async findLatest(@Param('serialNumber') serialNumber: string): Promise<Device | null> {
        return this.deviceService.findLatest(serialNumber);
    }

    @Patch(':serialNumber')
    async update(
        @Param('serialNumber') serialNumber: string,
        @Body() dto: UpdateDeviceDto,
    ): Promise<{ updated: boolean }> {
        await this.deviceService.updateDevice(serialNumber, dto);
        return { updated: true };
    }

    @Delete(':serialNumber')
    async remove(@Param('serialNumber') serialNumber: string): Promise<{ deleted: boolean }> {
        await this.deviceService.deleteAllBySerialNumber(serialNumber);
        return { deleted: true };
    }

    /**
     * 一键端到端演示接口：按顺序验证 CRUD、JSON 转换、批量写入、流式查询与删除
     */
    @Get('demo/run')
    async runDemo(): Promise<{ status: string; steps: string[] }> {
        const now = new Date();
        const steps: string[] = [];

        const created = await this.deviceService.createDevicesBatch([
            {
                serialNumber: 'demo-dev-1',
                createTime: now,
                version: 'v1.0.0',
                isOnline: false,
                metadata: { region: 'ap-northeast-2', tags: ['sensor', 'edge'] },
            },
            {
                serialNumber: 'demo-dev-2',
                createTime: now,
                version: 'v1.0.0',
                isOnline: true,
                metadata: { region: 'us-west-2', firmware: '2026.1' },
            },
        ]);
        assert.strictEqual(created.length, 2, 'batch insert should return 2 devices');
        steps.push('saveMany');

        const dev1List = await this.deviceService.findBySerialNumber('demo-dev-1');
        assert.strictEqual(dev1List.length, 1, 'should find demo-dev-1');
        assert.deepStrictEqual(dev1List[0].metadata?.tags, ['sensor', 'edge'], 'JSON metadata should deserialize');
        steps.push('findRealMany + isJsonStr');

        await this.deviceService.updateDevice('demo-dev-2', {
            createTime: now,
            version: 'v2.0.0',
        });
        const latest2 = await this.deviceService.findLatest('demo-dev-2');
        assert.ok(latest2 && latest2.version === 'v2.0.0' && latest2.isOnline === true, 'partial update should preserve isOnline');
        steps.push('update + findOne');

        await this.deviceService.deleteAllBySerialNumber('demo-dev-1');
        await this.deviceService.deleteByCondition('demo-dev-2');
        const remaining1 = await this.deviceService.findBySerialNumber('demo-dev-1');
        const remaining2 = await this.deviceService.findBySerialNumber('demo-dev-2');
        assert.strictEqual(remaining1.length, 0, 'demo-dev-1 should be deleted');
        assert.strictEqual(remaining2.length, 0, 'demo-dev-2 should be deleted');
        steps.push('mapCqlAsExecution + delete');

        return { status: 'ok', steps };
    }
}
