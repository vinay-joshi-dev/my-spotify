import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import { parseLrcLyrics } from '@sonora/shared';

@Controller('api/v1/lyrics')
export class LyricsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('track/:trackId')
  async getByTrack(@Param('trackId') trackId: string) {
    const lyrics = await this.prisma.client.lyrics.findUnique({
      where: { trackId },
    });
    if (!lyrics) {
      throw new NotFoundException('Lyrics not available for this track');
    }

    return {
      trackId: lyrics.trackId,
      isSynced: lyrics.isSynced,
      language: lyrics.language,
      plainText: lyrics.plainText,
      lines: lyrics.lrcText ? parseLrcLyrics(lyrics.lrcText) : [],
    };
  }
}
