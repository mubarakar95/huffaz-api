import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { readConfig } from './config.js';
import { configure } from './setup.js';

const { port } = readConfig();
const app = await NestFactory.create<NestExpressApplication>(AppModule);
configure(app);
await app.listen(port);
