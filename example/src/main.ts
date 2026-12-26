import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { loadExampleConfig } from './config/env.config';

async function bootstrap() {
    const config = loadExampleConfig();
    const logger = new Logger('ExampleBootstrap');
    const app = await NestFactory.create<NestExpressApplication>(AppModule);

    app.enableShutdownHooks();

    await app.listen(config.port);
    logger.log(`Example server listening on http://localhost:${config.port}`);
    logger.log(`Run end-to-end demo: GET http://localhost:${config.port}/devices/demo/run`);
}

bootstrap();
