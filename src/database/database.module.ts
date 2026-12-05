import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { readConfig } from '../config.js';
import { ENTITIES } from './entities.js';
import { Init1796515200000 } from './init.migration.js';

export function databaseModule(options: { migrate: boolean }) {
  return TypeOrmModule.forRootAsync({
    useFactory: () => ({
      type: 'postgres' as const,
      url: readConfig().databaseUrl,
      entities: ENTITIES,
      migrations: [Init1796515200000],
      migrationsRun: options.migrate,
      synchronize: false,
    }),
  });
}

@Module({ imports: [TypeOrmModule.forFeature(ENTITIES)], exports: [TypeOrmModule] })
export class EntitiesModule {}
