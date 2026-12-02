'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Radio, Plus, Users, ArrowRight, Disc3 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import type { ListeningRoom } from '@/types';

export default function ListeningRoomsPage() {
  const { user } = useAuthStore();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [joinCode, setJoinCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [allowGuestControls, setAllowGuestControls] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const { data: rooms, isLoading } = useQuery({
    queryKey: ['public-rooms'],
    queryFn: () => apiFetch<ListeningRoom[]>('/rooms'),
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      router.push('/login');
      return;
    }
    try {
      const created = await apiFetch<ListeningRoom>('/rooms', {
        method: 'POST',
        body: JSON.stringify({ name, description, isPublic: true, allowGuestControls }),
      });
      queryClient.invalidateQueries({ queryKey: ['public-rooms'] });
      toast(`Room "${created.name}" created (Code: ${created.code})`, 'success');
      router.push(`/rooms/${created.code}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim()) return;
    router.push(`/rooms/${joinCode.trim().toUpperCase()}`);
  };

  return (
    <AppShell>
      <div className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#A855F7] flex items-center gap-1.5 mb-1">
              <Radio className="w-3.5 h-3.5" /> Server-Authoritative Socket.IO Sync
            </p>
            <h1 className="text-3xl font-bold text-[#F7F4FF]">Social Listening Rooms</h1>
            <p className="text-sm text-[#A196B5] mt-1">
              Listen together in real time with synchronized playback and shared queues.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <form onSubmit={handleJoinByCode} className="flex gap-2">
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Enter room code..."
                className="w-40 px-3.5 py-2 rounded-xl bg-[#171020] border border-white/10 text-xs text-white uppercase"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#1E162A] hover:bg-white/10 border border-white/10 text-xs font-semibold text-white"
              >
                Join
              </button>
            </form>
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="px-5 py-2.5 rounded-full bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Host Room
            </button>
          </div>
        </div>

        {showCreate && (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl bg-[#171020] border border-[#A855F7]/30 p-6 space-y-4 max-w-xl"
          >
            <h2 className="text-base font-semibold text-[#F7F4FF]">Create a Listening Room</h2>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Room name (e.g., Late Night Ambient Session)"
              className="w-full px-4 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Vibe or description..."
              className="w-full px-4 py-2.5 rounded-xl bg-[#090710] border border-white/10 text-sm text-white"
            />
            <label className="flex items-center gap-2 text-xs text-[#A196B5] cursor-pointer">
              <input
                type="checkbox"
                checked={allowGuestControls}
                onChange={(e) => setAllowGuestControls(e.target.checked)}
              />
              Allow participants to control playback (play/pause/seek/next)
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#7C3AED] text-[#F7F4FF] text-xs font-semibold"
              >
                Launch Room
              </button>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <section>
          <h2 className="text-lg font-bold text-[#F7F4FF] mb-4">Active Public Rooms</h2>
          {isLoading ? (
            <p className="text-sm text-[#A196B5]">Loading rooms...</p>
          ) : !rooms?.length ? (
            <p className="text-sm text-[#A196B5]">No active public rooms yet. Start one above!</p>
          ) : (
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((room) => (
                <Link
                  key={room.id}
                  href={`/rooms/${room.code}`}
                  className="group rounded-2xl bg-[#1E162A] border border-white/[0.06] hover:border-[#A855F7]/40 p-5 transition flex flex-col justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#7C3AED]/15 text-[#A855F7] text-[11px] font-mono font-semibold">
                        {room.code}
                      </span>
                      <span className="text-xs text-[#A196B5] flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> {room._count?.participants ?? 1}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#F7F4FF] group-hover:text-[#A855F7] transition">
                      {room.name}
                    </h3>
                    {room.description && (
                      <p className="text-xs text-[#A196B5] mt-1 line-clamp-2">{room.description}</p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <Disc3
                        className={`w-4 h-4 shrink-0 text-[#A855F7] ${
                          room.isPlaying ? 'animate-spin' : ''
                        }`}
                      />
                      <span className="text-xs text-[#A196B5] truncate">
                        {room.currentTrack
                          ? `${room.currentTrack.title} — ${room.currentTrack.artist.name}`
                          : 'Waiting for track...'}
                      </span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#A196B5] group-hover:text-[#A855F7] shrink-0" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
