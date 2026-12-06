import { Module } from '@nestjs/common';
import { LyricsController } from './lyrics.controller.js';

@Module({
  controllers: [LyricsController],
})
export class LyricsModule {}
