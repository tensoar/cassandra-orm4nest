import { DeviceMetadata } from '../device.entity';

export interface CreateDeviceDto {
    serialNumber: string;
    version: string;
    isOnline?: boolean;
    createTime?: Date | string;
    metadata?: DeviceMetadata | null;
}

export interface UpdateDeviceDto {
    createTime: Date | string;
    version?: string;
    isOnline?: boolean;
    metadata?: DeviceMetadata | null;
}
