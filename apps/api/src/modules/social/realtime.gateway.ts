import { Inject } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { PrismaService } from '../../common/prisma.service.js';

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class RealtimeGateway {
  @WebSocketServer()
  server!: Server;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @SubscribeMessage('join_playlist')
  handleJoinPlaylist(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { playlistId: string }
  ) {
    if (payload?.playlistId) {
      void client.join(`playlist:${payload.playlistId}`);
    }
    return { joined: payload?.playlistId ?? null };
  }

  @SubscribeMessage('playlist_updated')
  handlePlaylistUpdated(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { playlistId: string; version: number }
  ) {
    if (payload?.playlistId) {
      client.to(`playlist:${payload.playlistId}`).emit('playlist_sync', payload);
    }
  }

  @SubscribeMessage('join_session')
  async handleJoinSession(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; userName?: string }
  ) {
    const code = payload?.code?.toUpperCase();
    if (!code) return { ok: false };
    await client.join(`session:${code}`);
    const session = await this.prisma.client.listeningSession.findUnique({ where: { code } });
    client.to(`session:${code}`).emit('session_member_joined', {
      code,
      userName: payload.userName ?? 'Listener',
    });
    return { ok: true, state: session };
  }

  @SubscribeMessage('sync_playback')
  async handleSyncPlayback(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: {
      code: string;
      trackId: string | null;
      positionSec: number;
      isPlaying: boolean;
      actorName?: string;
    }
  ) {
    const code = payload?.code?.toUpperCase();
    if (!code) return;
    await this.prisma.client.listeningSession
      .update({
        where: { code },
        data: {
          currentTrackId: payload.trackId,
          positionSec: payload.positionSec,
          isPlaying: payload.isPlaying,
        },
      })
      .catch(() => undefined);

    client.to(`session:${code}`).emit('playback_synced', payload);
  }
}
