-- Optional manual schema reference (auto-managed when schema.synchronize is enabled)
CREATE KEYSPACE IF NOT EXISTS wt_test
WITH REPLICATION = {'class': 'SimpleStrategy', 'replication_factor': 1};

CREATE TABLE IF NOT EXISTS wt_test.device (
    serial_number varchar,
    create_time timestamp,
    version varchar,
    is_online boolean,
    metadata text,
    PRIMARY KEY ((serial_number), create_time)
) WITH CLUSTERING ORDER BY (create_time DESC);

CREATE INDEX IF NOT EXISTS idx_device_version ON wt_test.device (version);
