# cassandra-orm4nest

[![NPM version](https://img.shields.io/npm/v/cassandra-orm4nest.svg?style=flat)](https://www.npmjs.com/package/cassandra-orm4nest)
[![NPM monthly downloads](https://img.shields.io/npm/dm/cassandra-orm4nest.svg?style=flat)](https://npmjs.org/package/cassandra-orm4nest)
[![NPM total downloads](https://img.shields.io/npm/dt/cassandra-orm4nest.svg?style=flat)](https://npmjs.org/package/cassandra-orm4nest)

基于`cassandra-driver`的NestJS Cassandra ORM封装，提供装饰器实体映射、模块化依赖注入、常用 CRUD 基类及运行时表结构自动同步能力。

## 安装

```bash
npm install cassandra-orm4nest cassandra-driver reflect-metadata --save
```

或使用 yarn：

```bash
yarn add cassandra-orm4nest cassandra-driver reflect-metadata
```

### 环境要求

在 `tsconfig.json` 中需启用装饰器元数据：

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

并在应用入口文件顶部引入 `reflect-metadata`：

```ts
import 'reflect-metadata';
```

## 快速开始

### 1. 定义实体

```ts
import {
  ClusteringKey,
  Column,
  Entity,
  PartitionKey,
} from 'cassandra-orm4nest';

export interface DeviceMetadata {
  region?: string;
  firmware?: string;
  tags?: string[];
}

@Entity({
  keyspace: 'test_keyspace',
  table: 'device',
  replication: {
    class: 'SimpleStrategy',
    replication_factor: 1,
  },
})
export class Device {
  @PartitionKey({ name: 'serial_number', type: 'varchar' })
  serialNumber: string;

  @ClusteringKey(0, 'DESC')
  @Column({ name: 'create_time', type: 'timestamp' })
  createTime: Date;

  @Column({ type: 'varchar', index: true })
  version: string;

  @Column({ name: 'is_online', type: 'boolean' })
  isOnline: boolean;

  @Column({ name: 'metadata', isJsonStr: true })
  metadata?: DeviceMetadata | null;
}
```

### 2. 配置根模块

```ts
import { Module } from '@nestjs/common';
import { auth } from 'cassandra-driver';
import { CassandraOrmModule } from 'cassandra-orm4nest';
import { DeviceModule } from './device/device.module';

@Module({
  imports: [
    CassandraOrmModule.forRoot({
      contactPoints: ['127.0.0.1'],
      localDataCenter: 'datacenter1',
      authProvider: new auth.PlainTextAuthProvider('username', 'password'),
      schema: {
        synchronize: true,
        createKeyspaceIfNotExists: true,
      },
    }),
    DeviceModule,
  ],
})
export class AppModule {}
```

### 3. 注册特性模块

```ts
import { Module } from '@nestjs/common';
import { CassandraOrmModule } from 'cassandra-orm4nest';
import { Device } from './device.entity';
import { DeviceService } from './device.service';
import { DeviceController } from './device.controller';

@Module({
  imports: [CassandraOrmModule.forFeature([Device])],
  controllers: [DeviceController],
  providers: [DeviceService],
  exports: [DeviceService],
})
export class DeviceModule {}
```

### 4. 编写 Service

```ts
import { Injectable } from '@nestjs/common';
import { Client, mapping } from 'cassandra-driver';
import { BaseService, InjectClient, InjectMapper } from 'cassandra-orm4nest';
import { Device } from './device.entity';

@Injectable()
export class DeviceService extends BaseService<Device> {
  constructor(
    @InjectMapper(Device) mapper: mapping.Mapper,
    @InjectClient() client: Client,
  ) {
    super(client, mapper, Device);
  }
}
```

> 可以通过mapCqlAsExecution来扩展原始SQL语句为函数执行,如：

  ```ts
  private readonly execDeleteBySerialNumber = this.mapCqlAsExecution(
    'DELETE FROM test_keyspace.device WHERE serial_number = :serial_number',
  );

  async deleteBySerialNumber(serialNumber: string) {
    return this.execDeleteBySerialNumber({ serialNumber });
  }
  ```

### 5. `Controller`中使用

```typescript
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
        const sinceDate = since ? new Date(since) : undefined;
        return this.deviceService.findBySerialNumber(serialNumber, sinceDate);
    }
}
```

## 模块 API

### `CassandraOrmModule.forRoot(options)`

同步配置`Cassandra`连接与`ORM`行为。`options`继承自`cassandra-driver`的`DseClientOptions`，扩展了以下字段：

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `contactPoints` | `string[]` | 是 | \- | Cassandra 节点地址列表 |
| `localDataCenter` | `string` | 是 | \- | 本地数据中心名称 |
| `authProvider` | `auth.AuthProvider` | 否 | \- | 认证提供者（如 `PlainTextAuthProvider`） |
| `keyspace` | `string` | 否 | \- | 默认连接的 keyspace |
| `schema` | `CassandraSchemaOptions` | 否 | `{}` | 自动表结构同步配置 |
| `ignoreConnectError` | `boolean` | 否 | `false` | 连接失败时是否忽略异常并继续启动应用 |

其余连接参数（如 `pooling`、`socketOptions`、`sslOptions`、`protocolOptions` 等）均与`cassandra-driver`官方`ClientOptions`一致。

### `CassandraOrmModule.forRootAsync(asyncOptions)`

异步配置连接选项，可结合`@nestjs/config`等模块动态读取配置：

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `imports` | `ModuleMetadata['imports']` | 否 | 需要导入的依赖模块（如 `ConfigModule`） |
| `useFactory` | `(...args: any[]) => Promise<CassandraOrmOptions> \| CassandraOrmOptions` | 否 | 工厂函数返回配置对象 |
| `inject` | `any[]` | 否 | 注入到 `useFactory` 的依赖列表 |
| `useClass` | `Type<CassandraOrmOptionsFactory>` | 否 | 实现 `createCassandraOrmOptions()` 的配置类 |
| `useExisting` | `Type<CassandraOrmOptionsFactory>` | 否 | 复用已注册的配置工厂 Provider |

```ts
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { auth } from 'cassandra-driver';
import { CassandraOrmModule } from 'cassandra-orm4nest';

@Module({
  imports: [
    ConfigModule.forRoot(),
    CassandraOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        contactPoints: config.get<string>('CASSANDRA_HOST', '127.0.0.1').split(','),
        localDataCenter: config.get<string>('CASSANDRA_DC', 'datacenter1'),
        authProvider: new auth.PlainTextAuthProvider(
          config.get<string>('CASSANDRA_USER', ''),
          config.get<string>('CASSANDRA_PASS', ''),
        ),
        schema: {
          synchronize: config.get<string>('NODE_ENV') !== 'production',
        },
      }),
    }),
  ],
})
export class AppModule {}
```

### `CassandraOrmModule.forFeature(entities)`

注册实体类数组，为每个实体自动生成对应的`mapping.Mapper` `Provider`（可通过`@InjectMapper(Entity)`注入），并将实体注册至全局注册表，在模块初始化时按`schema`配置自动执行表结构同步。

### `CassandraSchemaOptions`

| 字段 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `synchronize` | `boolean` | `false` | 启动时是否自动同步表结构（创建 keyspace、建表、补列、创建索引） |
| `createKeyspaceIfNotExists` | `boolean` | `true` | `synchronize` 为 `true` 时，若 keyspace 不存在是否自动创建 |
| `defaultReplication` | `Record<string, string \| number>` | `{ class: 'SimpleStrategy', replication_factor: 1 }` | 自动创建 keyspace 时的默认复制策略 |
| `allowDropColumns` | `boolean` | `false` | 是否允许删除数据库中存在但实体已移除的非主键列 |
| `allowAlterColumnType` | `boolean` | `false` | 是否允许对非主键列执行 `ALTER COLUMN TYPE` |
| `strictPrimaryKeyCheck` | `boolean` | `false` | 已存在表的主键与实体定义不一致时是否抛出异常（`false` 时仅输出 warn 日志） |
| `dryRun` | `boolean` | `false` | 仅打印待执行的 DDL CQL，不实际向数据库执行 |

> 应用关闭时会通过 `OnApplicationShutdown` 自动调用 `client.shutdown()` 释放连接。建议在入口文件 `main.ts` 中调用 `app.enableShutdownHooks()`。

## 装饰器

### `@Entity(options)`

类装饰器，声明实体对应的`Cassandra`表结构信息。

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `keyspace` | `string` | 是 | 所属 keyspace 名称 |
| `table` | `string` | 是 | 所属表名 |
| `partitionKeys` | `string[]` | 否 | 显式指定分区键列表（支持数据库列名或实体属性名，优先级高于属性装饰器） |
| `clusteringKeys` | `string[]` | 否 | 显式指定聚簇键列表（支持数据库列名或实体属性名） |
| `clusteringOrder` | `Record<string, 'ASC' \| 'DESC'>` | 否 | 聚簇键排序方向，例如 `{ create_time: 'DESC' }` |
| `tableOptions` | `Record<string, string \| number \| boolean \| Record<...>>` | 否 | 表选项，如 `comment`、`default_time_to_live`、`compaction` |
| `replication` | `Record<string, string \| number>` | 否 | 创建该表所在 keyspace 时使用的复制策略（覆盖全局 `defaultReplication`） |
| `synchronize` | `boolean` | 否 | 是否对该实体启用自动表结构同步（默认继承全局 `schema.synchronize`） |

### `@Column(options?)`

属性装饰器，声明实体属性与数据库列的映射关系。支持与其他属性装饰器叠加使用，未显式传入的字段不会覆盖已有的配置。

| 字段 | 类型 | 必填 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- | :--- |
| `name` | `string` | 否 | 属性名 | 数据库中的列名 |
| `type` | `CassandraColumnType` | 否 | 自动推断 | 显式指定 CQL 类型（如 `'varchar'`、`'int'`、`'bigint'`、`'uuid'`、`'list<text>'`、`'map<text, int>'`、`'frozen<...>'`） |
| `isJsonStr` | `boolean` | 否 | `false` | 数据库存为 `text` 字符串、实体中映射为对象，读写时自动执行安全 JSON 序列化/反序列化 |
| `isJonStr` | `boolean` | 否 | `false` | 已废弃，`isJsonStr` 的兼容别名 |
| `primary` | `boolean` | 否 | \- | 是否为主键；未单独指定 `partitionKey`/`clusteringKey` 时，首个 `primary` 为分区键，其余按声明顺序为聚簇键 |
| `partitionKey` | `boolean \| number` | 否 | \- | 是否为分区键；传入数字可指定复合分区键顺序（从小到大） |
| `clusteringKey` | `boolean \| number` | 否 | \- | 是否为聚簇键；传入数字可指定聚簇键顺序（从小到大） |
| `clusteringOrder` | `'ASC' \| 'DESC'` | 否 | \- | 聚簇键排序方向 |
| `static` | `boolean` | 否 | `false` | 是否声明为 `STATIC` 列 |
| `index` | `boolean \| string` | 否 | \- | 是否自动创建二级索引；传 `true` 使用默认名 `idx_<table>_<column>`，传字符串指定索引名 |
| `toModel` | `(columnValue: any) => any` | 否 | \- | 自定义转换函数：数据库值转为实体属性值 |
| `fromModel` | `(propertyValue: any) => any` | 否 | \- | 自定义转换函数：实体属性值转为数据库值 |

#### 默认类型推断规则

未显式指定`type`时，库会根据`TypeScript`编译生成的`design:type`自动推断`CQL`类型：

| TypeScript / 运行时类型 | 推断的 CQL 类型 |
| :--- | :--- |
| `String`（或启用 `isJsonStr`） | `text` |
| `Number` | `double`（如需 `int` / `bigint` / `float` / `decimal`，需显式指定） |
| `Boolean` | `boolean` |
| `Date` | `timestamp` |
| `Buffer` | `blob` |
| `BigInt` | `bigint` |
| `types.Uuid` | `uuid` |
| `types.TimeUuid` | `timeuuid` |
| `types.Long` | `bigint` |
| `types.Integer` | `varint` |
| `types.BigDecimal` | `decimal` |
| `types.InetAddress` | `inet` |
| `types.LocalDate` | `date` |
| `types.LocalTime` | `time` |
| `types.Duration` | `duration` |
| 其他对象/数组 | `text`（集合类型请显式指定如 `'list<text>'`、`'set<text>'`、`'map<text, text>'`） |

### 便捷主键装饰器

以下装饰器均为`@Column`的快捷封装：

* `@PartitionKey(optionsOrOrder?)`：传入对象（如 `@PartitionKey({ name: 'tenant_id', type: 'text' })`）设为分区键；传入数字（如 `@PartitionKey(0)`）指定复合分区键顺序。
* `@ClusteringKey(optionsOrOrder?, order?)`：传入对象（如 `@ClusteringKey({ name: 'event_time', clusteringOrder: 'DESC' })`）设为聚簇键；传入数字和方向（如 `@ClusteringKey(0, 'DESC')`）指定顺序与排序方向。
* `@PrimaryKeyColumn(options?)`：等价于 `@Column({ ...options, primary: true })`。

#### 复合分区键与静态列示例

```ts
import { ClusteringKey, Column, Entity, PartitionKey } from 'cassandra-orm4nest';

@Entity({ keyspace: 'analytics', table: 'metrics' })
export class Metric {
  @PartitionKey(0)
  @Column({ name: 'tenant_id', type: 'text' })
  tenantId: string;

  @PartitionKey(1)
  @Column({ name: 'region', type: 'text' })
  region: string;

  @ClusteringKey(0, 'DESC')
  @Column({ name: 'event_time', type: 'timestamp' })
  eventTime: Date;

  @Column({ name: 'unit', type: 'text', static: true })
  unit: string;

  @Column({ type: 'double' })
  value: number;
}
```

### `@InjectMapper(Entity)`

注入指定实体在`forFeature`中注册生成的`mapping.Mapper`实例。

### `@InjectClient()`

注入全局的`cassandra-driver` `Client`实例，可用于执行任意底层`CQL`或访问集群元数据。

## 基础查询封装`BaseService<T>`

业务`Service`继承`BaseService<T>`后即可获得完整的`CRUD`、流式全量查询、自定义`CQL`映射能力。

```ts
@Injectable()
export class DeviceService extends BaseService<Device> {
  constructor(
    @InjectMapper(Device) mapper: mapping.Mapper,
    @InjectClient() client: Client,
  ) {
    super(client, mapper, Device);
  }
}
```

### 方法一览

| 方法签名 | 说明 |
| :--- | :--- |
| `saveOne(entity, docInfo?, execOptions?)` | 插入单个实体，`docInfo` 支持 `fields`、`ttl`、`ifNotExists` |
| `saveMany(entities, docInfo?, execOptions?)` | 批量插入实体；传入空数组安全跳过；`execOptions.chunkSize` 可指定每批最大条数 |
| `findAll(docInfo?, execOptions?)` | 查询全表（受 `cassandra-driver`默认`5000`条上限限制） |
| `findRealAll(docInfo?, options?)` | 通过`eachRow`自动分页拉取全表所有记录，不受`5000`条限制 |
| `findMany(conditions, docInfo?, execOptions?)` | 条件查询（受`Mapper`默认`5000`条上限限制） |
| `findRealMany(conditions, docInfo?, options?)` | 通过 `eachRow` 自动分页执行条件查询，不受 5000 条限制 |
| `findOne(conditions, docInfo?, execOptions?)` | 条件查询单条记录（默认 `limit: 1`，不存在返回 `null`） |
| `update(values, docInfo?, execOptions?)` | 条件更新（同 `ModelMapper.update`，主键作为条件） |
| `updateMany(values, execOptions?)` | 批量更新，支持空数组跳过及 `chunkSize` 分批 |
| `remove(values, docInfo?, execOptions?)` | 通过 `ModelMapper.remove` 删除（需提供完整主键） |
| `removeMany(values, execOptions?)` | 批量删除，支持空数组跳过及 `chunkSize` 分批 |
| `delete(conditions, docInfo?, options?)` | 转为原生 CQL 删除，允许仅指定分区键而不写全聚簇键；拒绝空条件防误删 |
| `syncSchema(options?)` | 手动触发当前实体的表结构同步，返回 `SchemaSyncResult` |
| `mapCqlAsExecution(cql, paramsHandler?, executionOptions?)` | `protected` 方法：将原生 CQL 包装为可执行函数，默认自动将实体属性名映射为数据库列名并应用转换 |

### `TypedFindDocInfo<T>` / `TypedInsertDocInfo<T>` / `BatchExecutionOptions`

* `TypedFindDocInfo<T>`：`{ fields?: (keyof T)[]; orderBy?: { [key in keyof T]?: 'asc' | 'desc' | 'ASC' | 'DESC' }; limit?: number }`
* `TypedInsertDocInfo<T>`：`{ fields?: (keyof T)[]; ttl?: number; ifNotExists?: boolean }`
* `BatchExecutionOptions`：继承 `mapping.MappingExecutionOptions`，额外增加 `chunkSize?: number`（单位：**实体条数**，注意根据单条数据体积控制，避免超过 Cassandra 的 `batch_size_fail_threshold_in_kb`）

### 使用示例

```ts
import { mapping } from 'cassandra-driver';

const q = mapping.q;

// 1. 单条写入（带 TTL）
await deviceService.saveOne(device, { ttl: 86400, ifNotExists: true });

// 2. 批量写入（按每批 50 条拆分）
await deviceService.saveMany(devices, undefined, { chunkSize: 50 });

// 3. 条件查询（支持 mapping.q 操作符）
const list = await deviceService.findRealMany(
  { serialNumber: 'dev-1', createTime: q.gte(startTime) },
  { fields: ['serialNumber', 'createTime', 'version'], orderBy: { createTime: 'DESC' } },
);

// 4. 局部字段更新
await deviceService.update(
  { serialNumber: 'dev-1', createTime, version: 'v2.0.0' },
  { fields: ['serialNumber', 'createTime', 'version'] },
);

// 5. 仅按分区键删除
await deviceService.delete({ serialNumber: 'dev-1' });
```

### 自定义原生 CQL 映射

使用 `mapCqlAsExecution` 时，不传`paramsHandler`会自动将实体属性名转为数据库列名并处理`fromModel`/`isJsonStr`；传入自定义`paramsHandler`时会按自定义返回值传递给`client.execute`：

```ts
// 使用默认属性名 -> 列名映射
private readonly execBySerial = this.mapCqlAsExecution(
  'SELECT * FROM test_keyspace.device WHERE serial_number = :serial_number',
);

// 使用自定义参数转换函数
private readonly execWithPositional = this.mapCqlAsExecution(
  'SELECT * FROM test_keyspace.device WHERE serial_number = ? AND version = ?',
  (params) => [params?.serialNumber, params?.version],
);
```

## 表结构生成工具

除启动时自动同步外，也导出了独立的`CQL`生成函数与`SchemaSynchronizer`，可用于脚本检查、`CI`校验或自定义迁移流程：

```ts
import {
  SchemaSynchronizer,
  generateCreateIndexCqls,
  generateCreateKeyspaceCql,
  generateCreateTableCql,
  resolveEntitySchema,
} from 'cassandra-orm4nest';

// 仅生成 CQL 语句
const ksCql = generateCreateKeyspaceCql('test_keyspace', {
  class: 'SimpleStrategy',
  replication_factor: 1,
});
const tableCql = generateCreateTableCql(Device);
const indexCqls = generateCreateIndexCqls(Device);

// 查看解析后的实体表结构元数据
const schema = resolveEntitySchema(Device);

// 手动运行同步器（支持`dryRun`）
const synchronizer = new SchemaSynchronizer(client, {
  synchronize: true,
  dryRun: true,
});
const results = await synchronizer.synchronizeEntities([Device]);
```

### 同步行为说明

* **Keyspace 不存在**：当`createKeyspaceIfNotExists`不为`false`时自动执行`CREATE KEYSPACE IF NOT EXISTS`。
* **表不存在**：自动执行`CREATE TABLE IF NOT EXISTS`及实体声明的所有`CREATE INDEX IF NOT EXISTS`。
* **表已存在**：
  * 实体新增的列：自动执行`ALTER TABLE ... ADD ...`。
  * 数据库多出的列：默认仅输出警告日志；设置`allowDropColumns: true`后会删除非主键列。
  * 列类型不一致：`varchar`与 `text`视为等价不告警；其他差异默认告警，设置 `allowAlterColumnType: true` 后尝试对非主键列执行 `ALTER TABLE ... ALTER ... TYPE ...`。
  * 主键不一致：`Cassandra`不允许修改已存在表的主键，默认告警，`strictPrimaryKeyCheck: true` 时抛出异常。
  * 缺失的二级索引：自动执行 `CREATE INDEX IF NOT EXISTS`。

## 开发

```bash
# 构建（输出至 dist/lib/）
npm run build

# 运行单元测试
npm test

# 监听模式运行测试 / 查看覆盖率
npm run test:watch
npm run test:cov

# 运行 example/ 中的完整样例
npm run example -- --host 127.0.0.1 --username cassandra --password cassandra --datacenter datacenter1
```

## 许可证

MIT
