import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Async so MONGO_URL is read from the loaded config, not from process.env at import time.
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGO_URL'),
        serverSelectionTimeoutMS: 5000, // fail fast with a clear error if Mongo is down
        onConnectionCreate: (connection) => {
          const log = new Logger('Mongo');
          connection.on('connected', () => log.log(`connected to ${connection.host}:${connection.port}/${connection.name}`));
          connection.on('disconnected', () => log.warn('disconnected'));
          return connection;
        },
      }),
    }),
    // PeopleModule, SitesModule, VisitsModule and SearchModule are added as they are built (steps 5-15).
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
