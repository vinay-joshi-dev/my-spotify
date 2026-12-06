import { Global, Module } from '@nestjs/common';
import { TracksController } from './tracks.controller.js';
import { PodcastsController } from './podcasts.controller.js';
import { ExternalCatalogService } from './external-catalog.service.js';

@Global()
@Module({
  controllers: [TracksController, PodcastsController],
  providers: [ExternalCatalogService],
  exports: [ExternalCatalogService],
})
export class TracksModule {}
