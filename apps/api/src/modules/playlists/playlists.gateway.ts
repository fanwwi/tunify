import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Logger } from '@nestjs/common';

@WebSocketGateway({
  namespace: '/playlists',
  cors: { origin: true, credentials: true },
})
export class PlaylistsGateway {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(PlaylistsGateway.name);

  @SubscribeMessage('playlist:join')
  handleJoin(@ConnectedSocket() client: Socket, @MessageBody() payload: { playlistId: string }) {
    if (!payload?.playlistId) return;
    client.join(`playlist:${payload.playlistId}`);
    this.logger.debug(`Client ${client.id} joined playlist:${payload.playlistId}`);
    return { joined: payload.playlistId };
  }

  @SubscribeMessage('playlist:leave')
  handleLeave(@ConnectedSocket() client: Socket, @MessageBody() payload: { playlistId: string }) {
    if (!payload?.playlistId) return;
    client.leave(`playlist:${payload.playlistId}`);
    return { left: payload.playlistId };
  }

  broadcastUpdate(playlistId: string, event: string, payload: unknown) {
    this.server?.to(`playlist:${playlistId}`).emit(event, payload);
  }
}
