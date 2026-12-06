import { Module } from '@nestjs/common';
import { PlaylistsController } from './playlists.controller.js';

@Module({
  controllers: [PlaylistsController],
})
export class PlaylistsModule {}
