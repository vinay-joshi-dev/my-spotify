import { Controller, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';

@Controller('api/v1/podcasts')
export class PodcastsController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    return this.prisma.client.podcast.findMany({
      where: { isPublished: true },
      include: { _count: { select: { episodes: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  @Get(':id')
  async getById(@Param('id') id: string) {
    const podcast = await this.prisma.client.podcast.findFirst({
      where: { OR: [{ id }, { slug: id }] },
      include: {
        episodes: { orderBy: { episodeNum: 'asc' } },
      },
    });
    if (!podcast) throw new NotFoundException('Podcast not found');
    return podcast;
  }
}
