# cassandra-orm4nest

[![NPM version](https://img.shields.io/npm/v/cassandra-orm4nest.svg?style=flat)](https://www.npmjs.com/package/cassandra-orm4nest)
[![NPM monthly downloads](https://img.shields.io/npm/dm/cassandra-orm4nest.svg?style=flat)](https://npmjs.org/package/cassandra-orm4nest)
[![NPM total downloads](https://img.shields.io/npm/dt/cassandra-orm4nest.svg?style=flat)](https://npmjs.org/package/cassandra-orm4nest)

A NestJS Cassandra ORM wrapper built on top of `cassandra-driver`, providing decorator-based entity mapping, modular dependency injection, a reusable CRUD base service, and runtime automatic schema synchronization.

[中文文档](./README_CN.md)

## Installation

```bash
npm install cassandra-orm4nest cassandra-driver reflect-metadata --save
```

Or with yarn:

```bash
yarn add cassandra-orm4nest cassandra-driver reflect-metadata
```

### Requirements

Enable decorator metadata in your `tsconfig.json`:

```json
{
  "compilerOptions": {
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true
  }
}
```

And import `reflect-metadata` at the top of your application entry file:

```ts
import 'reflect-metadata';
```

## Quick Start

### 1. Define an Entity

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

### 2. Configure the Root Module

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

### 3. Register a Feature Module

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

### 4. Create a Service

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

> You can use `mapCqlAsExecution` to wrap raw CQL statements as callable methods. For example:

```ts
private readonly execDeleteBySerialNumber = this.mapCqlAsExecution(
  'DELETE FROM test_keyspace.device WHERE serial_number = :serial_number',
);

async deleteBySerialNumber(serialNumber: string) {
  return this.execDeleteBySerialNumber({ serialNumber });
}
```

### 5. Use in a Controller

```typescript
@Controller('devices')
export class DeviceController {
  constructor(private readonly deviceService: DeviceService) {}

  @Post()
  async create(@Body() dto: CreateDeviceDto): Promise<Device> {
    return this.deviceService.createDevice(dto);
  }

  @Post('batch')
  async createBatch(
    @Body() dtos: CreateDeviceDto[],
  ): Promise<{ count: number; items: Device[] }> {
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

## Module API

### `CassandraOrmModule.forRoot(options)`

Synchronously configures the Cassandra connection and ORM options. `options` extends `DseClientOptions` from `cassandra-driver` with the following additional fields:

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `contactPoints` | `string[]` | Yes | \- | List of Cassandra node addresses |
| `localDataCenter` | `string` | Yes | \- | Name of the local data center |
| `authProvider` | `auth.AuthProvider` | No | \- | Authentication provider (e.g., `PlainTextAuthProvider`) |
| `keyspace` | `string` | No | \- | Default keyspace to connect to |
| `schema` | `CassandraSchemaOptions` | No | `{}` | Automatic schema synchronization options |
| `ignoreConnectError` | `boolean` | No | `false` | Whether to ignore connection errors and allow app startup to continue |

All other connection options (such as `pooling`, `socketOptions`, `sslOptions`, `protocolOptions`, etc.) match the official `cassandra-driver` `ClientOptions`.

### `CassandraOrmModule.forRootAsync(asyncOptions)`

Asynchronously configures connection options, useful when loading values dynamically with modules such as `@nestjs/config`:

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `imports` | `ModuleMetadata['imports']` | No | Modules to import (e.g., `ConfigModule`) |
| `useFactory` | `(...args: any[]) => Promise<CassandraOrmOptions> \| CassandraOrmOptions` | No | Factory function returning the options object |
| `inject` | `any[]` | No | Dependencies to inject into `useFactory` |
| `useClass` | `Type<CassandraOrmOptionsFactory>` | No | Class implementing `createCassandraOrmOptions()` |
| `useExisting` | `Type<CassandraOrmOptionsFactory>` | No | Reuse an existing options factory provider |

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

Registers an array of entity classes, creates a `mapping.Mapper` provider for each entity (injectable via `@InjectMapper(Entity)`), and records them in the global registry so schema synchronization runs automatically during module initialization according to `schema` options.

### `CassandraSchemaOptions`

| Field | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `synchronize` | `boolean` | `false` | Automatically synchronize table schemas on startup (create keyspace, create table, add missing columns, create indexes) |
| `createKeyspaceIfNotExists` | `boolean` | `true` | Automatically create the keyspace if it does not exist when `synchronize` is `true` |
| `defaultReplication` | `Record<string, string \| number>` | `{ class: 'SimpleStrategy', replication_factor: 1 }` | Default replication strategy when creating keyspaces |
| `allowDropColumns` | `boolean` | `false` | Allow dropping non-primary-key columns that exist in the database but are removed from the entity |
| `allowAlterColumnType` | `boolean` | `false` | Allow executing `ALTER COLUMN TYPE` on non-primary-key columns |
| `strictPrimaryKeyCheck` | `boolean` | `false` | Throw an error if an existing table's primary key differs from the entity definition (logs a warning when `false`) |
| `dryRun` | `boolean` | `false` | Log the generated DDL CQL statements without executing them |

> When the application shuts down, `client.shutdown()` is automatically called via `OnApplicationShutdown`. Make sure to call `app.enableShutdownHooks()` in `main.ts`.

## Decorators

### `@Entity(options)`

Class decorator that declares the Cassandra table metadata for an entity.

| Field | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `keyspace` | `string` | Yes | Keyspace name |
| `table` | `string` | Yes | Table name |
| `partitionKeys` | `string[]` | No | Explicitly specify partition keys (supports DB column names or entity property names; takes precedence over property decorators) |
| `clusteringKeys` | `string[]` | No | Explicitly specify clustering keys (supports DB column names or entity property names) |
| `clusteringOrder` | `Record<string, 'ASC' \| 'DESC'>` | No | Clustering key sort directions, e.g., `{ create_time: 'DESC' }` |
| `tableOptions` | `Record<string, string \| number \| boolean \| Record<...>>` | No | Table options such as `comment`, `default_time_to_live`, or `compaction` |
| `replication` | `Record<string, string \| number>` | No | Replication strategy for creating this table's keyspace (overrides global `defaultReplication`) |
| `synchronize` | `boolean` | No | Enable or disable automatic schema sync for this entity (inherits global `schema.synchronize` by default) |

### `@Column(options?)`

Property decorator that maps an entity property to a database column. Multiple property decorators can be stacked on the same property; omitted fields will not overwrite existing values.

| Field | Type | Required | Default | Description |
| :--- | :--- | :--- | :--- | :--- |
| `name` | `string` | No | Property name | Column name in the database |
| `type` | `CassandraColumnType` | No | Inferred | Explicit CQL column type (e.g., `'varchar'`, `'int'`, `'bigint'`, `'uuid'`, `'list<text>'`, `'map<text, int>'`, `'frozen<...>'`) |
| `isJsonStr` | `boolean` | No | `false` | Stored as `text` in Cassandra and mapped as an object in the entity with automatic safe JSON serialization/deserialization |
| `isJonStr` | `boolean` | No | `false` | Deprecated compatibility alias for `isJsonStr` |
| `primary` | `boolean` | No | \- | Marks a primary key column; when `partitionKey`/`clusteringKey` are not specified, the first `primary` column becomes the partition key and the rest become clustering keys in declaration order |
| `partitionKey` | `boolean \| number` | No | \- | Marks a partition key; pass a number to specify composite partition key order (ascending) |
| `clusteringKey` | `boolean \| number` | No | \- | Marks a clustering key; pass a number to specify clustering key order (ascending) |
| `clusteringOrder` | `'ASC' \| 'DESC'` | No | \- | Sort direction for a clustering key |
| `static` | `boolean` | No | `false` | Declares the column as `STATIC` |
| `index` | `boolean \| string` | No | \- | Automatically creates a secondary index; pass `true` for default name `idx_<table>_<column>` or a string for a custom name |
| `toModel` | `(columnValue: any) => any` | No | \- | Custom transformer converting a database value to an entity property value |
| `fromModel` | `(propertyValue: any) => any` | No | \- | Custom transformer converting an entity property value to a database value |

#### Default Type Inference Rules

When `type` is not explicitly provided, the library infers the CQL type from TypeScript's emitted `design:type` metadata:

| TypeScript / Runtime Type | Inferred CQL Type |
| :--- | :--- |
| `String` (or `isJsonStr: true`) | `text` |
| `Number` | `double` (explicitly specify `type` for `int`, `bigint`, `float`, or `decimal`) |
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
| Other objects/arrays | `text` (explicitly specify collection types such as `'list<text>'`, `'set<text>'`, or `'map<text, text>'`) |

### Primary Key Shorthand Decorators

The following decorators are shorthand wrappers around `@Column`:

* `@PartitionKey(optionsOrOrder?)`: Pass an options object (e.g., `@PartitionKey({ name: 'tenant_id', type: 'text' })`) to mark a partition key, or pass a number (e.g., `@PartitionKey(0)`) to specify composite partition key order.
* `@ClusteringKey(optionsOrOrder?, order?)`: Pass an options object (e.g., `@ClusteringKey({ name: 'event_time', clusteringOrder: 'DESC' })`) to mark a clustering key, or pass an order number and direction (e.g., `@ClusteringKey(0, 'DESC')`).
* `@PrimaryKeyColumn(options?)`: Equivalent to `@Column({ ...options, primary: true })`.

#### Composite Partition Key & Static Column Example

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

Injects the `mapping.Mapper` instance generated for the specified entity registered in `forFeature`.

### `@InjectClient()`

Injects the global `cassandra-driver` `Client` instance for executing arbitrary CQL queries or inspecting cluster metadata.

## `BaseService<T>`

Extending `BaseService<T>` gives your service full CRUD helpers, streaming full-table queries, custom CQL mapping, and schema synchronization.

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

### Methods

| Method | Description |
| :--- | :--- |
| `saveOne(entity, docInfo?, execOptions?)` | Inserts a single entity; `docInfo` supports `fields`, `ttl`, and `ifNotExists` |
| `saveMany(entities, docInfo?, execOptions?)` | Batch-inserts entities; safely skips empty arrays; `execOptions.chunkSize` splits writes by item count |
| `findAll(docInfo?, execOptions?)` | Queries the whole table (subject to `cassandra-driver`'s default 5,000-row limit) |
| `findRealAll(docInfo?, options?)` | Streams all rows via `eachRow` paging without the 5,000-row limit |
| `findMany(conditions, docInfo?, execOptions?)` | Queries matching rows (subject to Mapper's default 5,000-row limit) |
| `findRealMany(conditions, docInfo?, options?)` | Streams matching rows via `eachRow` paging without the 5,000-row limit |
| `findOne(conditions, docInfo?, execOptions?)` | Queries a single row (`limit: 1` by default); returns `null` if not found |
| `update(values, docInfo?, execOptions?)` | Updates rows matching primary key conditions (same as `ModelMapper.update`) |
| `updateMany(values, execOptions?)` | Batch-updates rows; safely skips empty arrays and supports `chunkSize` |
| `remove(values, docInfo?, execOptions?)` | Deletes rows via `ModelMapper.remove` (requires full primary key) |
| `removeMany(values, execOptions?)` | Batch-deletes rows; safely skips empty arrays and supports `chunkSize` |
| `delete(conditions, docInfo?, options?)` | Deletes via raw CQL, allowing deletion by partition key without all clustering keys; rejects empty conditions |
| `syncSchema(options?)` | Manually triggers schema synchronization for the current entity and returns `SchemaSyncResult` |
| `mapCqlAsExecution(cql, paramsHandler?, executionOptions?)` | `protected`: wraps raw CQL into a callable method, defaulting to entity-property-to-column mapping and transforms |

### `TypedFindDocInfo<T>` / `TypedInsertDocInfo<T>` / `BatchExecutionOptions`

* `TypedFindDocInfo<T>`: `{ fields?: (keyof T)[]; orderBy?: { [key in keyof T]?: 'asc' | 'desc' | 'ASC' | 'DESC' }; limit?: number }`
* `TypedInsertDocInfo<T>`: `{ fields?: (keyof T)[]; ttl?: number; ifNotExists?: boolean }`
* `BatchExecutionOptions`: extends `mapping.MappingExecutionOptions` with `chunkSize?: number` (unit: **number of entities per batch**; size batches according to row payload size to avoid exceeding Cassandra's `batch_size_fail_threshold_in_kb`)

### Usage Examples

```ts
import { mapping } from 'cassandra-driver';

const q = mapping.q;

// 1. Insert one entity with TTL
await deviceService.saveOne(device, { ttl: 86400, ifNotExists: true });

// 2. Batch insert in chunks of 50 entities
await deviceService.saveMany(devices, undefined, { chunkSize: 50 });

// 3. Conditional query using mapping.q operators
const list = await deviceService.findRealMany(
  { serialNumber: 'dev-1', createTime: q.gte(startTime) },
  { fields: ['serialNumber', 'createTime', 'version'], orderBy: { createTime: 'DESC' } },
);

// 4. Partial column update
await deviceService.update(
  { serialNumber: 'dev-1', createTime, version: 'v2.0.0' },
  { fields: ['serialNumber', 'createTime', 'version'] },
);

// 5. Delete by partition key only
await deviceService.delete({ serialNumber: 'dev-1' });
```

### Custom Raw CQL Mapping

When using `mapCqlAsExecution`, omitting `paramsHandler` automatically maps entity property names to database column names and applies `fromModel` / `isJsonStr` transforms. Passing a custom `paramsHandler` forwards its return value directly to `client.execute`:

```ts
// Default property name -> column name mapping
private readonly execBySerial = this.mapCqlAsExecution(
  'SELECT * FROM test_keyspace.device WHERE serial_number = :serial_number',
);

// Custom positional parameter mapping
private readonly execWithPositional = this.mapCqlAsExecution(
  'SELECT * FROM test_keyspace.device WHERE serial_number = ? AND version = ?',
  (params) => [params?.serialNumber, params?.version],
);
```

## Schema Generation Utilities

In addition to automatic startup synchronization, standalone CQL generator functions and `SchemaSynchronizer` are exported for inspection scripts, CI checks, or custom migration flows:

```ts
import {
  SchemaSynchronizer,
  generateCreateIndexCqls,
  generateCreateKeyspaceCql,
  generateCreateTableCql,
  resolveEntitySchema,
} from 'cassandra-orm4nest';

// Generate CQL statements only
const ksCql = generateCreateKeyspaceCql('test_keyspace', {
  class: 'SimpleStrategy',
  replication_factor: 1,
});
const tableCql = generateCreateTableCql(Device);
const indexCqls = generateCreateIndexCqls(Device);

// Inspect resolved entity schema metadata
const schema = resolveEntitySchema(Device);

// Run synchronizer manually (supports dryRun)
const synchronizer = new SchemaSynchronizer(client, {
  synchronize: true,
  dryRun: true,
});
const results = await synchronizer.synchronizeEntities([Device]);
```

### Synchronization Behavior

* **Missing keyspace**: Executes `CREATE KEYSPACE IF NOT EXISTS` when `createKeyspaceIfNotExists` is not `false`.
* **Missing table**: Executes `CREATE TABLE IF NOT EXISTS` followed by `CREATE INDEX IF NOT EXISTS` for all indexed columns.
* **Existing table**:
  * New columns in entity: executes `ALTER TABLE ... ADD ...`.
  * Extra columns in database: logs a warning by default; drops non-primary-key columns only when `allowDropColumns: true`.
  * Column type mismatch: treats `varchar` and `text` as equivalent with no warning; logs a warning for other differences and attempts `ALTER TABLE ... ALTER ... TYPE ...` for non-primary-key columns when `allowAlterColumnType: true`.
  * Primary key mismatch: Cassandra cannot alter primary keys on existing tables; logs a warning by default, or throws when `strictPrimaryKeyCheck: true`.
  * Missing secondary indexes: executes `CREATE INDEX IF NOT EXISTS`.

## Development

```bash
# Build (outputs to dist/lib/)
npm run build

# Run unit tests
npm test

# Watch mode / coverage
npm run test:watch
npm run test:cov

# Run the example app in example/
npm run example -- --host 127.0.0.1 --username cassandra --password cassandra --datacenter datacenter1
```

## License

MIT