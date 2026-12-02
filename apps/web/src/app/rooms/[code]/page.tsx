'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import {
  Play,
  Pause,
  SkipForward,
  Users,
  Copy,
  Send,
  Plus,
  Search,
  Radio,
  Disc3,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch, SOCKET_URL } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { usePlayerStore } from '@/store/player-store';
import { useToast } from '@/components/providers/ToastProvider';
import { formatDuration, getFallbackGradient } from '@/lib/format';
import type { ListeningRoom, Track } from '@/types';

interface ChatMessage {
  id: string;
  userId: string;
  senderName: string;
  message: string;
  timestamp: string;
}

export default function ListeningRoomDetailPage() {
  const params = useParams<{ code: string }>();
  const code = (params.code || '').toUpperCase();
  const { user } = useAuthStore();
  const { syncExternalPlayback } = usePlayerStore();
  const { toast } = useToast();

  const socketRef = useRef<Socket | null>(null);
  const [room, setRoom] = useState<ListeningRoom | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);

  const applyServerState = (state: ListeningRoom) => {
    setRoom(state);
    setLoading(false);
    if (state.currentTrack) {
      const serverDriftSec = Math.max(0, (Date.now() - state.serverTimeMs) / 1000);
      const exactPosSec =
        state.computedPositionMs / 1000 + (state.isPlaying ? serverDriftSec : 0);
      syncExternalPlayback(state.currentTrack, exactPosSec, state.isPlaying);
    }
  };

  useEffect(() => {
    const socket = io(`${SOCKET_URL}/rooms`, {
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('room:join', { code }, (initialState: ListeningRoom & { error?: string }) => {
        if (initialState && !initialState.error) {
          applyServerState(initialState);
        } else {
          setLoading(false);
        }
      });
    });

    socket.on('disconnect', () => setConnected(false));

    socket.on('room:state', (state: ListeningRoom) => {
      applyServerState(state);
    });

    socket.on('room:chat', (msg: ChatMessage) => {
      setChatMessages((prev) => [...prev.slice(-49), msg]);
    });

    // Periodic server-authoritative drift sync every 12s
    const syncTimer = setInterval(() => {
      socket.emit('room:sync_request', { code }, (state: ListeningRoom | null) => {
        if (state?.currentTrack) {
          const playerPos = usePlayerStore.getState().currentTime;
          const serverPos = state.computedPositionMs / 1000;
          if (Math.abs(playerPos - serverPos) > 2.2) {
            applyServerState(state);
          }
        }
      });
    }, 12000);

    return () => {
      clearInterval(syncTimer);
      socket.disconnect();
    };
  }, [code, user?.id]);

  const canControl = Boolean(
    user &&
      room &&
      (room.hostId === user.id ||
        room.allowGuestControls ||
        room.participants?.some((p) => p.userId === user.id && p.role === 'MODERATOR')),
  );

  const emitPlayback = (payload: { isPlaying?: boolean; positionMs?: number; trackId?: string }) => {
    if (!canControl) {
      toast('Only the host can control playback in this room', 'info');
      return;
    }
    socketRef.current?.emit('room:playback', { code, ...payload }, (res: { error?: string }) => {
      if (res?.error) toast(res.error, 'error');
    });
  };

  const handleNext = () => {
    if (!canControl) {
      toast('Only the host can skip tracks', 'info');
      return;
    }
    socketRef.current?.emit('room:next', { code });
  };

  const handleSearchTracks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    const res = await apiFetch<{ tracks: { items: Track[] } }>(
      `/search?q=${encodeURIComponent(searchQuery.trim())}&type=tracks&limit=8`,
    );
    setSearchResults(res.tracks.items);
  };

  const handleAddToRoomQueue = (trackId: string) => {
    if (!user) {
      toast('Sign in to add tracks to the room queue', 'info');
      return;
    }
    socketRef.current?.emit('room:queue_add', { code, trackId }, (res: { error?: string }) => {
      if (res?.error) toast(res.error, 'error');
      else toast('Added to room queue', 'success');
    });
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !chatInput.trim()) return;
    socketRef.current?.emit('room:chat', {
      code,
      message: chatInput,
      senderName: user.profile?.displayName || user.email,
    });
    setChatInput('');
  };

  const copyInvite = async () => {
    await navigator.clipboard.writeText(window.location.href).catch(() => {});
    toast(`Invite link copied (Room code: ${code})`, 'success');
  };

  return (
    <AppShell>
      {loading ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">Connecting to listening room...</div>
      ) : !room ? (
        <div className="py-20 text-center text-sm text-[#A196B5]">
          Room &ldquo;{code}&rdquo; not found.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold">
                  <Radio className="w-3 h-3" /> {connected ? 'Live Synced' : 'Reconnecting...'}
                </span>
                <span className="font-mono text-[#A855F7] font-bold">CODE: {room.code}</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-bold text-[#F7F4FF] mt-1">{room.name}</h1>
              {room.description && <p className="text-xs text-[#A196B5] mt-0.5">{room.description}</p>}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  socketRef.current?.emit('room:sync_request', { code }, (s: ListeningRoom) => {
                    if (s) {
                      applyServerState(s);
                      toast('Resynced with server clock', 'info');
                    }
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-[#1E162A] hover:bg-white/10 text-xs font-medium text-[#F7F4FF] flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#A855F7]" /> Resync
              </button>
              <button
                onClick={copyInvite}
                className="px-4 py-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" /> Invite Link
              </button>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Left: Synchronized Stage + Shared Queue */}
            <div className="lg:col-span-8 space-y-6">
              {/* Synchronized Now Playing Stage */}
              <div className="rounded-3xl bg-gradient-to-br from-[#A855F7]/20 via-[#171020] to-[#090710] border border-white/[0.08] p-6 flex flex-col sm:flex-row items-center gap-6">
                <div className="w-36 h-36 rounded-2xl overflow-hidden shrink-0 border border-white/10 shadow-2xl">
                  {room.currentTrack?.coverUrl ? (
                    <img src={room.currentTrack.coverUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div
                      className={`w-full h-full bg-gradient-to-br ${getFallbackGradient(room.code)} flex items-center justify-center`}
                    >
                      <Disc3 className="w-12 h-12 text-white/40" />
                    </div>
                  )}
                </div>

                <div className="flex-1 text-center sm:text-left min-w-0">
                  <p className="text-[11px] uppercase tracking-widest text-[#A855F7] font-semibold">
                    Synchronized Stage
                  </p>
                  <h2 className="text-xl md:text-2xl font-bold text-[#F7F4FF] truncate mt-1">
                    {room.currentTrack ? room.currentTrack.title : 'Queue a track to begin'}
                  </h2>
                  <p className="text-sm text-[#A196B5] truncate">
                    {room.currentTrack?.artist.name || 'No active track'}
                  </p>

                  <div className="flex items-center justify-center sm:justify-start gap-3 mt-5">
                    <button
                      disabled={!canControl || !room.currentTrack}
                      onClick={() => emitPlayback({ isPlaying: !room.isPlaying })}
                      className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold flex items-center gap-2 disabled:opacity-40"
                    >
                      {room.isPlaying ? (
                        <>
                          <Pause className="w-4 h-4 fill-current" /> Pause Room
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4 fill-current" /> Play Room
                        </>
                      )}
                    </button>
                    <button
                      disabled={!canControl}
                      onClick={handleNext}
                      className="px-4 py-2.5 rounded-full bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-medium text-white flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <SkipForward className="w-3.5 h-3.5" /> Next in Queue
                    </button>
                  </div>
                </div>
              </div>

              {/* Add Track to Shared Queue */}
              <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#F7F4FF]">Add Songs to Shared Queue</h3>
                <form onSubmit={handleSearchTracks} className="flex gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#A196B5] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search catalog to queue..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold"
                  >
                    Search
                  </button>
                </form>

                {searchResults.length > 0 && (
                  <div className="space-y-1.5 max-h-52 overflow-y-auto">
                    {searchResults.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-3 p-2 rounded-xl bg-[#1E162A]"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-[#F7F4FF] truncate">{t.title}</p>
                          <p className="text-[11px] text-[#A196B5] truncate">{t.artist.name}</p>
                        </div>
                        <button
                          onClick={() => handleAddToRoomQueue(t.id)}
                          className="px-3 py-1.5 rounded-lg bg-[#7C3AED]/20 hover:bg-[#7C3AED] text-[#D8B4FE] hover:text-[#F7F4FF] text-xs font-semibold flex items-center gap-1 shrink-0 transition"
                        >
                          <Plus className="w-3 h-3" /> Queue
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-white/[0.06]">
                  <p className="text-xs font-semibold text-[#A196B5] uppercase tracking-wider mb-2">
                    Up Next ({room.queue?.length ?? 0})
                  </p>
                  {!room.queue?.length ? (
                    <p className="text-xs text-[#A196B5] py-4 text-center">Shared queue is empty.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {room.queue.map((item, idx) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#1E162A]/70"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="text-xs text-[#A196B5] w-5">{idx + 1}</span>
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[#F7F4FF] truncate">
                                {item.track.title}
                              </p>
                              <p className="text-[11px] text-[#A196B5] truncate">
                                {item.track.artist.name} • Added by{' '}
                                {item.addedBy?.profile?.displayName || 'Listener'}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs text-[#A196B5]">
                            {formatDuration(item.track.duration)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Participants + Live Chat */}
            <div className="lg:col-span-4 space-y-6">
              <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5">
                <h3 className="text-sm font-bold text-[#F7F4FF] flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-[#A855F7]" /> Participants (
                  {room.participants?.length ?? 0})
                </h3>
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {room.participants?.map((p) => (
                    <div key={p.id} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full ${
                            p.isOnline ? 'bg-emerald-400' : 'bg-white/20'
                          }`}
                        />
                        <span className="text-[#F7F4FF]">
                          {p.user.profile?.displayName || p.user.profile?.username}
                        </span>
                      </div>
                      <span className="text-[10px] uppercase tracking-wider text-[#A855F7]">
                        {p.role}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-[#171020] border border-white/[0.06] p-5 flex flex-col h-80">
                <h3 className="text-sm font-bold text-[#F7F4FF] mb-3">Room Chat</h3>
                <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-[#A196B5] text-center py-8">
                      Say hi to everyone listening!
                    </p>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="text-xs">
                        <span className="font-semibold text-[#A855F7]">{m.senderName}: </span>
                        <span className="text-[#F7F4FF]">{m.message}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={handleSendChat} className="flex gap-2 mt-3 pt-3 border-t border-white/[0.06]">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={user ? 'Send a message...' : 'Sign in to chat'}
                    disabled={!user}
                    className="flex-1 px-3 py-2 rounded-xl bg-[#090710] border border-white/10 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={!user}
                    className="p-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] disabled:opacity-40"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
