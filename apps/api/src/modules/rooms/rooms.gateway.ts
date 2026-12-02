import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { RoomsService } from './rooms.service';

interface SocketSession {
  userId?: string;
  roomCode?: string;
  roomId?: string;
}

@WebSocketGateway({
  namespace: '/rooms',
  cors: { origin: true, credentials: true },
})
export class RoomsGateway implements OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(RoomsGateway.name);
  private readonly sessions = new Map<string, SocketSession>();

  constructor(
    private readonly roomsService: RoomsService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  private extractUserId(client: Socket): string | undefined {
    let token =
      (client.handshake.auth?.token as string | undefined) ||
      (client.handshake.headers?.authorization as string | undefined)?.replace(/^Bearer\s+/i, '');

    if (!token && client.handshake.headers?.cookie) {
      const match = client.handshake.headers.cookie
        .split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith('sonora_access_token='));
      if (match) {
        token = decodeURIComponent(match.slice('sonora_access_token='.length));
      }
    }

    if (!token) return undefined;
    try {
      const payload = this.jwtService.verify<{ sub: string }>(token, {
        secret: this.config.get<string>(
          'JWT_ACCESS_SECRET',
          'sonora-dev-access-secret-key-at-least-32-characters-long',
        ),
      });
      return payload.sub;
    } catch {
      return undefined;
    }
  }

  async handleDisconnect(client: Socket) {
    const session = this.sessions.get(client.id);
    if (session?.roomId && session.userId && session.roomCode) {
      await this.roomsService.setParticipantOffline(session.roomId, session.userId);
      const state = await this.roomsService.getRoomStateByCode(session.roomCode).catch(() => null);
      if (state) {
        this.server.to(`room:${session.roomCode}`).emit('room:state', state);
      }
    }
    this.sessions.delete(client.id);
  }

  @SubscribeMessage('room:join')
  async handleJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string },
  ) {
    const code = payload?.code?.toUpperCase();
    if (!code) return { error: 'Room code required' };

    const userId = this.extractUserId(client);
    client.join(`room:${code}`);

    const state = userId
      ? await this.roomsService.joinRoom(code, userId)
      : await this.roomsService.getRoomStateByCode(code);

    this.sessions.set(client.id, { userId, roomCode: code, roomId: state.id });
    this.server.to(`room:${code}`).emit('room:state', state);
    return state;
  }

  @SubscribeMessage('room:sync_request')
  async handleSyncRequest(@MessageBody() payload: { code: string }) {
    if (!payload?.code) return null;
    return this.roomsService.getRoomStateByCode(payload.code);
  }

  @SubscribeMessage('room:playback')
  async handlePlayback(
    @ConnectedSocket() client: Socket,
    @MessageBody()
    payload: { code: string; isPlaying?: boolean; positionMs?: number; trackId?: string },
  ) {
    const userId = this.extractUserId(client);
    if (!userId) return { error: 'Authentication required' };

    try {
      const state = await this.roomsService.updatePlayback(payload.code, userId, {
        isPlaying: payload.isPlaying,
        positionMs: payload.positionMs,
        trackId: payload.trackId,
      });
      this.server.to(`room:${state.code}`).emit('room:state', state);
      return state;
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage('room:next')
  async handleNext(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string },
  ) {
    const userId = this.extractUserId(client);
    if (!userId) return { error: 'Authentication required' };
    try {
      const state = await this.roomsService.advanceNextTrack(payload.code, userId);
      this.server.to(`room:${state.code}`).emit('room:state', state);
      return state;
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage('room:queue_add')
  async handleQueueAdd(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; trackId: string },
  ) {
    const userId = this.extractUserId(client);
    if (!userId) return { error: 'Authentication required' };
    try {
      const state = await this.roomsService.addToQueue(payload.code, userId, payload.trackId);
      this.server.to(`room:${state.code}`).emit('room:state', state);
      return state;
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  @SubscribeMessage('room:chat')
  handleChat(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { code: string; message: string; senderName: string },
  ) {
    const userId = this.extractUserId(client);
    if (!userId || !payload?.code || !payload?.message?.trim()) return;
    this.server.to(`room:${payload.code.toUpperCase()}`).emit('room:chat', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      userId,
      senderName: payload.senderName || 'Listener',
      message: payload.message.trim().slice(0, 300),
      timestamp: new Date().toISOString(),
    });
  }
}
