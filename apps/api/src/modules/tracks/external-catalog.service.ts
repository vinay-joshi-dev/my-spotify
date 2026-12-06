import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma.service.js';
import type { TrackSummary } from '@sonora/shared';

interface AudiusUser {
  id: string;
  name: string;
  handle: string;
  is_verified?: boolean;
  profile_picture?: { '480x480'?: string; '150x150'?: string };
}

interface AudiusTrack {
  id: string;
  title: string;
  duration: number;
  mood?: string | null;
  genre?: string | null;
  play_count?: number;
  artwork?: { '480x480'?: string; '150x150'?: string };
  user: AudiusUser;
}

@Injectable()
export class ExternalCatalogService {
  private readonly logger = new Logger(ExternalCatalogService.name);
  private readonly baseUrl = 'https://api.audius.co';

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getTrendingOnline(genre?: string): Promise<TrackSummary[]> {
    const params = new URLSearchParams({ app_name: 'Sonora', limit: '12' });
    if (genre) params.set('genre', genre);
    const tracks = await this.fetchAudiusTracks(`/v1/tracks/trending?${params.toString()}`);
    return this.persistAudiusTracks(tracks);
  }

  async searchOnline(query: string): Promise<TrackSummary[]> {
    const q = query.trim();
    if (!q) return this.getTrendingOnline();
    const params = new URLSearchParams({ query: q, app_name: 'Sonora', limit: '14' });
    const tracks = await this.fetchAudiusTracks(`/v1/tracks/search?${params.toString()}`);
    return this.persistAudiusTracks(tracks);
  }

  async resolveAudiusStreamUrl(audiusTrackId: string): Promise<string> {
    const endpoint = `${this.baseUrl}/v1/tracks/${encodeURIComponent(audiusTrackId)}/stream?app_name=Sonora`;
    try {
      const res = await fetch(endpoint, {
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      });
      const location = res.headers.get('location');
      if (location) return location;
    } catch (err) {
      this.logger.warn(`Failed resolving Audius redirect for ${audiusTrackId}: ${String(err)}`);
    }
    return endpoint;
  }

  private async fetchAudiusTracks(path: string): Promise<AudiusTrack[]> {
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        signal: AbortSignal.timeout(6000),
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { data?: AudiusTrack[] };
      return Array.isArray(json.data) ? json.data : [];
    } catch (err) {
      this.logger.warn(`Audius fetch failed (${path}): ${String(err)}`);
      return [];
    }
  }

  private async persistAudiusTracks(items: AudiusTrack[]): Promise<TrackSummary[]> {
    const results: TrackSummary[] = [];

    for (const item of items) {
      if (!item?.id || !item?.title || !item?.user?.id || item.duration <= 0) continue;

      const artistSlug = `audius-artist-${item.user.id.toLowerCase()}`;
      const artistImg =
        item.user.profile_picture?.['480x480'] ?? item.user.profile_picture?.['150x150'] ?? null;

      const artist = await this.prisma.client.artist.upsert({
        where: { slug: artistSlug },
        create: {
          name: item.user.name || item.user.handle || 'Independent Artist',
          slug: artistSlug,
          imageUrl: artistImg,
          verified: Boolean(item.user.is_verified),
          monthlyListeners: Math.max(1000, item.play_count ?? 5000),
        },
        update: {
          name: item.user.name || item.user.handle || 'Independent Artist',
          ...(artistImg ? { imageUrl: artistImg } : {}),
        },
      });

      const trackSlug = `audius-${item.id.toLowerCase()}`;
      const coverUrl = item.artwork?.['480x480'] ?? item.artwork?.['150x150'] ?? artistImg;
      const sourceKey = `audius:${item.id}`;

      const track = await this.prisma.client.track.upsert({
        where: { slug: trackSlug },
        create: {
          title: item.title,
          slug: trackSlug,
          artistId: artist.id,
          durationSec: Math.round(item.duration),
          trackNumber: 1,
          explicit: false,
          playCount: item.play_count ?? 1000,
          sourceKey,
          audioKey: sourceKey,
          coverUrl,
          mood: item.mood?.toLowerCase() ?? 'chill',
          isLicensed: true,
          isPublished: true,
        },
        update: {
          title: item.title,
          durationSec: Math.round(item.duration),
          ...(coverUrl ? { coverUrl } : {}),
        },
      });

      results.push({
        id: track.id,
        title: track.title,
        slug: track.slug,
        durationSec: track.durationSec,
        trackNumber: track.trackNumber,
        explicit: track.explicit,
        playCount: track.playCount,
        audioUrl: null,
        hlsManifestUrl: null,
        coverUrl: track.coverUrl,
        mood: track.mood,
        bpm: track.bpm,
        artist: {
          id: artist.id,
          name: artist.name,
          slug: artist.slug,
          imageUrl: artist.imageUrl,
          verified: artist.verified,
          monthlyListeners: artist.monthlyListeners,
        },
        album: null,
      });
    }

    return results;
  }
}
